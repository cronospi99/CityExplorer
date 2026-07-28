/**
 * The city has to be *true* before it can teach anything: if a shop is not
 * where its sign says it is, every direction the citizens give is wrong.
 */

import { describe, expect, it } from 'vitest';
import {
  GH,
  GW,
  HROADS,
  INTERSECTIONS,
  ROAD_W,
  VROADS,
  isRoad,
  isSidewalk,
} from '../src/world/layout';
import { BUILDINGS, blockOf, doorOf, relationsOf } from '../src/world/buildings';
import { walkable } from '../src/entities/player';

describe('street grid', () => {
  it('has one intersection per avenue/street pair', () => {
    expect(INTERSECTIONS).toHaveLength(HROADS.length * VROADS.length);
  });

  it('gives every road the full carriageway width', () => {
    for (const r of HROADS) {
      expect(r.rows).toHaveLength(ROAD_W);
      for (const row of r.rows) expect(isRoad(10, row)).toBe(true);
    }
    for (const r of VROADS) {
      expect(r.cols).toHaveLength(ROAD_W);
      for (const col of r.cols) expect(isRoad(col, 10)).toBe(true);
    }
  });

  it('puts a pavement on both sides of every street', () => {
    for (const r of HROADS) {
      expect(isSidewalk(10, r.rows[0] - 1)).toBe(true);
      expect(isSidewalk(10, r.rows[ROAD_W - 1] + 1)).toBe(true);
    }
  });

  it('marks every tile touching a road as pavement', () => {
    // Row 4 sits directly above Main Street (rows 5-6).
    expect(isRoad(10, 5)).toBe(true);
    expect(isSidewalk(10, 4)).toBe(true);
    expect(isSidewalk(10, 3)).toBe(false);
  });

  it('never marks a road tile as pavement', () => {
    for (let x = 0; x < GW; x++) {
      for (let y = 0; y < GH; y++) {
        if (isRoad(x, y)) expect(isSidewalk(x, y)).toBe(false);
      }
    }
  });
});

describe('pedestrian rules', () => {
  it('lets the player stand on a pavement', () => {
    expect(walkable(10.5, 4.5)).toBe(true);
  });

  it('blocks the middle of a block (no cutting through gardens)', () => {
    expect(walkable(12.5, 12.5)).toBe(false);
  });

  it('allows crossing at a crossing but not mid-street', () => {
    const it0 = INTERSECTIONS[0];
    expect(walkable(it0.cx, it0.cy)).toBe(true);
    // Same street, far away from any corner.
    expect(walkable(it0.cx + 6, it0.cy)).toBe(false);
  });

  it('never lets the player walk inside a building', () => {
    for (const b of BUILDINGS) {
      expect(walkable(b.x + b.w / 2, b.y + b.h / 2)).toBe(false);
    }
  });

  it('keeps the player inside the map', () => {
    expect(walkable(-1, 5)).toBe(false);
    expect(walkable(GW + 1, 5)).toBe(false);
  });
});

describe('places', () => {
  it('gives every place a unique id', () => {
    const ids = new Set(BUILDINGS.map((b) => b.id));
    expect(ids.size).toBe(BUILDINGS.length);
  });

  it('names every place with an article', () => {
    for (const b of BUILDINGS) {
      expect(b.type).toMatch(/^(a|an) /);
    }
  });

  it('keeps every footprint inside the grid and off the road', () => {
    for (const b of BUILDINGS) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(GW);
      expect(b.y + b.h).toBeLessThanOrEqual(GH);
      for (let x = Math.ceil(b.x); x < b.x + b.w; x++) {
        for (let y = Math.ceil(b.y); y < b.y + b.h; y++) {
          expect(isRoad(x, y)).toBe(false);
        }
      }
    }
  });

  it('puts every door on a walkable tile', () => {
    for (const b of BUILDINGS) {
      const d = doorOf(b);
      const outward = b.face === 'up' ? -0.4 : 0.4;
      expect({ id: b.id, ok: walkable(d.x, d.y + outward) }).toEqual({ id: b.id, ok: true });
    }
  });

  it('assigns every place to a city block', () => {
    for (const b of BUILDINGS) expect(blockOf(b)).toBeDefined();
  });

  it('describes neighbours symmetrically', () => {
    for (const b of BUILDINGS) {
      const rel = relationsOf(b);
      if (rel.left) expect(relationsOf(rel.left).right).toBe(b);
      if (rel.right) expect(relationsOf(rel.right).left).toBe(b);
    }
  });
});
