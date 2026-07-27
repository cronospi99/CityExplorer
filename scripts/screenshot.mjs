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
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } });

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

await page.click('#btnMissions');
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/07-missions.png` });
await page.click('[data-close="missionModal"]');

await page.click('#btnReport');
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/08-report.png` });

const stats = await page.evaluate(() => ({
  fps: performance.now(),
  webgl: !!document.querySelector('#scene'),
}));

await browser.close();

console.log(`screenshots → ${OUT}`, stats);
if (errors.length) {
  console.error('Console errors:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('OK — no console errors');
