/**
 * The 55 named places of the city (+ Central Park, defined in layout.ts).
 *
 * Every entry doubles as vocabulary: `name` is the proper noun students read
 * on the sign, `type` is the countable noun phrase they must produce
 * ("a bakery", "an ice cream shop") and `street` / `face` drive the
 * preposition-of-place quests.
 *
 * face: 'down' → the door and the sign look south (towards the street below)
 *       'up'   → the door and the sign look north
 */

import { BLOCK_BOUNDS, type BlockBounds } from './layout';
import { mulberry32 } from '../core/rng';

export type Facing = 'up' | 'down';

export interface Building {
  id: string;
  name: string;
  /** Noun phrase with its article: "a bakery", "an airport". */
  type: string;
  emoji: string;
  color: string;
  /** Tile-space footprint. */
  x: number;
  y: number;
  w: number;
  h: number;
  street: string;
  face: Facing;
  /** Derived at load time — used by the 3D city builder. */
  height: number;
  floors: number;
  roofColor: string;
  /** Alternating flag kept from the 2D game so neighbours never look cloned. */
  alt: number;
}

type RawBuilding = Omit<Building, 'height' | 'floors' | 'roofColor' | 'alt'>;

function B(
  name: string,
  type: string,
  emoji: string,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
  street: string,
  face: Facing,
): RawBuilding {
  return {
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    type,
    emoji,
    color,
    x,
    y,
    w,
    h,
    street,
    face,
  };
}

const RAW: RawBuilding[] = [
  /* ── Band A: north side of Main Street (face down) ── */
  B("Pepe's Bakery", 'a bakery', '🥖', '#e0a35c', 8.15, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  B("Doña Rosa's Café", 'a coffee shop', '☕', '#6f8fd0', 10.35, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  B('Bogotá Books', 'a bookstore', '📚', '#d0705f', 12.55, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  B("María's Pharmacy", 'a pharmacy', '💊', '#65bfae', 14.75, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  B('Golden Llama Hotel', 'a hotel', '🏨', '#8093d8', 21.15, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  B('El Dorado Restaurant', 'a restaurant', '🍽️', '#e09a5f', 23.35, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  B('Sweet Nails Studio', 'a nail salon', '💅', '#dc8bb4', 25.55, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  B('Copy Center', 'a copy shop', '🖨️', '#7f9cba', 27.75, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  B('Optica Visión', 'an optician', '👓', '#6fa8b8', 34.15, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  B('Salsa Dance Studio', 'a dance studio', '💃', '#d0709c', 36.35, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  B('Empanadas Doña Luz', 'an empanada shop', '🥟', '#d8a05c', 38.55, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  B('Foto Estudio Flash', 'a photo studio', '📸', '#8c8cba', 40.75, 1.3, 2.05, 2.6, 'Main Street', 'down'),
  /* ── Band B top: south side of Main Street (face up) ── */
  B("Lucho's Barber Shop", 'a barber shop', '💈', '#a98be8', 8.15, 8.15, 4.2, 2.3, 'Main Street', 'up'),
  B('Tolima Fruits', "a greengrocer's", '🍎', '#79bf79', 12.75, 8.15, 4.2, 2.3, 'Main Street', 'up'),
  B('Cine Estrella', 'a cinema', '🎬', '#a05fc8', 21.15, 8.15, 4.2, 2.3, 'Main Street', 'up'),
  B("Camila's Flowers", 'a flower shop', '💐', '#e08bb4', 25.75, 8.15, 4.2, 2.3, 'Main Street', 'up'),
  B('Zipa Supermarket', 'a supermarket', '🛒', '#6fbf82', 34.15, 8.15, 4.2, 2.3, 'Main Street', 'up'),
  B("Andrés' Pizza", 'a pizzeria', '🍕', '#d06a6a', 38.75, 8.15, 4.2, 2.3, 'Main Street', 'up'),
  B("Sofia's Bike Shop", 'a bike shop', '🚲', '#6fb0c0', 0.3, 8.15, 3.5, 2.3, 'Main Street', 'up'),
  /* ── Band B bottom: north side of Oak Street (face down) ── */
  B('City Bank', 'a bank', '🏦', '#b8b884', 8.15, 10.65, 4.2, 2.3, 'Oak Street', 'down'),
  B('Post Office', 'a post office', '📮', '#7099c5', 12.75, 10.65, 4.2, 2.3, 'Oak Street', 'down'),
  B('San José Hospital', 'a hospital', '🏥', '#e2e6ee', 21.15, 10.65, 4.2, 2.3, 'Oak Street', 'down'),
  B('Happy Paws Pet Shop', 'a pet shop', '🐶', '#6fb894', 25.75, 10.65, 4.2, 2.3, 'Oak Street', 'down'),
  B('Nevado Ice Cream', 'an ice cream shop', '🍦', '#e28fb4', 34.15, 10.65, 4.2, 2.3, 'Oak Street', 'down'),
  B('Rojas Shoe Store', 'a shoe store', '👟', '#bb8f60', 38.75, 10.65, 4.2, 2.3, 'Oak Street', 'down'),
  B('Police Station', 'a police station', '🚓', '#5d719e', 0.3, 10.65, 3.5, 2.3, 'Oak Street', 'down'),
  /* ── Band C top: south side of Oak Street (face up) ── */
  B('Public Library', 'a library', '📖', '#bb8f60', 8.15, 17.1, 4.2, 2.3, 'Oak Street', 'up'),
  B('Music Box', 'a music store', '🎸', '#8f6fc0', 12.75, 17.1, 4.2, 2.3, 'Oak Street', 'up'),
  B('Central School', 'a school', '🏫', '#d0904f', 21.15, 17.1, 4.2, 2.3, 'Oak Street', 'up'),
  B('Chocolate Dreams', 'a candy store', '🍫', '#a5714f', 25.75, 17.1, 4.2, 2.3, 'Oak Street', 'up'),
  B('Mundo Tech', 'an electronics store', '💻', '#6f8fb8', 34.15, 17.1, 4.2, 2.3, 'Oak Street', 'up'),
  B('La Vaca Steakhouse', 'a steakhouse', '🥩', '#c07070', 38.75, 17.1, 4.2, 2.3, 'Oak Street', 'up'),
  B('Fire Station', 'a fire station', '🚒', '#cf5f52', 0.3, 17.1, 3.5, 2.3, 'Oak Street', 'up'),
  /* ── Band C bottom: north side of River Road (face down) ── */
  B("St. Mary's Church", 'a church', '⛪', '#c3b6a6', 8.15, 19.6, 4.2, 2.3, 'River Road', 'down'),
  B('City Museum', 'a museum', '🏛️', '#9a9aae', 12.75, 19.6, 4.2, 2.3, 'River Road', 'down'),
  B('Toy Planet', 'a toy store', '🧸', '#e0bc60', 21.15, 19.6, 4.2, 2.3, 'River Road', 'down'),
  B('Bella Moda Clothing', 'a clothing store', '👗', '#c06fa8', 25.75, 19.6, 4.2, 2.3, 'River Road', 'down'),
  B('Green Garden Center', 'a garden center', '🪴', '#6fb884', 34.15, 19.6, 4.2, 2.3, 'River Road', 'down'),
  B("Don Pipe's Hardware", 'a hardware store', '🔧', '#b07c4f', 38.75, 19.6, 4.2, 2.3, 'River Road', 'down'),
  B("Lupe's Laundry", 'a laundromat', '🧺', '#6fbcc8', 0.3, 19.6, 3.5, 2.3, 'River Road', 'down'),
  /* ── Band D top: south side of River Road (face up) ── */
  B('Río Sushi', 'a sushi bar', '🍣', '#d07878', 8.15, 26.1, 4.2, 2.3, 'River Road', 'up'),
  B('Fit Zone Gym', 'a gym', '🏋️', '#6b6b8f', 12.75, 26.1, 4.2, 2.3, 'River Road', 'up'),
  B("Karol's Hair Salon", 'a hair salon', '💇', '#d089b8', 21.15, 26.1, 4.2, 2.3, 'River Road', 'up'),
  B('Game Over Arcade', 'an arcade', '🕹️', '#8f6fe0', 25.75, 26.1, 4.2, 2.3, 'River Road', 'up'),
  B('Fresh Fish Market', 'a fish market', '🐟', '#6f9fb8', 34.15, 26.1, 4.2, 2.3, 'River Road', 'up'),
  B('Vet Clinic Los Andes', 'a vet clinic', '🩺', '#6fbc9c', 38.75, 26.1, 4.2, 2.3, 'River Road', 'up'),
  B('Taxi Central', 'a taxi station', '🚕', '#d8bc60', 0.3, 26.1, 3.5, 2.3, 'River Road', 'up'),
  /* ── Band D bottom: north side of Market Street (face down) ── */
  B('Mega Mall', 'a shopping mall', '🛍️', '#c06fa8', 8.15, 28.65, 4.2, 2.3, 'Market Street', 'down'),
  B('Burger Bros', 'a burger place', '🍔', '#dc9a5f', 12.75, 28.65, 4.2, 2.3, 'Market Street', 'down'),
  B("Lula's Juice Bar", 'a juice bar', '🥤', '#e8a05f', 21.15, 28.65, 4.2, 2.3, 'Market Street', 'down'),
  B('Paper & Pen', 'a stationery shop', '✏️', '#7f9cd8', 25.75, 28.65, 4.2, 2.3, 'Market Street', 'down'),
  B('Dream Travel Agency', 'a travel agency', '🌎', '#6f9fb8', 34.15, 28.65, 4.2, 2.3, 'Market Street', 'down'),
  B('Luna Jewelry', 'a jewelry store', '💍', '#9a80c0', 38.75, 28.65, 4.2, 2.3, 'Market Street', 'down'),
  B('City Hall', 'a city hall', '🏢', '#8a97ab', 0.3, 28.65, 3.5, 2.3, 'Market Street', 'down'),
  /* ── Band E: south side of Market Street (face up, big landmarks) ── */
  B('National Stadium', 'a stadium', '🏟️', '#6fa5b0', 8.15, 35.1, 8.7, 2.9, 'Market Street', 'up'),
  B('El Dorado Airport', 'an airport', '✈️', '#7fa5c0', 21.15, 35.1, 8.7, 2.9, 'Market Street', 'up'),
  B('Bus Terminal', 'a bus terminal', '🚌', '#d0a75f', 34.15, 35.1, 8.9, 2.9, 'Market Street', 'up'),
  B('Gas Station', 'a gas station', '⛽', '#c07a5f', 0.3, 35.1, 3.5, 2.9, 'Market Street', 'up'),
];

/** Roof palette — muted terracotta / slate / teal, the Infinitown look. */
const ROOFS = ['#c4655a', '#8d5f52', '#5d6b7f', '#4f7f7a', '#a8664f', '#6d7f8f'];

/** Landmarks stay low and wide; ordinary shops get 2–5 storeys. */
const LOW_PROFILE = /stadium|airport|bus terminal|gas station|hospital|church|museum|school|city hall/;

function deriveHeight(b: RawBuilding, rand: () => number): { height: number; floors: number } {
  const area = b.w * b.h;
  if (LOW_PROFILE.test(b.type)) {
    const floors = area > 20 ? 2 : 3;
    return { height: floors * 1.15 + 0.4, floors };
  }
  // Narrow Main-Street shops become the tall thin townhouses of the skyline.
  const base = b.w < 3 ? 4 : 2;
  const floors = base + Math.floor(rand() * 3);
  return { height: floors * 1.15 + 0.35, floors };
}

export const BUILDINGS: Building[] = (() => {
  const rand = mulberry32(20260727);
  const list = RAW.map((b, i) => {
    const { height, floors } = deriveHeight(b, rand);
    return {
      ...b,
      height,
      floors,
      roofColor: ROOFS[i % ROOFS.length],
      alt: 0,
    } satisfies Building;
  });
  // Alternate neighbours so identical rows never repeat.
  const rows: Record<string, Building[]> = {};
  for (const b of list) (rows[b.y] ??= []).push(b);
  for (const key of Object.keys(rows)) {
    rows[key].sort((a, b) => a.x - b.x).forEach((b, i) => (b.alt = i % 2));
  }
  return list;
})();

export const BUILDING_BY_ID = new Map(BUILDINGS.map((b) => [b.id, b]));

/* ---------------------------------------------------------------- *
 * Spatial relations — the grammar engine for prepositions of place. *
 * ---------------------------------------------------------------- */

export function blockOf(b: Building): BlockBounds | undefined {
  return BLOCK_BOUNDS.find((k) => b.x >= k.x0 - 0.5 && b.x + b.w <= k.x1 + 1.5);
}

export interface Relations {
  left: Building | null;
  right: Building | null;
  opp: Building | null;
  corner: string | null;
}

export function relationsOf(b: Building): Relations {
  const sameSide = BUILDINGS.filter((o) => o !== b && o.street === b.street && o.face === b.face);
  const sameBlock = sameSide.filter((o) => blockOf(o) === blockOf(b));
  const left = sameBlock.filter((o) => o.x < b.x).sort((p, q) => q.x - p.x)[0] ?? null;
  const right = sameBlock.filter((o) => o.x > b.x).sort((p, q) => p.x - q.x)[0] ?? null;
  const opp =
    BUILDINGS.find(
      (o) =>
        o !== b &&
        o.street === b.street &&
        o.face !== b.face &&
        o.x < b.x + b.w - 0.5 &&
        o.x + o.w > b.x + 0.5,
    ) ?? null;
  const blk = blockOf(b);
  let corner: string | null = null;
  if (blk) {
    if (blk.left && Math.abs(b.x - blk.x0) < 1.2) corner = blk.left;
    if (blk.right && Math.abs(b.x + b.w - (blk.x1 + 1)) < 1.2) corner = blk.right;
  }
  return { left, right, opp, corner };
}

/** Tile-space position of a building's door (where the student must stand). */
export function doorOf(b: Building): { x: number; y: number } {
  return { x: b.x + b.w / 2, y: b.face === 'up' ? b.y : b.y + b.h };
}
