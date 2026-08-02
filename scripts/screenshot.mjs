/**
 * Smoke test + screenshot tool.
 *
 * Boots the production build in headless Chromium with a real GPU-less WebGL
 * context, plays a few seconds of the game and writes screenshots. Any console
 * error or unhandled rejection fails the run, which makes this usable in CI as
 * a "does the city still start?" check.
 *
 *   node scripts/screenshot.mjs [outDir]
 */

import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = resolve(process.argv[2] ?? 'shots');
const URL_BASE = process.env.CITY_URL ?? 'http://localhost:4173/';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM ?? undefined,
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1100, height: 680 } });

// Headless CI has no GPU: SwiftShader renders this scene, so force the low
// quality tier (no shadows, 1x pixel ratio) or a screenshot takes minutes.
await page.addInitScript(() => {
  localStorage.setItem('city-explorer:quality', 'low');
  localStorage.setItem('city-explorer:sound', 'off');
});

const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(URL_BASE, { waitUntil: 'networkidle' });
await page.waitForSelector('#menuScreen:not(.hidden)', { timeout: 60_000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/01-menu.png` });

await page.click('#btnPlay');
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/02-city.png` });

// Walk south towards Main Street and the shops.
await page.keyboard.down('s');
await page.waitForTimeout(1600);
await page.keyboard.up('s');
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/03-street.png` });

// Walk east along the pavement, then talk to whoever is nearby.
await page.keyboard.down('d');
await page.waitForTimeout(1400);
await page.keyboard.up('d');
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/04-walk.png` });

// Drag to orbit: proves the camera spins and that buildings have detail on
// the sides the default view never shows.
await page.mouse.move(640, 400);
await page.mouse.down();
for (let i = 1; i <= 4; i++) {
  await page.mouse.move(640 + i * 65, 400 + i * 6);
}
await page.mouse.up();
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/04b-orbit.png` });

// And all the way round to the far side.
await page.mouse.move(640, 400);
await page.mouse.down();
for (let i = 1; i <= 4; i++) {
  await page.mouse.move(640 + i * 85, 400);
}
await page.mouse.up();
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/04c-orbit-back.png` });

await page.keyboard.press('r');
await page.waitForTimeout(500);

await page.keyboard.press('e');
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/05-dialog.png` });

const dialogOpen = await page.isVisible('#dialog.on');
if (dialogOpen) {
  const choices = await page.$$('#dChoices .choice');
  for (const c of choices) {
    await c.click();
    await page.waitForTimeout(500);
    if (await page.$('#dChoices .choice.correct')) break;
  }
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/06-answer.png` });
  await page.click('#dBack').catch(() => {});
}

// The landmark row on Market Street: the stadium keeps its bespoke shell, the
// airport and the bus terminal are kit halls. Worth a picture of its own.
await page.evaluate(() => window.cityExplorer.teleport(24, 47));
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/04d-landmarks.png` });

// After dark: street lamps, headlights, shop signs and the window ramps of
// every kit building should all be lit.
await page.evaluate(() => {
  window.cityExplorer.teleport(24, 18);
  window.cityExplorer.dayNight.setHours(21.5);
});
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/04e-night.png` });
await page.evaluate(() => window.cityExplorer.dayNight.setHours(9));
await page.waitForTimeout(400);

await page.click('#btnMissions');
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/07-missions.png` });
await page.click('[data-close="missionModal"]');

await page.click('#btnReport');
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/08-report.png` });

const stats = await page.evaluate(() => {
  const api = window.cityExplorer;
  return api ? api.stats() : { note: 'debug handle missing' };
});

await browser.close();

console.log(`screenshots → ${OUT}`, stats);
if (errors.length) {
  console.error('Console errors:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('OK — no console errors');
