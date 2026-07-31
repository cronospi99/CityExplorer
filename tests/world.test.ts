/**
 * The city has to be *true* before it can teach anything: if a shop is not
 * where its sign says it is, every direction the citizens give is wrong.
 *
 * Nothing in here hard-codes a coordinate. Every expectation is derived from
 * `layout.ts`, so widening the roads or adding a street cannot silently
 * invalidate the suite — it either still holds or it fails for a real reason.
 */

import { describe, expect, it } from 'vitest';
import {
  GH,
  GW,
  HROADS,
  INTERSECTIONS,
  PARKS,
  ROAD_W,
  VROADS,
  X_BANDS,
  Y_BANDS,
  isRoad,
  isSidewalk,
} from '../src/world/layout';
import { BUILDINGS, blockOf, doorOf, relationsOf } from '../src/world/buildings';
import { walkable } from '../src/entities/player';
import { NPC_DEFS } from '../src/entities/npcData';

/** A tile in the middle of a block: touching no road at all. */
const blockInterior = (): { x: number; y: number } => {
  const xb = X_BANDS[1];
  const yb = Y_BANDS[2];
  return { x: xb.a + Math.floor((xb.b - xb.a) / 2), y: yb.a + Math.floor((yb.b - yb.a) / 2) };
};

describe('street grid', () => {
  it('has one intersection per avenue/street pair', () => {
    expect(INTERSECTIONS).toHaveLength(HROADS.length * VROADS.length);
  });

  it('gives every road the full carriageway width', () => {
    for (const r of HROADS) {
      expect(r.rows).toHaveLength(ROAD_W);
      for (const row of r.rows) expect(isRoad(X_BANDS[1].a + 1, row)).toBe(true);
    }
    for (const r of VROADS) {
      expect(r.cols).toHaveLength(ROAD_W);
      for (const col of r.cols) expect(isRoad(col, Y_BANDS[1].a + 1)).toBe(true);
    }
  });

  it('puts a pavement on both sides of every street', () => {
    const x = X_BANDS[1].a + 1;
    for (const r of HROADS) {
      expect(isSidewalk(x, r.rows[0] - 1)).toBe(true);
      expect(isSidewalk(x, r.rows[ROAD_W - 1] + 1)).toBe(true);
    }
  });

  it('marks every tile touching a road as pavement, and no others', () => {
    const road = HROADS[0];
    const x = X_BANDS[1].a + 1;
    expect(isRoad(x, road.rows[0])).toBe(true);
    expect(isSidewalk(x, road.rows[0] - 1)).toBe(true);
    expect(isSidewalk(x, road.rows[0] - 2)).toBe(false);
  });

  it('never marks a road tile as pavement', () => {
    for (let x = 0; x < GW; x++) {
      for (let y = 0; y < GH; y++) {
        if (isRoad(x, y)) expect(isSidewalk(x, y)).toBe(false);
      }
    }
  });

  it('splits the map into land bands separated by roads', () => {
    expect(X_BANDS).toHaveLength(VROADS.length + 1);
    expect(Y_BANDS).toHaveLength(HROADS.length + 1);
    for (const band of X_BANDS) {
      for (let x = band.a; x <= band.b; x++) expect(isRoad(x, Y_BANDS[1].a + 1)).toBe(false);
    }
  });
});

describe('pedestrian rules', () => {
  it('lets the player stand on a pavement', () => {
    const x = X_BANDS[1].a + 1.5;
    const z = HROADS[0].rows[0] - 0.5;
    expect(walkable(x, z)).toBe(true);
  });

  it('blocks the middle of a block (no cutting through gardens)', () => {
    const p = blockInterior();
    expect(walkable(p.x + 0.5, p.y + 0.5)).toBe(false);
  });

  it('allows crossing at a crossing but not mid-street', () => {
    const it0 = INTERSECTIONS[0];
    expect(walkable(it0.cx, it0.cy)).toBe(true);
    // Same street, far away from any corner.
    expect(walkable(it0.cx + 7, it0.cy)).toBe(false);
  });

  it('never lets the player walk inside a building', () => {
    for (const b of BUILDINGS) {
      expect(walkable(b.x + b.w / 2, b.y + b.h / 2)).toBe(false);
    }
  });

  it('lets the player roam every park', () => {
    for (const p of PARKS) {
      expect({ id: p.id, ok: walkable(p.x + p.w / 2, p.y + p.h / 2) }).toEqual({
        id: p.id,
        ok: true,
      });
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

  it('does not collide a place id with a park id', () => {
    const ids = new Set(BUILDINGS.map((b) => b.id));
    for (const p of PARKS) expect(ids.has(p.id)).toBe(false);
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
          expect({ id: b.id, road: isRoad(x, y) }).toEqual({ id: b.id, road: false });
        }
      }
    }
  });

  it('never overlaps two places', () => {
    for (let i = 0; i < BUILDINGS.length; i++) {
      for (let j = i + 1; j < BUILDINGS.length; j++) {
        const a = BUILDINGS[i];
        const b = BUILDINGS[j];
        const hit =
          a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        expect({ a: a.id, b: b.id, hit }).toEqual({ a: a.id, b: b.id, hit: false });
      }
    }
  });

  it('never builds a place on top of a park', () => {
    for (const b of BUILDINGS) {
      for (const p of PARKS) {
        const hit = b.x < p.x + p.w && b.x + b.w > p.x && b.y < p.y + p.h && b.y + b.h > p.y;
        expect({ id: b.id, park: p.id, hit }).toEqual({ id: b.id, park: p.id, hit: false });
      }
    }
  });

  it('faces every place onto the street its sign claims', () => {
    for (const b of BUILDINGS) {
      const road = HROADS.find((r) => r.name === b.street);
      expect(road).toBeDefined();
      const kerb = b.face === 'down' ? road!.rows[0] - 1 : road!.rows[ROAD_W - 1] + 1;
      const door = doorOf(b);
      // Step one pace out of the door: you must land on that street's kerb.
      const probe = Math.floor(door.y + (b.face === 'up' ? -0.4 : 0.4));
      expect({ id: b.id, kerb: probe }).toEqual({ id: b.id, kerb });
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
    for (const b of BUILDINGS) expect({ id: b.id, blk: !!blockOf(b) }).toEqual({ id: b.id, blk: true });
  });

  it('describes neighbours symmetrically', () => {
    for (const b of BUILDINGS) {
      const rel = relationsOf(b);
      if (rel.left) expect(relationsOf(rel.left).right).toBe(b);
      if (rel.right) expect(relationsOf(rel.right).left).toBe(b);
    }
  });
});

describe('citizens', () => {
  it('stands every citizen somewhere the player can reach', () => {
    for (const n of NPC_DEFS) {
      expect({ name: n.name, ok: walkable(n.x, n.y) }).toEqual({ name: n.name, ok: true });
    }
  });

  it('keeps every patrol on walkable ground', () => {
    for (const n of NPC_DEFS) {
      if (!n.walk) continue;
      for (const s of [-1, 1]) {
        const x = n.axis === 'v' ? n.x : n.x + s * n.walk;
        const y = n.axis === 'v' ? n.y + s * n.walk : n.y;
        expect({ name: n.name, ok: walkable(x, y) }).toEqual({ name: n.name, ok: true });
      }
    }
  });

  it('only lets citizens who do not give directions wander', () => {
    for (const n of NPC_DEFS) {
      if (n.walk) expect(n.type).not.toBe('directions');
    }
  });
});
