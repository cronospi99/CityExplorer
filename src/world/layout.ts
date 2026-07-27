/**
 * City layout — the single source of truth for the street grid.
 *
 * Coordinates are expressed in TILES. The 3D world maps them directly:
 *   world.x = tile.x   world.z = tile.y   world.y = up
 * so one tile is one world unit and every gameplay rule from the original
 * 2D prototype (sidewalk-only walking, crosswalks, block counting for the
 * "give me directions" quests) survives the port unchanged.
 */

/** Grid width / height in tiles. */
export const GW = 44;
export const GH = 39;

export interface HRoad {
  rows: [number, number];
  name: string;
}
export interface VRoad {
  cols: [number, number];
  name: string;
}

export const HROADS: HRoad[] = [
  { rows: [5, 6], name: 'Main Street' },
  { rows: [14, 15], name: 'Oak Street' },
  { rows: [23, 24], name: 'River Road' },
  { rows: [32, 33], name: 'Market Street' },
];

export const VROADS: VRoad[] = [
  { cols: [5, 6], name: '1st Avenue' },
  { cols: [18, 19], name: 'Victory Avenue' },
  { cols: [31, 32], name: 'Llama Boulevard' },
];

export const hRowSet = new Set<number>(HROADS.flatMap((r) => r.rows));
export const vColSet = new Set<number>(VROADS.flatMap((r) => r.cols));

export const isRoad = (tx: number, ty: number): boolean => hRowSet.has(ty) || vColSet.has(tx);

export const inGrid = (tx: number, ty: number): boolean => tx >= 0 && ty >= 0 && tx < GW && ty < GH;

const isRoadN = (tx: number, ty: number): boolean => inGrid(tx, ty) && isRoad(tx, ty);

/** A tile is sidewalk when it touches a road but is not a road itself. */
export function isSidewalk(tx: number, ty: number): boolean {
  if (!inGrid(tx, ty) || isRoad(tx, ty)) return false;
  return isRoadN(tx - 1, ty) || isRoadN(tx + 1, ty) || isRoadN(tx, ty - 1) || isRoadN(tx, ty + 1);
}

export interface Intersection {
  vi: number;
  hi: number;
  /** Centre of the crossing, in tiles. */
  cx: number;
  cy: number;
}

export const INTERSECTIONS: Intersection[] = [];
for (let vi = 0; vi < VROADS.length; vi++) {
  for (let hi = 0; hi < HROADS.length; hi++) {
    INTERSECTIONS.push({
      vi,
      hi,
      cx: VROADS[vi].cols[0] + 1,
      cy: HROADS[hi].rows[0] + 1,
    });
  }
}

/** City blocks, used to phrase "on the corner of X and Y" answers. */
export interface BlockBounds {
  x0: number;
  x1: number;
  left: string | null;
  right: string | null;
}
export const BLOCK_BOUNDS: BlockBounds[] = [
  { x0: 0, x1: 4, left: null, right: '1st Avenue' },
  { x0: 7, x1: 17, left: '1st Avenue', right: 'Victory Avenue' },
  { x0: 20, x1: 30, left: 'Victory Avenue', right: 'Llama Boulevard' },
  { x0: 33, x1: 43, left: 'Llama Boulevard', right: null },
];

/** Central Park occupies the north-west corner block. */
export const PARK = {
  id: 'central-park',
  name: 'Central Park',
  type: 'a park',
  emoji: '🌳',
  x: 0,
  y: 0,
  w: 5,
  h: 5,
  street: 'Main Street',
} as const;
