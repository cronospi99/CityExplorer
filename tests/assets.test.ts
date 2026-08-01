/**
 * The models the city asks for have to exist.
 *
 * A typo in `KIT_REQUESTS` is invisible until a browser boots the game and
 * fails to fetch a `.glb`, by which time the city is half-built. Checking the
 * list against the vendored kits costs nothing and catches it here instead.
 *
 * The kits are enumerated with `import.meta.glob`, which is a build-time list
 * of matching paths rather than a filesystem read — so this suite still runs
 * without Node's `fs`, exactly like the rest of them.
 */

import { describe, expect, it } from 'vitest';
import { KIT_REQUESTS, SHELLS, TREES, VEHICLES } from '../src/world/kit';

/** `../public/models/<kit>/<name>.glb` → `<kit>/<name>`. */
const strip = (path: string, suffix: string): string =>
  path.replace('../public/models/', '').replace(suffix, '');

const glbs = new Set(
  Object.keys(import.meta.glob('../public/models/*/*.glb')).map((p) => strip(p, '.glb')),
);
const atlases = new Set(
  Object.keys(import.meta.glob('../public/models/*/Textures/*.png')).map((p) =>
    strip(p, '.png').replace('/Textures/', '/'),
  ),
);
const licences = new Set(
  Object.keys(import.meta.glob('../public/models/*/LICENSE.txt', { query: '?raw' })).map((p) =>
    strip(p, '/LICENSE.txt'),
  ),
);

/** The colour schemes `render/kits.ts` expects each kit to ship. */
const VARIATIONS: Record<string, string[]> = {
  commercial: ['colormap', 'variation-a', 'variation-b'],
  suburban: ['colormap', 'variation-a', 'variation-b', 'variation-c'],
  industrial: ['colormap', 'variation-a', 'variation-b', 'variation-c'],
  roads: ['colormap'],
  cars: ['colormap'],
};

describe('vendored kits', () => {
  it('found the kits at all', () => {
    expect(glbs.size).toBeGreaterThan(200);
  });

  it('has a GLB behind every requested model', () => {
    for (const { kit, models } of KIT_REQUESTS) {
      for (const name of models) {
        expect(glbs.has(`${kit}/${name}`), `${kit}/${name}.glb`).toBe(true);
      }
    }
  });

  it('asks for each model only once per kit', () => {
    for (const { kit, models } of KIT_REQUESTS) {
      expect(new Set(models).size, `${kit} has duplicates`).toBe(models.length);
    }
  });

  it('has every palette atlas the material cache will reach for', () => {
    for (const { kit } of KIT_REQUESTS) {
      for (const v of VARIATIONS[kit]) {
        expect(atlases.has(`${kit}/${v}`), `${kit}/Textures/${v}.png`).toBe(true);
      }
    }
  });

  it('keeps the attribution file that shipped with each kit', () => {
    for (const { kit } of KIT_REQUESTS) {
      expect(licences.has(kit), `${kit}/LICENSE.txt`).toBe(true);
    }
  });

  it('loads everything the city places', () => {
    const requested = new Map(KIT_REQUESTS.map((r) => [r.kit, new Set(r.models)]));
    for (const shell of Object.values(SHELLS)) {
      for (const name of shell.models) {
        expect(requested.get(shell.kit)?.has(name), `${shell.kit}/${name}`).toBe(true);
      }
    }
    for (const name of TREES) expect(requested.get('suburban')?.has(name), name).toBe(true);
    for (const name of VEHICLES) expect(requested.get('cars')?.has(name), name).toBe(true);
  });
});
