/**
 * City layout — the single source of truth for the street grid.
 *
 * Coordinates are expressed in TILES. The 3D world maps them directly:
 *   world.x = tile.x   world.z = tile.y   world.y = up
 * so one tile is one world unit and every gameplay rule from the original
 * 2D prototype (sidewalk-only walking, crosswalks, block counting for the
 * "give me directions" quests) survives the port unchanged.
 *
 * Roads are ROAD_W tiles wide: two traffic lanes plus the margin a real
 * street has. Widening them here is safe — intersections, crossings, lane
 * centres and the minimap are all derived from these tables, never hard-coded.
 */

/** Width of every road, in tiles. */
export const ROAD_W = 3;

/** Grid width / height in tiles. */
export const GW = 47;
export const GH = 43;

export interface HRoad {
  /** Tile rows covered by the carriageway, north to south. */
  rows: number[];
  name: string;
}
export interface VRoad {
  /** Tile columns covered by the carriageway, west to east. */
  cols: number[];
  name: string;
}

const span = (start: number): number[] => Array.from({ length: ROAD_W }, (_, i) => start + i);

export const HROADS: HRoad[] = [
  { rows: span(5), name: 'Main Street' },
  { rows: span(15), name: 'Oak Street' },
  { rows: span(25), name: 'River Road' },
  { rows: span(35), name: 'Market Street' },
];

export const VROADS: VRoad[] = [
  { cols: span(5), name: '1st Avenue' },
  { cols: span(19), name: 'Victory Avenue' },
  { cols: span(33), name: 'Llama Boulevard' },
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

/** Centre line of a road band, in tiles. */
export const roadCentreX = (vi: number): number => VROADS[vi].cols[0] + ROAD_W / 2;
export const roadCentreY = (hi: number): number => HROADS[hi].rows[0] + ROAD_W / 2;

/**
 * Lane centres. Traffic drives on the right, so on a horizontal street the
 * northern lane runs west and the southern lane runs east.
 */
export const laneOffsets = [ROAD_W * 0.27, ROAD_W * 0.73] as const;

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
    INTERSECTIONS.push({ vi, hi, cx: roadCentreX(vi), cy: roadCentreY(hi) });
  }
}

/**
 * How far from an intersection centre a pedestrian may stand on the road.
 * Wide enough to cover the carriageway plus the kerb on both sides.
 */
export const CROSSING_REACH = ROAD_W / 2 + 0.9;

/** City blocks, used to phrase "on the corner of X and Y" answers. */
export interface BlockBounds {
  x0: number;
  x1: number;
  left: string | null;
  right: string | null;
}
export const BLOCK_BOUNDS: BlockBounds[] = [
  { x0: 0, x1: 4, left: null, right: '1st Avenue' },
  { x0: 8, x1: 18, left: '1st Avenue', right: 'Victory Avenue' },
  { x0: 22, x1: 32, left: 'Victory Avenue', right: 'Llama Boulevard' },
  { x0: 36, x1: 46, left: 'Llama Boulevard', right: null },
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
