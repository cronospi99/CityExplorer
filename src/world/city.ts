/**
 * City geometry builder.
 *
 * Everything is procedural: streets, kerbs, crossings, 55 shopfronts, trees,
 * lamps and benches are generated from `layout.ts` + `buildings.ts` and then
 * **merged per material**, so the whole city renders in a few dozen draw calls
 * instead of a few thousand meshes.
 *
 * Three things give the result its depth:
 *   1. procedural textures, UV-baked so they tile at a constant world size;
 *   2. ambient occlusion baked into a vertex-colour attribute, which darkens
 *      the base of every wall and the underside of every ledge;
 *   3. real geometry where a texture would lie — window frames, sills,
 *      cornices, parapets, balconies — on *all four* facades, so orbiting the
 *      camera reveals a different side of the building rather than a flat back.
 */

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  GH,
  GW,
  HROADS,
  INTERSECTIONS,
  PARK,
  ROAD_W,
  VROADS,
  hRowSet,
  isRoad,
  vColSet,
} from './layout';
import { BUILDINGS, FLOOR_H, GROUND_H, type Building } from './buildings';
import { PALETTE, mat, vary, type MatOptions } from '../render/palette';
import { TILE_SIZE, uvScaleBox, uvScaleUniform } from '../render/textures';
import { mulberry32 } from '../core/rng';

/** Ground level of pavements; roads sit at y = 0. */
export const CURB = 0.16;

/* ------------------------------------------------------------------ *
 * Geometry batching                                                   *
 * ------------------------------------------------------------------ */

interface Bucket {
  color: string;
  opts: MatOptions;
  geos: BufferGeometry[];
}
type GeoBag = Map<string, Bucket>;

const keyOf = (color: string, opts: MatOptions): string =>
  `${color}|${opts.map ?? '-'}|${opts.flat ? 1 : 0}|${opts.vertexColors ? 1 : 0}|${
    opts.seeThrough ? 1 : 0
  }`;

function push(bags: GeoBag, color: string, opts: MatOptions, geo: BufferGeometry): void {
  const key = keyOf(color, opts);
  let bucket = bags.get(key);
  if (!bucket) bags.set(key, (bucket = { color, opts, geos: [] }));
  bucket.geos.push(geo);
}

/**
 * Bake ambient occlusion into vertex colours.
 *
 * Two cues, both cheap and both things a real renderer would spend an SSAO
 * pass on: surfaces darken as they approach the ground, and downward-facing
 * faces (the underside of a balcony, a cornice, an awning) darken further.
 */
function bakeAo(geo: BufferGeometry, groundY: number, reach = 2.2): BufferGeometry {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const h = Math.max(0, pos.getY(i) - groundY);
    let shade = 0.5 + 0.5 * Math.min(1, h / reach);
    if (nor && nor.getY(i) < -0.5) shade *= 0.62;
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade;
  }
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  return geo;
}

/** A plain, uniformly lit colour attribute — needed so a merged batch is consistent. */
function flatColor(geo: BufferGeometry, shade = 1): BufferGeometry {
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3).fill(shade);
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  return geo;
}

interface BoxOpts extends MatOptions {
  /** Bake AO relative to this ground height. */
  ao?: number;
  /** Uniform shade instead of AO (still writes the colour attribute). */
  shade?: number;
  round?: number;
}

function box(
  bags: GeoBag,
  color: string,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  opts: BoxOpts = {},
): void {
  // Everything is normalised to non-indexed geometry: `RoundedBoxGeometry` is
  // non-indexed and `BoxGeometry` is indexed, and `mergeGeometries` refuses to
  // mix the two. UVs are scaled *before* the conversion, while the box still
  // has its tidy four-vertices-per-face layout.
  let geo: BufferGeometry;
  if (opts.round !== undefined) {
    geo = new RoundedBoxGeometry(w, h, d, 1, Math.min(opts.round, w / 2.5, h / 2.5, d / 2.5));
    if (opts.map) uvScaleUniform(geo, (w + h + d) / 3 / TILE_SIZE);
  } else {
    const boxGeo = new BoxGeometry(w, h, d);
    if (opts.map) uvScaleBox(boxGeo, w, h, d);
    geo = boxGeo.toNonIndexed();
    boxGeo.dispose();
  }
  geo.translate(x, y, z);
  if (opts.vertexColors) {
    if (opts.ao !== undefined) bakeAo(geo, opts.ao);
    else flatColor(geo, opts.shade ?? 1);
  }
  push(bags, color, opts, geo);
}

function flush(bags: GeoBag, parent: Group, cast = true, receive = true): void {
  for (const bucket of bags.values()) {
    if (!bucket.geos.length) continue;
    const merged = mergeGeometries(bucket.geos, false);
    if (!merged) continue;
    bucket.geos.forEach((g) => g.dispose());
    const mesh = new Mesh(merged, mat(bucket.color, bucket.opts));
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.matrixAutoUpdate = false;
    parent.add(mesh);
  }
  bags.clear();
}

/* ------------------------------------------------------------------ *
 * Blocks: the rectangles of land between the roads.                   *
 * ------------------------------------------------------------------ */

interface Band {
  a: number;
  b: number;
}

function bands(size: number, roadSet: Set<number>): Band[] {
  const out: Band[] = [];
  let start: number | null = null;
  for (let i = 0; i < size; i++) {
    const road = roadSet.has(i);
    if (!road && start === null) start = i;
    if ((road || i === size - 1) && start !== null) {
      out.push({ a: start, b: road ? i - 1 : i });
      start = null;
    }
  }
  return out;
}

export const X_BANDS = bands(GW, vColSet);
export const Y_BANDS = bands(GH, hRowSet);

/* ------------------------------------------------------------------ *
 * Ground                                                              *
 * ------------------------------------------------------------------ */

function buildGround(parent: Group): void {
  const rand = mulberry32(4242);
  const bags: GeoBag = new Map();
  const road: MatOptions = { map: 'asphalt', vertexColors: true };
  const pave: MatOptions = { map: 'paving', vertexColors: true };
  const turf: MatOptions = { map: 'grass', vertexColors: true };

  // Roads: one long slab per street (asphalt sits at y = 0).
  for (const r of HROADS) {
    box(bags, PALETTE.asphalt, GW, 0.18, ROAD_W, GW / 2, -0.09, r.rows[0] + ROAD_W / 2, {
      ...road,
      shade: 1,
    });
  }
  for (const r of VROADS) {
    box(bags, PALETTE.asphalt, ROAD_W, 0.18, GH, r.cols[0] + ROAD_W / 2, -0.09, GH / 2, {
      ...road,
      shade: 1,
    });
  }

  // Blocks: a kerb slab, then paving, then the grass core.
  for (const xb of X_BANDS) {
    for (const yb of Y_BANDS) {
      const w = xb.b - xb.a + 1;
      const d = yb.b - yb.a + 1;
      const cx = xb.a + w / 2;
      const cz = yb.a + d / 2;
      box(bags, PALETTE.curb, w, CURB, d, cx, CURB / 2, cz, { ...pave, shade: 0.88 });
      box(bags, PALETTE.sidewalk, w - 0.08, 0.03, d - 0.08, cx, CURB, cz, { ...pave, shade: 1 });

      // Grass core = the block minus its pavement ring (1 tile per road side).
      const l = isRoad(xb.a - 1, yb.a) ? 1 : 0;
      const r = isRoad(xb.b + 1, yb.a) ? 1 : 0;
      const t = isRoad(xb.a, yb.a - 1) ? 1 : 0;
      const b = isRoad(xb.a, yb.b + 1) ? 1 : 0;
      const gw = w - l - r;
      const gd = d - t - b;
      if (gw > 0.5 && gd > 0.5) {
        box(
          bags,
          rand() < 0.5 ? PALETTE.grass : PALETTE.grassDark,
          gw,
          0.04,
          gd,
          xb.a + l + gw / 2,
          CURB + 0.02,
          yb.a + t + gd / 2,
          { ...turf, shade: 1 },
        );
      }
    }
  }
  flush(bags, parent, false, true);

  // Lane markings and crossings are unlit quads so they stay crisp in shadow.
  const marks: BufferGeometry[] = [];
  const quad = (w: number, d: number, x: number, z: number, y = 0.014) => {
    const g = new PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, z);
    marks.push(g);
  };
  for (const r of HROADS) {
    const z = r.rows[0] + ROAD_W / 2;
    for (let x = 0.6; x < GW; x += 2.2) {
      if (vColSet.has(Math.floor(x))) continue;
      quad(1.2, 0.1, x, z);
    }
  }
  for (const r of VROADS) {
    const x = r.cols[0] + ROAD_W / 2;
    for (let z = 0.6; z < GH; z += 2.2) {
      if (hRowSet.has(Math.floor(z))) continue;
      quad(0.1, 1.2, x, z);
    }
  }
  const dashMesh = new Mesh(
    mergeGeometries(marks, false)!,
    new MeshBasicMaterial({ color: PALETTE.laneMark }),
  );
  dashMesh.matrixAutoUpdate = false;
  parent.add(dashMesh);
  marks.forEach((g) => g.dispose());

  const zebra: BufferGeometry[] = [];
  const stripe = (w: number, d: number, x: number, z: number) => {
    const g = new PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0.016, z);
    zebra.push(g);
  };
  const half = ROAD_W / 2;
  for (const it of INTERSECTIONS) {
    for (let i = 0; i < 6; i++) {
      const o = -half * 0.72 + (i * half * 1.44) / 5;
      stripe(0.3, ROAD_W - 0.5, it.cx - half - 0.55, it.cy + o);
      stripe(0.3, ROAD_W - 0.5, it.cx + half + 0.55, it.cy + o);
      stripe(ROAD_W - 0.5, 0.3, it.cx + o, it.cy - half - 0.55);
      stripe(ROAD_W - 0.5, 0.3, it.cx + o, it.cy + half + 0.55);
    }
  }
  const zebraMesh = new Mesh(
    mergeGeometries(zebra, false)!,
    new MeshBasicMaterial({ color: PALETTE.crosswalk }),
  );
  zebraMesh.matrixAutoUpdate = false;
  parent.add(zebraMesh);
  zebra.forEach((g) => g.dispose());
}

/* ------------------------------------------------------------------ *
 * Shop signs                                                          *
 * ------------------------------------------------------------------ */

function signTexture(text: string, emoji: string): CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 128;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = PALETTE.signPlate;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = PALETTE.signInk;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.font = '58px serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 22, 66);
  ctx.fillStyle = PALETTE.signInk;
  ctx.textAlign = 'center';
  let size = 52;
  ctx.font = `900 ${size}px Nunito, Arial, sans-serif`;
  while (ctx.measureText(text).width > 396 && size > 20) {
    size -= 2;
    ctx.font = `900 ${size}px Nunito, Arial, sans-serif`;
  }
  ctx.fillText(text, 300, 68);
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function labelSprite(building: Building): Sprite {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 160;
  const ctx = cv.getContext('2d')!;
  ctx.beginPath();
  const r = 26;
  ctx.moveTo(8 + r, 8);
  ctx.arcTo(504, 8, 504, 108, r);
  ctx.arcTo(504, 108, 8, 108, r);
  ctx.arcTo(8, 108, 8, 8, r);
  ctx.arcTo(8, 8, 504, 8, r);
  ctx.closePath();
  ctx.fillStyle = 'rgba(26,16,63,.88)';
  ctx.fill();
  ctx.strokeStyle = '#ffd447';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 46px Nunito, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${building.emoji} ${building.name}`, 256, 58, 460);
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(3.2, 1.0, 1);
  sprite.renderOrder = 5;
  sprite.visible = false;
  return sprite;
}

/* ------------------------------------------------------------------ *
 * Buildings                                                           *
 * ------------------------------------------------------------------ */

export interface BuildingView {
  building: Building;
  label: Sprite;
}

/** Facade descriptor: outward normal and the axis the windows run along. */
interface Facade {
  /** Unit outward normal in tile space. */
  nx: number;
  nz: number;
  /** Half-extent of the building along the facade's normal. */
  depth: number;
  /** Width of the facade. */
  width: number;
  /** Rotation of a plane whose +z faces outward. */
  rot: number;
}

function facadesOf(w: number, d: number): Facade[] {
  return [
    { nx: 0, nz: 1, depth: d / 2, width: w, rot: 0 },
    { nx: 0, nz: -1, depth: d / 2, width: w, rot: Math.PI },
    { nx: 1, nz: 0, depth: w / 2, width: d, rot: Math.PI / 2 },
    { nx: -1, nz: 0, depth: w / 2, width: d, rot: -Math.PI / 2 },
  ];
}

function buildBuildings(parent: Group): BuildingView[] {
  const rand = mulberry32(1337);
  const bags: GeoBag = new Map();
  const views: BuildingView[] = [];
  const signGroup = new Group();

  const wallOpts = (ao: number): BoxOpts => ({
    map: 'wall',
    vertexColors: true,
    seeThrough: true,
    ao,
    round: 0.07,
  });
  const trimOpts = (ao: number): BoxOpts => ({ vertexColors: true, seeThrough: true, ao });
  const roofOpts = (ao: number): BoxOpts => ({
    map: 'roof',
    vertexColors: true,
    seeThrough: true,
    ao,
  });

  for (const b of BUILDINGS) {
    const w = b.w;
    const d = b.h;
    const cx = b.x + w / 2;
    const cz = b.y + d / 2;
    const base = CURB;
    const body = vary(b.color, 1, rand);
    // Window frames, sills and cornices are painted woodwork, not a tint of
    // the wall: a near-white trim is what makes the facade detail read at all.
    const trim = vary('#f2eee4', 0.6, rand);
    // Cornices and parapets are masonry, a shade warmer and darker than the
    // painted window trim, so the two do not merge into one white blur.
    const cornice = vary('#ddd6c8', 0.5, rand);
    const street = b.face === 'down' ? 1 : -1; // +z is south
    const H = b.height;

    /* ---- main volume, with an occasional setback tower ---- */
    const tall = b.floors >= 5 && rand() < 0.6;
    const mainH = tall ? GROUND_H + (b.floors - 3) * FLOOR_H : H;
    box(bags, body, w, mainH, d, cx, base + mainH / 2, cz, wallOpts(base));

    // Cornice at the top of the main volume — catches the light and stops the
    // silhouette reading as a bare extruded rectangle.
    box(bags, cornice, w + 0.14, 0.12, d + 0.14, cx, base + mainH - 0.06, cz, trimOpts(base));

    let towerW = 0;
    let towerD = 0;
    if (tall) {
      towerW = w * 0.66;
      towerD = d * 0.72;
      box(bags, body, towerW, H - mainH, towerD, cx, base + mainH + (H - mainH) / 2, cz, wallOpts(base));
      box(bags, cornice, towerW + 0.12, 0.12, towerD + 0.12, cx, base + H - 0.06, cz, trimOpts(base));
    }

    /* ---- parapet roof ---- */
    const roofW = tall ? towerW : w;
    const roofD = tall ? towerD : d;
    box(bags, b.roofColor, roofW + 0.1, 0.1, roofD + 0.1, cx, base + H + 0.05, cz, roofOpts(base));
    for (const [ox, oz, pw, pd] of [
      [0, roofD / 2, roofW + 0.1, 0.14],
      [0, -roofD / 2, roofW + 0.1, 0.14],
      [roofW / 2, 0, 0.14, roofD + 0.1],
      [-roofW / 2, 0, 0.14, roofD + 0.1],
    ] as const) {
      box(bags, cornice, pw, 0.28, pd, cx + ox, base + H + 0.24, cz + oz, trimOpts(base));
    }
    // Rooftop clutter: plant, water tank, stair head, antenna.
    if (rand() < 0.75) {
      box(bags, PALETTE.metal, 0.55, 0.38, 0.55, cx + (rand() - 0.5) * (roofW - 1.1), base + H + 0.29, cz + (rand() - 0.5) * (roofD - 1), trimOpts(base));
    }
    if (rand() < 0.4) {
      box(bags, trim, 0.7, 0.6, 0.7, cx - roofW * 0.25, base + H + 0.4, cz + roofD * 0.2, trimOpts(base));
    }
    if (rand() < 0.35) {
      box(bags, PALETTE.darkMetal, 0.08, 1.3, 0.08, cx + roofW / 2 - 0.35, base + H + 0.75, cz, trimOpts(base));
    }

    /* ---- windows on every facade ---- */
    const glassOpts: BoxOpts = { vertexColors: true, seeThrough: true, shade: 1, roughness: 0.14 };
    for (const f of facadesOf(w, d)) {
      const surfX = cx + f.nx * f.depth;
      const surfZ = cz + f.nz * f.depth;
      const isStreet = f.nz === street && f.nx === 0;
      const cols = Math.max(1, Math.round(f.width / 1.25));
      const gap = f.width / cols;
      // Along-facade unit vector (perpendicular to the normal, in the ground plane).
      const ax = f.nz;
      const az = -f.nx;
      // Thickness across vs along the facade, so one call site works for both
      // the north/south walls and the east/west walls.
      const across = (v: number) => (f.nx === 0 ? v : 0.12);
      const along = (v: number) => (f.nx === 0 ? 0.12 : v);

      for (let floor = 1; floor < b.floors; floor++) {
        const y = base + GROUND_H + (floor - 1) * FLOOR_H + FLOOR_H * 0.5;
        if (y + 0.5 > base + mainH) break;
        for (let i = 0; i < cols; i++) {
          const t = -f.width / 2 + gap * (i + 0.5);
          const px = surfX + ax * t;
          const pz = surfZ + az * t;
          const ww = Math.min(0.56, gap * 0.42);
          const wh = 0.52;
          // Casement frame, then the pane standing slightly proud of it: two
          // different sizes at two different depths, so no two faces are ever
          // coplanar and nothing can z-fight.
          box(bags, trim, across(ww + 0.11), wh + 0.11, along(ww + 0.11), px + f.nx * 0.02, y, pz + f.nz * 0.02, trimOpts(base));
          box(bags, PALETTE.window, across(ww), wh, along(ww), px + f.nx * 0.06, y, pz + f.nz * 0.06, glassOpts);
          // Sill.
          box(bags, trim, across(ww + 0.2), 0.07, along(ww + 0.2), px + f.nx * 0.07, y - wh / 2 - 0.09, pz + f.nz * 0.07, trimOpts(base));
        }
        // A balcony every so often, only away from the shopfront.
        if (!isStreet && f.width > 2.4 && rand() < 0.28) {
          box(bags, trim, f.nx === 0 ? f.width * 0.5 : 0.5, 0.1, f.nx === 0 ? 0.5 : f.width * 0.5, surfX + f.nx * 0.25, y - 0.42, surfZ + f.nz * 0.25, trimOpts(base));
          box(bags, trim, f.nx === 0 ? f.width * 0.5 : 0.08, 0.34, f.nx === 0 ? 0.08 : f.width * 0.5, surfX + f.nx * 0.48, y - 0.2, surfZ + f.nz * 0.48, trimOpts(base));
        }
      }

      /* ---- ground floor ---- */
      if (isStreet) {
        // Shopfront glazing, door, awning, sign.
        box(bags, PALETTE.window, across(w * 0.62), 1.15, along(w * 0.62), surfX + f.nx * 0.05, base + 1.0, surfZ + f.nz * 0.05, glassOpts);
        box(bags, trim, across(w * 0.68), 0.14, along(w * 0.68), surfX + f.nx * 0.09, base + 0.35, surfZ + f.nz * 0.09, trimOpts(base));
        box(bags, '#4a3527', across(0.66), 1.5, along(0.66), surfX + f.nx * 0.07 + ax * (-w * 0.32 + 0.45), base + 0.75, surfZ + f.nz * 0.07 + az * (-w * 0.32 + 0.45), trimOpts(base));

        const stripes = Math.max(3, Math.round(w / 0.5));
        const stripeW = (w * 0.88) / stripes;
        for (let i = 0; i < stripes; i++) {
          const t = -w * 0.44 + stripeW * (i + 0.5);
          box(bags, i % 2 ? '#f6f2e8' : b.roofColor, f.nx === 0 ? stripeW : 0.5, 0.1, f.nx === 0 ? 0.5 : stripeW, surfX + f.nx * 0.26 + ax * t, base + 1.78, surfZ + f.nz * 0.26 + az * t, trimOpts(base));
        }
        // Awning brackets.
        for (const s of [-1, 1]) {
          box(bags, PALETTE.darkMetal, f.nx === 0 ? 0.07 : 0.42, 0.07, f.nx === 0 ? 0.42 : 0.07, surfX + f.nx * 0.22 + ax * s * w * 0.42, base + 1.72, surfZ + f.nz * 0.22 + az * s * w * 0.42, trimOpts(base));
        }

        const signW = Math.min(w * 0.9, 3.6);
        const signMesh = new Mesh(
          new PlaneGeometry(signW, signW / 4.2),
          new MeshBasicMaterial({ map: signTexture(b.name, b.emoji) }),
        );
        signMesh.position.set(surfX + f.nx * 0.06, base + 2.06, surfZ + f.nz * 0.06);
        signMesh.rotation.y = f.rot;
        signGroup.add(signMesh);
      } else {
        // Plain ground floor elsewhere: a service door and low windows.
        const gCols = Math.max(1, Math.round(f.width / 1.6));
        const gGap = f.width / gCols;
        for (let i = 0; i < gCols; i++) {
          const t = -f.width / 2 + gGap * (i + 0.5);
          const ww = Math.min(0.5, gGap * 0.36);
          box(bags, trim, across(ww + 0.11), 0.86, along(ww + 0.11), surfX + f.nx * 0.02 + ax * t, base + 1.2, surfZ + f.nz * 0.02 + az * t, trimOpts(base));
          box(bags, PALETTE.window, across(ww), 0.74, along(ww), surfX + f.nx * 0.06 + ax * t, base + 1.2, surfZ + f.nz * 0.06 + az * t, glassOpts);
        }
        if (rand() < 0.5) {
          box(bags, PALETTE.darkMetal, across(0.6), 1.3, along(0.6), surfX + f.nx * 0.05 + ax * (f.width * 0.32), base + 0.65, surfZ + f.nz * 0.05 + az * (f.width * 0.32), trimOpts(base));
        }
      }
    }

    const label = labelSprite(b);
    label.position.set(cx, base + H + 1.3, cz);
    signGroup.add(label);
    views.push({ building: b, label });
  }

  flush(bags, parent);
  parent.add(signGroup);
  return views;
}

/* ------------------------------------------------------------------ *
 * Vegetation and street furniture                                     *
 * ------------------------------------------------------------------ */

const dummy = new Object3D();

interface TreeSpot {
  x: number;
  z: number;
  s: number;
  kind: number;
}

function treeSpots(): TreeSpot[] {
  const rand = mulberry32(7);
  const spots: TreeSpot[] = [];
  const blocked = (x: number, z: number) =>
    BUILDINGS.some(
      (b) => x > b.x - 0.7 && x < b.x + b.w + 0.7 && z > b.y - 0.7 && z < b.y + b.h + 0.7,
    );

  for (let i = 0; i < 30; i++) {
    const x = 0.6 + rand() * (PARK.w - 1.2);
    const z = 0.6 + rand() * (PARK.h - 1.2);
    if (x > 1.0 && x < 3.2 && z > 1.4 && z < 3.0) continue; // keep the pond clear
    spots.push({ x, z, s: 0.9 + rand() * 0.6, kind: Math.floor(rand() * 3) });
  }
  for (let i = 0; i < 420; i++) {
    const x = rand() * GW;
    const z = rand() * GH;
    if (isRoad(Math.floor(x), Math.floor(z))) continue;
    if (x < PARK.w && z < PARK.h) continue;
    if (blocked(x, z)) continue;
    spots.push({ x, z, s: 0.75 + rand() * 0.65, kind: Math.floor(rand() * 3) });
  }
  // Street trees along the kerbs.
  for (const r of HROADS) {
    for (let x = 1.5; x < GW; x += 3.5) {
      if (vColSet.has(Math.floor(x))) continue;
      for (const z of [r.rows[0] - 0.5, r.rows[ROAD_W - 1] + 1.5]) {
        if (z < 0 || z > GH || blocked(x, z)) continue;
        spots.push({ x, z, s: 0.85 + rand() * 0.25, kind: 0 });
      }
    }
  }
  return spots;
}

function buildVegetation(parent: Group): void {
  const rand = mulberry32(21);
  const spots = treeSpots();

  const trunkGeo = new CylinderGeometry(0.08, 0.14, 1, 7);
  trunkGeo.translate(0, 0.5, 0);
  const trunks = new InstancedMesh(
    trunkGeo,
    mat(PALETTE.trunk, { flat: true, roughness: 1 }),
    spots.length,
  );
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  parent.add(trunks);

  // Three species, each built from two stacked blobs so canopies read as
  // volumes rather than single spheres.
  const canopies: { geo: BufferGeometry; color: string; lift: number }[] = [
    { geo: new IcosahedronGeometry(0.66, 0), color: PALETTE.leafA, lift: 1.05 },
    { geo: new ConeGeometry(0.72, 1.7, 8), color: PALETTE.leafC, lift: 1.35 },
    { geo: new IcosahedronGeometry(0.6, 0), color: PALETTE.leafB, lift: 1.0 },
  ];
  const buckets: TreeSpot[][] = [[], [], []];
  spots.forEach((s) => buckets[s.kind].push(s));

  spots.forEach((s, i) => {
    dummy.position.set(s.x, CURB, s.z);
    dummy.scale.set(s.s, s.s * (0.9 + rand() * 0.5), s.s);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
  });
  trunks.instanceMatrix.needsUpdate = true;

  canopies.forEach((c, k) => {
    const bucket = buckets[k];
    if (!bucket.length) return;
    // Two layers per species: a big lower blob and a smaller crown.
    for (const layer of [0, 1]) {
      const mesh = new InstancedMesh(
        c.geo,
        mat(layer ? vary(c.color, 2, mulberry32(k + 5)) : c.color, {
          flat: true,
          roughness: 1,
        }),
        bucket.length,
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bucket.forEach((s, i) => {
        const scale = s.s * (layer ? 0.66 : 1) * (0.92 + rand() * 0.3);
        dummy.position.set(s.x, CURB + s.s * (c.lift + layer * 0.55), s.z);
        dummy.scale.setScalar(scale);
        dummy.rotation.set(rand() * 0.3, rand() * Math.PI, rand() * 0.3);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      parent.add(mesh);
    }
  });
}

function buildStreetProps(parent: Group): void {
  const bags: GeoBag = new Map();
  const trim: BoxOpts = { vertexColors: true, ao: CURB };
  const half = ROAD_W / 2;

  // Lamp posts on every corner of every block.
  for (const it of INTERSECTIONS) {
    for (const [dx, dz] of [
      [-half - 0.6, -half - 0.6],
      [half + 0.6, -half - 0.6],
      [-half - 0.6, half + 0.6],
      [half + 0.6, half + 0.6],
    ] as const) {
      const x = it.cx + dx;
      const z = it.cy + dz;
      box(bags, PALETTE.darkMetal, 0.12, 3.1, 0.12, x, CURB + 1.55, z, { ...trim, round: 0.05 });
      box(bags, PALETTE.darkMetal, 0.62, 0.1, 0.14, x - Math.sign(dx) * 0.3, CURB + 3.1, z, trim);
      box(bags, PALETTE.windowLit, 0.4, 0.12, 0.24, x - Math.sign(dx) * 0.56, CURB + 3.02, z, {
        vertexColors: true,
        shade: 1,
      });
    }
  }

  // Benches, bins and bus stops along the main streets.
  for (const r of [HROADS[0], HROADS[2]]) {
    for (let x = 2.5; x < GW; x += 6) {
      if (vColSet.has(Math.floor(x))) continue;
      const z = r.rows[ROAD_W - 1] + 1.5;
      box(bags, '#a5764a', 1.4, 0.1, 0.46, x, CURB + 0.45, z, { ...trim, round: 0.04 });
      box(bags, '#a5764a', 1.4, 0.46, 0.1, x, CURB + 0.68, z - 0.2, { ...trim, round: 0.04 });
      box(bags, PALETTE.darkMetal, 0.1, 0.45, 0.46, x - 0.6, CURB + 0.22, z, trim);
      box(bags, PALETTE.darkMetal, 0.1, 0.45, 0.46, x + 0.6, CURB + 0.22, z, trim);
      box(bags, '#4f7f6a', 0.36, 0.55, 0.36, x + 1.7, CURB + 0.27, z, { ...trim, round: 0.05 });
    }
  }
  flush(bags, parent);
}

function buildPark(parent: Group): void {
  const bags: GeoBag = new Map();
  const turf: BoxOpts = { map: 'grass', vertexColors: true, shade: 1 };
  const stone: BoxOpts = { map: 'paving', vertexColors: true, shade: 1 };

  box(bags, PALETTE.park, PARK.w - 0.2, 0.05, PARK.h - 0.2, PARK.w / 2, CURB + 0.035, PARK.h / 2, turf);
  box(bags, PALETTE.curb, 2.4, 0.12, 1.8, 2.05, CURB + 0.03, 2.2, stone);
  box(bags, PALETTE.water, 2.1, 0.09, 1.5, 2.05, CURB + 0.06, 2.2, { vertexColors: true, shade: 1, roughness: 0.15 });
  box(bags, '#e8e4dc', 0.44, 0.7, 0.44, 3.7, CURB + 0.35, 1.0, { vertexColors: true, ao: CURB, round: 0.06 });
  box(bags, '#dfe9ef', 0.95, 0.14, 0.95, 3.7, CURB + 0.72, 1.0, { vertexColors: true, ao: CURB });
  box(bags, '#cfc6ae', PARK.w - 0.6, 0.03, 0.6, PARK.w / 2, CURB + 0.06, 4.0, stone);
  box(bags, '#cfc6ae', 0.6, 0.03, PARK.h - 1.4, 4.1, CURB + 0.06, PARK.h / 2, stone);
  flush(bags, parent, true, true);
}

/* ------------------------------------------------------------------ *
 * Public API                                                          *
 * ------------------------------------------------------------------ */

export class City {
  readonly group = new Group();
  readonly views: BuildingView[];
  /** Marker that pulses over the building a hint points at. */
  readonly hintMarker: Mesh;

  constructor() {
    buildGround(this.group);
    buildPark(this.group);
    this.views = buildBuildings(this.group);
    buildVegetation(this.group);
    buildStreetProps(this.group);

    const geo = new ConeGeometry(0.55, 1.1, 4);
    geo.rotateX(Math.PI);
    this.hintMarker = new Mesh(geo, new MeshBasicMaterial({ color: '#ffd447' }));
    this.hintMarker.visible = false;
    this.hintMarker.renderOrder = 4;
    this.group.add(this.hintMarker);

    this.group.updateMatrixWorld(true);
  }

  /**
   * Name plates float over the two closest places only. Showing every sign at
   * once buried the city under text — and the point is to make the student
   * walk up to a shop and read it, not to hand them the whole map.
   */
  update(playerX: number, playerZ: number, time: number, hintTarget: Building | null): void {
    let bestA: BuildingView | null = null;
    let bestB: BuildingView | null = null;
    let dA = Infinity;
    let dB = Infinity;
    for (const v of this.views) {
      v.label.visible = false;
      const b = v.building;
      const dx = b.x + b.w / 2 - playerX;
      const dz = b.y + b.h / 2 - playerZ;
      const dist = dx * dx + dz * dz;
      if (dist > 64) continue;
      if (dist < dA) {
        dB = dA;
        bestB = bestA;
        dA = dist;
        bestA = v;
      } else if (dist < dB) {
        dB = dist;
        bestB = v;
      }
    }
    if (bestA) bestA.label.visible = true;
    if (bestB) bestB.label.visible = true;

    if (hintTarget) {
      this.hintMarker.visible = true;
      this.hintMarker.position.set(
        hintTarget.x + hintTarget.w / 2,
        CURB + hintTarget.height + 2.1 + Math.sin(time * 3) * 0.18,
        hintTarget.y + hintTarget.h / 2,
      );
      this.hintMarker.rotation.y = time * 1.4;
    } else {
      this.hintMarker.visible = false;
    }
  }
}
