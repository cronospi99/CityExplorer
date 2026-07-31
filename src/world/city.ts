/**
 * City geometry builder.
 *
 * Everything is procedural: streets, kerbs, crossings, ninety-odd shopfronts,
 * three parks, a stadium, an airport, trees, lamps and benches are generated
 * from `layout.ts` + `buildings.ts` and then **merged per material**, so the
 * whole city renders in a few dozen draw calls instead of a few thousand
 * meshes.
 *
 * Four things give the result its depth:
 *   1. procedural textures, UV-baked so they tile at a constant world size;
 *   2. ambient occlusion baked into a vertex-colour attribute, which darkens
 *      the base of every wall and the underside of every ledge;
 *   3. real geometry where a texture would lie — window frames, sills,
 *      cornices, parapets, balconies, canopies, planters — on *all four*
 *      facades, so orbiting the camera reveals a different side of the
 *      building rather than a flat back;
 *   4. emissive surfaces registered with the palette, so the day/night cycle
 *      can switch every window, lamp and sign on at dusk in one call.
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  CanvasTexture,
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
  PARKS,
  ROAD_OVERRUN,
  ROAD_W,
  VROADS,
  X_BANDS,
  Y_BANDS,
  hRowSet,
  isRoad,
  vColSet,
  type Zone,
} from './layout';
import { BUILDINGS, FLOOR_H, GROUND_H, type Building } from './buildings';
import { PALETTE, mat, vary, type MatOptions } from '../render/palette';
import { TILE_SIZE, uvScaleBox, uvScaleUniform } from '../render/textures';
import {
  labelTexture,
  pavementNameTexture,
  shopSignTexture,
  streetBladeTexture,
  zoneSignTexture,
} from '../render/signage';
import { mulberry32 } from '../core/rng';

/** Ground level of pavements; roads sit at y = 0. */
export const CURB = 0.16;

export { X_BANDS, Y_BANDS };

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
  }|${opts.glow ?? '-'}|${opts.roughness ?? '-'}|${opts.metalness ?? '-'}`;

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
  /** Rotation about the Y axis, applied about the box's own centre. */
  rotY?: number;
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
  if (opts.rotY) geo.rotateY(opts.rotY);
  geo.translate(x, y, z);
  if (opts.vertexColors) {
    if (opts.ao !== undefined) bakeAo(geo, opts.ao);
    else flatColor(geo, opts.shade ?? 1);
  }
  push(bags, color, opts, geo);
}

/** A rectangular ring of four boxes — stadium tiers, parapets, planters. */
function ring(
  bags: GeoBag,
  color: string,
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  thick: number,
  y: number,
  height: number,
  opts: BoxOpts = {},
): void {
  box(bags, color, halfW * 2, height, thick, cx, y, cz - halfD + thick / 2, opts);
  box(bags, color, halfW * 2, height, thick, cx, y, cz + halfD - thick / 2, opts);
  const inner = halfD * 2 - thick * 2;
  if (inner > 0.05) {
    box(bags, color, thick, height, inner, cx - halfW + thick / 2, y, cz, opts);
    box(bags, color, thick, height, inner, cx + halfW - thick / 2, y, cz, opts);
  }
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
 * Unlit decals (road paint, lettering)                                *
 * ------------------------------------------------------------------ */

/**
 * Flat markings are drawn with unlit materials so they stay crisp inside a
 * shadow — but that also means the sun can never dim them, so every one of
 * them is registered here and tinted by hand when night falls.
 */
interface Tintable {
  material: MeshBasicMaterial;
  base: Color;
  /** How dark this surface goes at midnight (0 = black, 1 = unchanged). */
  floor: number;
}

class DecalPainter {
  private tintables: Tintable[] = [];

  add(mesh: Mesh, floor = 0.42): void {
    this.addMaterial(mesh.material as MeshBasicMaterial, floor);
  }

  addMaterial(material: MeshBasicMaterial, floor = 0.42): void {
    this.tintables.push({ material, base: material.color.clone(), floor });
  }

  setNight(night: number): void {
    for (const t of this.tintables) {
      const k = 1 - (1 - t.floor) * night;
      t.material.color.setRGB(t.base.r * k, t.base.g * k, t.base.b * k);
    }
  }
}

/* ------------------------------------------------------------------ *
 * Lamplight                                                           *
 * ------------------------------------------------------------------ */

/** A soft radial falloff, used for the pool of light under every lamp. */
let poolTexture: CanvasTexture | null = null;
function lampPoolTexture(): CanvasTexture {
  if (poolTexture) return poolTexture;
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,214,150,.8)');
  g.addColorStop(0.35, 'rgba(255,198,128,.34)');
  g.addColorStop(1, 'rgba(255,188,110,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  poolTexture = new CanvasTexture(cv);
  poolTexture.colorSpace = SRGBColorSpace;
  poolTexture.wrapS = RepeatWrapping;
  poolTexture.wrapT = RepeatWrapping;
  return poolTexture;
}

/**
 * The warm circles a street lamp throws on the pavement.
 *
 * Real point lights would be the honest answer, but a hundred of them is not
 * something a classroom laptop will render. An additive decal on the ground
 * costs one draw call for the whole city and reads exactly the same from the
 * game's camera.
 */
class Lamplight {
  private mesh: Mesh | null = null;

  build(parent: Group, spots: { x: number; z: number; r: number }[]): void {
    if (!spots.length) return;
    const geos = spots.map((s) => quad(s.r * 2, s.r * 2, s.x, s.z, CURB + 0.07));
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) return;
    this.mesh = new Mesh(
      merged,
      new MeshBasicMaterial({
        map: lampPoolTexture(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: true,
      }),
    );
    this.mesh.renderOrder = 3;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  setNight(night: number): void {
    if (!this.mesh) return;
    const opacity = Math.max(0, night - 0.15) / 0.85;
    (this.mesh.material as MeshBasicMaterial).opacity = opacity * 0.42;
    this.mesh.visible = opacity > 0.02;
  }
}

/* ------------------------------------------------------------------ *
 * Ground: roads, kerbs, paving, markings, street names                *
 * ------------------------------------------------------------------ */

/** A flat quad lying on the ground, ready to be merged. */
function quad(w: number, d: number, x: number, z: number, y: number): BufferGeometry {
  const g = new PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function buildGround(parent: Group, painter: DecalPainter): void {
  const rand = mulberry32(4242);
  const bags: GeoBag = new Map();
  const road: MatOptions = { map: 'asphalt', vertexColors: true };
  const pave: MatOptions = { map: 'paving', vertexColors: true };
  const turf: MatOptions = { map: 'grass', vertexColors: true };

  // Roads: one long slab per street (asphalt sits at y = 0). Each one runs
  // past the last block and out into the woodland, so the grid never ends on
  // a visible edge.
  const RW = GW + ROAD_OVERRUN * 2;
  const RH = GH + ROAD_OVERRUN * 2;
  for (const r of HROADS) {
    box(bags, PALETTE.asphalt, RW, 0.18, ROAD_W, GW / 2, -0.09, r.rows[0] + ROAD_W / 2, {
      ...road,
      shade: 1,
    });
  }
  for (const r of VROADS) {
    box(bags, PALETTE.asphalt, ROAD_W, 0.18, RH, r.cols[0] + ROAD_W / 2, -0.09, GH / 2, {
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

  /* ---- road paint ---- */
  const half = ROAD_W / 2;
  const marks: BufferGeometry[] = [];
  const solids: BufferGeometry[] = [];

  for (const r of HROADS) {
    const z = r.rows[0] + half;
    // Dashed centre line.
    for (let x = 0.8 - ROAD_OVERRUN; x < GW + ROAD_OVERRUN; x += 2.6) {
      if (vColSet.has(Math.floor(x)) || vColSet.has(Math.floor(x + 1.4))) continue;
      marks.push(quad(1.4, 0.12, x, z, 0.014));
    }
    // Solid edge lines, a hand's width in from the kerb.
    for (const off of [-half + 0.42, half - 0.42]) {
      solids.push(quad(RW, 0.1, GW / 2, z + off, 0.013));
    }
  }
  for (const r of VROADS) {
    const x = r.cols[0] + half;
    for (let z = 0.8 - ROAD_OVERRUN; z < GH + ROAD_OVERRUN; z += 2.6) {
      if (hRowSet.has(Math.floor(z)) || hRowSet.has(Math.floor(z + 1.4))) continue;
      marks.push(quad(0.12, 1.4, x, z, 0.014));
    }
    for (const off of [-half + 0.42, half - 0.42]) {
      solids.push(quad(0.1, RH, x + off, GH / 2, 0.013));
    }
  }

  // Stop lines: one on each approach to every junction.
  for (const it of INTERSECTIONS) {
    for (const s of [-1, 1]) {
      solids.push(quad(half - 0.4, 0.26, it.cx + s * (half / 2 + 0.2), it.cy + s * (half + 1.35), 0.015));
      solids.push(quad(0.26, half - 0.4, it.cx - s * (half + 1.35), it.cy + s * (half / 2 + 0.2), 0.015));
    }
  }

  const dashMesh = new Mesh(
    mergeGeometries(marks, false)!,
    new MeshBasicMaterial({ color: PALETTE.laneMark }),
  );
  dashMesh.matrixAutoUpdate = false;
  parent.add(dashMesh);
  painter.add(dashMesh, 0.5);
  marks.forEach((g) => g.dispose());

  const solidMesh = new Mesh(
    mergeGeometries(solids, false)!,
    new MeshBasicMaterial({ color: '#e6dfc6' }),
  );
  solidMesh.matrixAutoUpdate = false;
  parent.add(solidMesh);
  painter.add(solidMesh, 0.5);
  solids.forEach((g) => g.dispose());

  /* ---- zebra crossings ---- */
  const zebra: BufferGeometry[] = [];
  const stripes = ROAD_W >= 4 ? 8 : 6;
  for (const it of INTERSECTIONS) {
    for (let i = 0; i < stripes; i++) {
      const o = -half * 0.76 + (i * half * 1.52) / (stripes - 1);
      zebra.push(quad(0.34, ROAD_W - 0.6, it.cx - half - 0.72, it.cy + o, 0.016));
      zebra.push(quad(0.34, ROAD_W - 0.6, it.cx + half + 0.72, it.cy + o, 0.016));
      zebra.push(quad(ROAD_W - 0.6, 0.34, it.cx + o, it.cy - half - 0.72, 0.016));
      zebra.push(quad(ROAD_W - 0.6, 0.34, it.cx + o, it.cy + half + 0.72, 0.016));
    }
  }
  const zebraMesh = new Mesh(
    mergeGeometries(zebra, false)!,
    new MeshBasicMaterial({ color: PALETTE.crosswalk }),
  );
  zebraMesh.matrixAutoUpdate = false;
  parent.add(zebraMesh);
  painter.add(zebraMesh, 0.55);
  zebra.forEach((g) => g.dispose());
}

/* ------------------------------------------------------------------ *
 * Street names painted on the pavement                                *
 * ------------------------------------------------------------------ */

/**
 * The name of the street, painted along the kerb once per block on both
 * sides. From the game's near-overhead camera this is the *only* label a
 * student can read without walking up to a post, which is exactly why the
 * directions quests can talk about "Oak Street" and be followed.
 */
function buildPavementNames(parent: Group, painter: DecalPainter): void {
  const group = new Group();
  const cache = new Map<string, MeshBasicMaterial>();
  // Every repeat of one street's name shares a texture, so they all merge into
  // a single mesh: nine draw calls for the whole city's lettering.
  const parts = new Map<string, BufferGeometry[]>();

  const material = (name: string): MeshBasicMaterial => {
    let m = cache.get(name);
    if (!m) {
      m = new MeshBasicMaterial({
        map: pavementNameTexture(name),
        transparent: true,
        depthWrite: false,
        opacity: 0.92,
      });
      cache.set(name, m);
    }
    return m;
  };

  const decal = (name: string, x: number, z: number, len: number, vertical: boolean): void => {
    const geo = new PlaneGeometry(len, len / 6.4);
    geo.rotateX(-Math.PI / 2);
    if (vertical) geo.rotateY(-Math.PI / 2);
    geo.translate(x, CURB + 0.055, z);
    let list = parts.get(name);
    if (!list) parts.set(name, (list = []));
    list.push(geo);
  };

  for (const r of HROADS) {
    const north = r.rows[0] - 0.5;
    const south = r.rows[ROAD_W - 1] + 1.5;
    for (const band of X_BANDS) {
      const w = band.b - band.a + 1;
      if (w < 6) continue;
      const cx = band.a + w / 2;
      const len = Math.min(9.5, w - 1.4);
      if (north > 0) decal(r.name, cx, north, len, false);
      if (south < GH) decal(r.name, cx, south, len, false);
    }
  }
  for (const r of VROADS) {
    const west = r.cols[0] - 0.5;
    const east = r.cols[ROAD_W - 1] + 1.5;
    for (const band of Y_BANDS) {
      const d = band.b - band.a + 1;
      if (d < 6) continue;
      const cz = band.a + d / 2;
      const len = Math.min(9.5, d - 1.4);
      if (west > 0) decal(r.name, west, cz, len, true);
      if (east < GW) decal(r.name, east, cz, len, true);
    }
  }

  for (const [name, list] of parts) {
    const merged = mergeGeometries(list, false);
    list.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new Mesh(merged, material(name));
    mesh.renderOrder = 2;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  for (const m of cache.values()) painter.addMaterial(m, 0.34);
  parent.add(group);
}

/**
 * Enamel street blades on a post at every corner: the horizontal street on
 * one plate, the avenue on the other, crossed at right angles like the real
 * thing.
 */
function buildStreetBlades(parent: Group): void {
  const bags: GeoBag = new Map();
  const group = new Group();
  const trim: BoxOpts = { vertexColors: true, ao: CURB };
  const blades = new Map<string, MeshBasicMaterial>();
  const plates = new Map<string, BufferGeometry[]>();

  const bladeMat = (name: string, avenue: boolean): MeshBasicMaterial => {
    let m = blades.get(name);
    if (!m) {
      m = new MeshBasicMaterial({ map: streetBladeTexture(name, avenue), toneMapped: false });
      blades.set(name, m);
    }
    return m;
  };

  const half = ROAD_W / 2;
  for (const it of INTERSECTIONS) {
    // One post per junction, on the north-west corner, out of the crossing.
    const px = it.cx - half - 0.85;
    const pz = it.cy - half - 0.85;
    box(bags, PALETTE.darkMetal, 0.13, 3.5, 0.13, px, CURB + 1.75, pz, { ...trim, round: 0.05 });
    box(bags, PALETTE.darkMetal, 0.3, 0.16, 0.3, px, CURB + 3.5, pz, trim);

    const hName = HROADS[it.hi].name;
    const vName = VROADS[it.vi].name;
    for (const [name, avenue, rot] of [
      [hName, false, 0],
      [vName, true, Math.PI / 2],
    ] as const) {
      bladeMat(name, avenue);
      let list = plates.get(name);
      if (!list) plates.set(name, (list = []));
      // Front and back, so the plate is readable from either approach.
      for (const face of [rot, rot + Math.PI]) {
        const geo = new PlaneGeometry(2.5, 0.52);
        geo.rotateY(face);
        geo.translate(px, CURB + 3.16, pz);
        list.push(geo);
      }
    }
  }
  for (const [name, list] of plates) {
    const merged = mergeGeometries(list, false);
    list.forEach((g) => g.dispose());
    if (merged) group.add(new Mesh(merged, blades.get(name)!));
  }
  flush(bags, parent);
  parent.add(group);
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

/**
 * A floating name plate whose texture is only drawn the first time it is
 * needed. Two of the ninety-odd plates are on screen at any moment, and a
 * student never walks past most of them, so painting them all at boot was
 * tens of megabytes of canvas nobody would ever look at.
 */
function lazyLabelSprite(text: string): Sprite {
  const sprite = new Sprite(new SpriteMaterial({ transparent: true, depthTest: false }));
  sprite.scale.set(3.4, 0.94, 1);
  sprite.renderOrder = 5;
  sprite.visible = false;
  sprite.userData.label = text;
  return sprite;
}

function showLabel(sprite: Sprite): void {
  if (!sprite.material.map) {
    sprite.material.map = labelTexture(sprite.userData.label as string);
    sprite.material.needsUpdate = true;
  }
  sprite.visible = true;
}

const labelSprite = (b: Building): Sprite => lazyLabelSprite(`${b.emoji} ${b.name}`);
const zoneLabelSprite = (z: Zone): Sprite => lazyLabelSprite(`${z.emoji} ${z.name}`);

/* --------------------------- landmark shells --------------------------- */

/**
 * The National Stadium, built as the thing it is: an oval-ish bowl of stepped
 * seating around a marked pitch, wrapped in a colonnaded facade, roofed with a
 * cantilevered canopy and lit by four floodlight towers. It used to be a box
 * with a sign on it.
 */
function buildStadium(bags: GeoBag, b: Building): void {
  const cx = b.x + b.w / 2;
  const cz = b.y + b.h / 2;
  const base = CURB;
  const hw = b.w / 2;
  const hd = b.h / 2;
  const concrete: BoxOpts = { map: 'wall', vertexColors: true, seeThrough: true, ao: base };
  const trim: BoxOpts = { vertexColors: true, seeThrough: true, ao: base };
  const flat = (shade: number): BoxOpts => ({ vertexColors: true, seeThrough: true, shade });

  /* ---- forecourt and pitch ---- */
  box(bags, PALETTE.curb, b.w + 0.6, 0.12, b.h + 0.6, cx, base + 0.06, cz, {
    map: 'paving',
    vertexColors: true,
    shade: 0.94,
  });
  const pw = b.w - 4.4;
  const pd = b.h - 4.0;
  box(bags, PALETTE.pitch, pw, 0.06, pd, cx, base + 0.15, cz, {
    map: 'grass',
    vertexColors: true,
    shade: 1.15,
  });
  for (let i = 0; i < 6; i++) {
    if (i % 2) continue;
    box(bags, PALETTE.pitchStripe, pw / 6, 0.02, pd, cx - pw / 2 + (pw / 6) * (i + 0.5), base + 0.19, cz, flat(1.15));
  }
  box(bags, '#f6f8f4', 0.09, 0.02, pd - 0.3, cx, base + 0.21, cz, flat(1.2));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    box(bags, '#f6f8f4', 0.14, 0.02, 0.14, cx + Math.cos(a) * 0.85, base + 0.21, cz + Math.sin(a) * 0.62, flat(1.2));
  }
  for (const s of [-1, 1]) {
    box(bags, '#f6f8f4', 0.1, 0.55, 1.4, cx + s * (pw / 2 - 0.06), base + 0.42, cz, trim);
  }

  /* ---- three tiers of seating, stepping up and inward ---- */
  const seats = ['#3f6f9c', '#c9563f', '#3f6f9c'];
  for (let t = 0; t < 3; t++) {
    const inset = 0.6 + t * 0.5;
    const y = base + 0.34 + t * 0.72;
    ring(bags, PALETTE.curb, cx, cz, hw - inset + 0.26, hd - inset + 0.26, 0.52, y, 0.72, concrete);
    ring(bags, seats[t], cx, cz, hw - inset, hd - inset, 0.28, y + 0.48, 0.22, flat(1.05));
  }

  /* ---- facade: a colonnade of pilasters with banners between them ---- */
  const wallH = 3.7;
  ring(bags, b.color, cx, cz, hw, hd, 0.45, base + wallH / 2, wallH, concrete);
  // Pale liner just inside the club colour. From the street you look down into
  // this surface far more than at the pitch, so it has to read as concrete
  // catching the sun rather than as the inside of a painted box.
  ring(bags, '#e8e3d5', cx, cz, hw - 0.42, hd - 0.42, 0.16, base + wallH / 2, wallH, concrete);
  const bays = 12;
  for (let i = 0; i <= bays; i++) {
    const x = cx - hw + (b.w * i) / bays;
    for (const s of [-1, 1]) {
      box(bags, '#eee7d8', 0.3, wallH, 0.22, x, base + wallH / 2, cz + s * (hd - 0.05), trim);
    }
    if (i < bays) {
      // A club banner in every second bay, alternating with the seat colours.
      const bx = cx - hw + (b.w * (i + 0.5)) / bays;
      const colour = i % 2 ? seats[0] : seats[1];
      for (const s of [-1, 1]) {
        box(bags, colour, (b.w / bays) * 0.6, 1.5, 0.1, bx, base + 2.55, cz + s * (hd - 0.02), flat(1));
      }
    }
  }
  for (const s of [-1, 1]) {
    box(bags, '#e6ded0', b.w + 0.24, 0.34, 0.34, cx, base + wallH + 0.17, cz + s * hd, trim);
    box(bags, '#e6ded0', 0.34, 0.34, b.h + 0.24, cx + s * hw, base + wallH + 0.17, cz, trim);
  }
  // Side walls get the same colonnade, so orbiting round never finds a blank.
  const sideBays = 8;
  for (let i = 0; i <= sideBays; i++) {
    const z = cz - hd + (b.h * i) / sideBays;
    for (const s of [-1, 1]) {
      box(bags, '#eee7d8', 0.22, wallH, 0.3, cx + s * (hw - 0.05), base + wallH / 2, z, trim);
    }
  }

  /* ---- gates on the street front, with steps and a lit lintel ---- */
  const front = b.face === 'up' ? -1 : 1;
  for (const o of [-hw * 0.55, 0, hw * 0.55]) {
    box(bags, '#2f2a3f', 1.5, 2.1, 0.34, cx + o, base + 1.05, cz + front * (hd - 0.18), flat(0.72));
    box(bags, PALETTE.gold, 1.75, 0.18, 0.4, cx + o, base + 2.22, cz + front * (hd - 0.18), {
      ...trim,
      glow: 'sign',
    });
    box(bags, PALETTE.curb, 2.0, 0.09, 0.7, cx + o, base + 0.05, cz + front * (hd + 0.28), {
      map: 'paving',
      vertexColors: true,
      shade: 0.96,
    });
  }

  /* ---- cantilevered roof over the stands ---- */
  // The soffit is deliberately the brightest surface in the building. Seen
  // from the street the inside of the bowl is a deep recess, and a dark fascia
  // there turned the whole stadium into a black hole in the middle of a block.
  ring(bags, '#cfd4dc', cx, cz, hw + 0.25, hd + 0.25, 0.95, base + 4.4, 0.18, concrete);
  ring(bags, '#f8fafc', cx, cz, hw + 0.12, hd + 0.12, 0.8, base + 4.28, 0.06, flat(1.25));
  ring(bags, '#e8edf2', cx, cz, hw - 0.62, hd - 0.62, 0.14, base + 3.9, 0.72, flat(1.15));
  // Scoreboard hung from the far side, so there is something to look at when
  // the camera peers over the near wall.
  {
    const s = b.face === 'up' ? 1 : -1;
    box(bags, '#1d1a2e', 3.0, 1.15, 0.16, cx, base + 3.15, cz + s * (hd - 0.6), flat(0.8));
    box(bags, '#8ef0b0', 2.6, 0.8, 0.06, cx, base + 3.15, cz + s * (hd - 0.7), {
      vertexColors: true,
      shade: 1,
      glow: 'sign',
    });
  }

  /* ---- floodlight towers and flagpoles ---- */
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = cx + sx * (hw - 0.3);
      const z = cz + sz * (hd - 0.3);
      box(bags, PALETTE.metal, 0.3, 6.0, 0.3, x, base + 3.0, z, { ...trim, round: 0.08 });
      box(bags, PALETTE.darkMetal, 1.6, 0.2, 0.65, x, base + 6.0, z, trim);
      for (let i = 0; i < 4; i++) {
        box(bags, PALETTE.windowLit, 0.32, 0.36, 0.54, x - 0.58 + i * 0.39, base + 6.24, z, {
          vertexColors: true,
          shade: 1,
          glow: 'lamp',
        });
      }
    }
  }
  for (let i = 1; i < 4; i++) {
    const x = cx - hw + (b.w * i) / 4;
    for (const s of [-1, 1]) {
      box(bags, PALETTE.metal, 0.07, 1.5, 0.07, x, base + 5.25, cz + s * (hd + 0.1), trim);
      box(bags, i % 2 ? seats[0] : seats[1], 0.5, 0.34, 0.05, x + 0.28, base + 5.8, cz + s * (hd + 0.1), flat(1.1));
    }
  }
}

/** The airport: a glazed terminal, a canopy over the kerb and a control tower. */
function buildAirport(bags: GeoBag, b: Building): void {
  const cx = b.x + b.w / 2;
  const cz = b.y + b.h / 2;
  const base = CURB;
  const wall: BoxOpts = { map: 'wall', vertexColors: true, seeThrough: true, ao: base, round: 0.08 };
  const trim: BoxOpts = { vertexColors: true, seeThrough: true, ao: base };
  const glass: BoxOpts = { vertexColors: true, seeThrough: true, shade: 1, roughness: 0.12, glow: 'window' };

  const H = 4.0;
  box(bags, b.color, b.w, H, b.h, cx, base + H / 2, cz, wall);
  // Barrel roof, faked with three stepped slabs.
  for (let i = 0; i < 3; i++) {
    const k = i / 3;
    box(bags, '#dfe4ea', b.w - k * 1.6, 0.24, b.h - k * 0.8, cx, base + H + 0.12 + i * 0.22, cz, trim);
  }
  // Glass curtain wall along the street front.
  box(bags, PALETTE.window, b.w - 1.0, 2.6, 0.14, cx, base + 1.5, b.y - 0.02, glass);
  for (let i = 0; i <= 8; i++) {
    box(bags, '#eef1f4', 0.16, 2.7, 0.22, b.x + 0.5 + ((b.w - 1) * i) / 8, base + 1.5, b.y - 0.03, trim);
  }
  // Kerbside canopy on slim columns.
  box(bags, '#eaeef2', b.w - 0.4, 0.16, 1.3, cx, base + 3.05, b.y - 0.6, trim);
  for (let i = 0; i <= 5; i++) {
    box(bags, PALETTE.metal, 0.14, 3.0, 0.14, b.x + 0.6 + ((b.w - 1.2) * i) / 5, base + 1.5, b.y - 1.1, trim);
  }
  // Windows all the way round: the back of the terminal faces Sunset
  // Boulevard, and orbiting the camera must never find a blank wall.
  for (const f of facadesOf(b.w, b.h)) {
    if (f.nz === -1) continue; // the glazed street front, handled above
    const cols = Math.max(2, Math.round(f.width / 1.5));
    const gap = f.width / cols;
    const ax = f.nz;
    const az = -f.nx;
    const across = (v: number) => (f.nx === 0 ? v : 0.12);
    const along = (v: number) => (f.nx === 0 ? 0.12 : v);
    for (const y of [base + 1.4, base + 2.9]) {
      for (let i = 0; i < cols; i++) {
        const t = -f.width / 2 + gap * (i + 0.5);
        const px = cx + f.nx * f.depth + ax * t;
        const pz = cz + f.nz * f.depth + az * t;
        box(bags, '#eef1f4', across(0.78), 0.86, along(0.78), px + f.nx * 0.02, y, pz + f.nz * 0.02, trim);
        box(bags, PALETTE.window, across(0.66), 0.74, along(0.66), px + f.nx * 0.06, y, pz + f.nz * 0.06, glass);
      }
    }
  }

  // Control tower at the far end.
  const tx = b.x + b.w - 1.2;
  const tz = b.y + b.h - 1.1;
  box(bags, '#e4e8ee', 0.8, 6.4, 0.8, tx, base + 3.2, tz, { ...wall, round: 0.2 });
  box(bags, PALETTE.window, 1.5, 1.0, 1.5, tx, base + 6.7, tz, glass);
  box(bags, '#cdd4dc', 1.7, 0.18, 1.7, tx, base + 7.3, tz, trim);
  box(bags, PALETTE.darkMetal, 0.08, 1.1, 0.08, tx, base + 7.9, tz, trim);
  box(bags, '#ff5a4a', 0.18, 0.18, 0.18, tx, base + 8.5, tz, { vertexColors: true, shade: 1, glow: 'beacon' });
}

/** The bus terminal: a long canopy over numbered bays. */
function buildTerminal(bags: GeoBag, b: Building): void {
  const cx = b.x + b.w / 2;
  const cz = b.y + b.h / 2;
  const base = CURB;
  const wall: BoxOpts = { map: 'wall', vertexColors: true, seeThrough: true, ao: base, round: 0.07 };
  const trim: BoxOpts = { vertexColors: true, seeThrough: true, ao: base };
  const glass: BoxOpts = { vertexColors: true, seeThrough: true, shade: 1, roughness: 0.12, glow: 'window' };

  const H = 3.4;
  box(bags, b.color, b.w, H, b.h - 1.4, cx, base + H / 2, cz + 0.7, wall);
  box(bags, '#b8823f', b.w + 0.2, 0.22, b.h - 1.2, cx, base + H + 0.1, cz + 0.7, trim);
  // Bay canopy along the front, with a bright soffit and slim posts.
  box(bags, '#e6d3a8', b.w, 0.18, 1.6, cx, base + 2.9, b.y + 0.7, trim);
  box(bags, '#fdf6e4', b.w - 0.2, 0.05, 1.4, cx, base + 2.8, b.y + 0.7, { vertexColors: true, shade: 1 });
  const bays = 5;
  for (let i = 0; i <= bays; i++) {
    const x = b.x + 0.35 + ((b.w - 0.7) * i) / bays;
    box(bags, PALETTE.darkMetal, 0.14, 2.8, 0.14, x, base + 1.4, b.y + 0.15, trim);
  }
  for (let i = 0; i < bays; i++) {
    const x = b.x + 0.35 + (b.w - 0.7) * ((i + 0.5) / bays);
    box(bags, PALETTE.window, 1.2, 1.7, 0.12, x, base + 1.5, b.y + 1.42, glass);
    box(bags, '#f0e6cc', 0.5, 0.34, 0.1, x, base + 2.55, b.y + 1.4, { ...trim, glow: 'sign' });
  }
  // Waiting-hall glazing on the back and the two ends.
  for (const [nx, nz, width, px, pz] of [
    [0, 1, b.w, cx, b.y + b.h - 0.02],
    [-1, 0, b.h - 1.4, b.x + 0.02, cz + 0.7],
    [1, 0, b.h - 1.4, b.x + b.w - 0.02, cz + 0.7],
  ] as const) {
    const cols = Math.max(2, Math.round(width / 1.5));
    for (let i = 0; i < cols; i++) {
      const t = -width / 2 + (width / cols) * (i + 0.5);
      const wx = px + (nx === 0 ? t : 0);
      const wz = pz + (nx === 0 ? 0 : t);
      box(bags, '#f4ead2', nx === 0 ? 0.86 : 0.12, 1.5, nx === 0 ? 0.12 : 0.86, wx, base + 1.6, wz, trim);
      box(bags, PALETTE.window, nx === 0 ? 0.72 : 0.1, 1.36, nx === 0 ? 0.1 : 0.72, wx + nx * 0.05, base + 1.6, wz + nz * 0.05, glass);
    }
  }
}

/* ----------------------------- generic shell ---------------------------- */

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

    // Landmarks get their own shell and skip the shop machinery entirely.
    if (b.landmark) {
      if (b.landmark === 'stadium') buildStadium(bags, b);
      else if (b.landmark === 'airport') buildAirport(bags, b);
      else buildTerminal(bags, b);
      const sign = new Mesh(
        new PlaneGeometry(Math.min(w * 0.55, 5.2), Math.min(w * 0.55, 5.2) / 4.36),
        new MeshBasicMaterial({ map: shopSignTexture(b.name, b.emoji, b.color), transparent: true }),
      );
      const front = b.face === 'up' ? b.y - 0.24 : b.y + d + 0.24;
      sign.position.set(cx, base + 3.9, front);
      sign.rotation.y = b.face === 'up' ? Math.PI : 0;
      signGroup.add(sign);
      const landmarkLabel = labelSprite(b);
      landmarkLabel.position.set(cx, base + (b.landmark === 'stadium' ? 7.2 : 6.4), cz);
      signGroup.add(landmarkLabel);
      views.push({ building: b, label: landmarkLabel });
      continue;
    }

    /* ---- main volume, with an occasional setback tower ---- */
    const tall = b.floors >= 5 && rand() < 0.6;
    const mainH = tall ? GROUND_H + (b.floors - 3) * FLOOR_H : H;
    box(bags, body, w, mainH, d, cx, base + mainH / 2, cz, wallOpts(base));

    // A plinth of a slightly darker stone: real streets almost never have a
    // wall meeting the pavement without one, and it hides the seam.
    box(bags, cornice, w + 0.1, 0.34, d + 0.1, cx, base + 0.17, cz, trimOpts(base));

    // Cornice at the top of the main volume — catches the light and stops the
    // silhouette reading as a bare extruded rectangle.
    box(bags, cornice, w + 0.14, 0.12, d + 0.14, cx, base + mainH - 0.06, cz, trimOpts(base));
    // A string course halfway up breaks tall facades into two readable storeys.
    if (mainH > 4) {
      box(bags, cornice, w + 0.08, 0.08, d + 0.08, cx, base + GROUND_H + 0.02, cz, trimOpts(base));
    }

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
    // Rooftop clutter: plant, water tank, stair head, antenna, roof garden.
    if (rand() < 0.75) {
      box(bags, PALETTE.metal, 0.55, 0.38, 0.55, cx + (rand() - 0.5) * (roofW - 1.1), base + H + 0.29, cz + (rand() - 0.5) * (roofD - 1), trimOpts(base));
    }
    if (rand() < 0.4) {
      box(bags, trim, 0.7, 0.6, 0.7, cx - roofW * 0.25, base + H + 0.4, cz + roofD * 0.2, trimOpts(base));
    }
    if (rand() < 0.35) {
      box(bags, PALETTE.darkMetal, 0.08, 1.3, 0.08, cx + roofW / 2 - 0.35, base + H + 0.75, cz, trimOpts(base));
    }
    if (rand() < 0.3 && roofW > 2.4) {
      // A little roof terrace: two planters and a parasol post.
      for (const s of [-1, 1]) {
        box(bags, PALETTE.planter, 0.9, 0.26, 0.34, cx + s * roofW * 0.24, base + H + 0.23, cz - roofD * 0.22, trimOpts(base));
        box(bags, PALETTE.leafA, 0.78, 0.22, 0.26, cx + s * roofW * 0.24, base + H + 0.42, cz - roofD * 0.22, { vertexColors: true, shade: 1, flat: true });
      }
    }

    /* ---- windows on every facade ---- */
    const glassLit: BoxOpts = { vertexColors: true, seeThrough: true, shade: 1, roughness: 0.14, glow: 'window' };
    const glassDark: BoxOpts = { vertexColors: true, seeThrough: true, shade: 1, roughness: 0.14 };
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
          // Roughly two thirds of the flats have their lights on at night; the
          // rest keep their daytime glass, so the skyline is not a uniform grid
          // of identical lit squares.
          const lit = rand() < 0.62;
          // Casement frame, then the pane standing slightly proud of it: two
          // different sizes at two different depths, so no two faces are ever
          // coplanar and nothing can z-fight.
          box(bags, trim, across(ww + 0.11), wh + 0.11, along(ww + 0.11), px + f.nx * 0.02, y, pz + f.nz * 0.02, trimOpts(base));
          box(bags, lit ? PALETTE.window : PALETTE.windowDark, across(ww), wh, along(ww), px + f.nx * 0.06, y, pz + f.nz * 0.06, lit ? glassLit : glassDark);
          // Sill.
          box(bags, trim, across(ww + 0.2), 0.07, along(ww + 0.2), px + f.nx * 0.07, y - wh / 2 - 0.09, pz + f.nz * 0.07, trimOpts(base));
          // Every so often a window box of geraniums.
          if (rand() < 0.16) {
            box(bags, PALETTE.planter, across(ww + 0.16), 0.13, along(ww + 0.16), px + f.nx * 0.13, y - wh / 2 - 0.19, pz + f.nz * 0.13, trimOpts(base));
            box(bags, '#d0587a', across(ww + 0.1), 0.1, along(ww + 0.1), px + f.nx * 0.14, y - wh / 2 - 0.09, pz + f.nz * 0.14, { vertexColors: true, shade: 1, flat: true });
          }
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
        box(bags, PALETTE.window, across(w * 0.62), 1.15, along(w * 0.62), surfX + f.nx * 0.05, base + 1.0, surfZ + f.nz * 0.05, glassLit);
        box(bags, trim, across(w * 0.68), 0.14, along(w * 0.68), surfX + f.nx * 0.09, base + 0.35, surfZ + f.nz * 0.09, trimOpts(base));
        box(bags, '#4a3527', across(0.66), 1.5, along(0.66), surfX + f.nx * 0.07 + ax * (-w * 0.32 + 0.45), base + 0.75, surfZ + f.nz * 0.07 + az * (-w * 0.32 + 0.45), trimOpts(base));
        // Two steps up to the door, and a brass handle.
        box(bags, cornice, across(1.0), 0.09, along(1.0), surfX + f.nx * 0.34 + ax * (-w * 0.32 + 0.45), base + 0.045, surfZ + f.nz * 0.34 + az * (-w * 0.32 + 0.45), trimOpts(base));
        box(bags, PALETTE.gold, across(0.1), 0.1, along(0.1), surfX + f.nx * 0.4 + ax * (-w * 0.32 + 0.72), base + 0.82, surfZ + f.nz * 0.4 + az * (-w * 0.32 + 0.72), { vertexColors: true, shade: 1, metalness: 0.4, roughness: 0.35 });

        const stripes = Math.max(3, Math.round(w / 0.5));
        const stripeW = (w * 0.88) / stripes;
        for (let i = 0; i < stripes; i++) {
          const t = -w * 0.44 + stripeW * (i + 0.5);
          box(bags, i % 2 ? PALETTE.awningA : b.roofColor, f.nx === 0 ? stripeW : 0.5, 0.1, f.nx === 0 ? 0.5 : stripeW, surfX + f.nx * 0.26 + ax * t, base + 1.78, surfZ + f.nz * 0.26 + az * t, trimOpts(base));
        }
        // Awning brackets.
        for (const s of [-1, 1]) {
          box(bags, PALETTE.darkMetal, f.nx === 0 ? 0.07 : 0.42, 0.07, f.nx === 0 ? 0.42 : 0.07, surfX + f.nx * 0.22 + ax * s * w * 0.42, base + 1.72, surfZ + f.nz * 0.22 + az * s * w * 0.42, trimOpts(base));
        }
        // A string of festoon lights under the awning: nothing by day, a warm
        // dotted line along the whole street after dark.
        const bulbs = Math.max(3, Math.round(w * 1.6));
        for (let i = 0; i < bulbs; i++) {
          const t = -w * 0.42 + (w * 0.84 * (i + 0.5)) / bulbs;
          box(bags, PALETTE.windowLit, 0.08, 0.08, 0.08, surfX + f.nx * 0.42 + ax * t, base + 1.62, surfZ + f.nz * 0.42 + az * t, { vertexColors: true, shade: 1, glow: 'lamp' });
        }
        // Planters flanking the door.
        for (const s of [-1, 1]) {
          box(bags, PALETTE.planter, 0.34, 0.36, 0.34, surfX + f.nx * 0.42 + ax * s * w * 0.36, base + 0.18, surfZ + f.nz * 0.42 + az * s * w * 0.36, { ...trimOpts(base), round: 0.05 });
          box(bags, PALETTE.leafB, 0.4, 0.3, 0.4, surfX + f.nx * 0.42 + ax * s * w * 0.36, base + 0.5, surfZ + f.nz * 0.42 + az * s * w * 0.36, { vertexColors: true, shade: 1, flat: true });
        }

        const signW = Math.min(w * 0.9, 3.6);
        const signMesh = new Mesh(
          new PlaneGeometry(signW, signW / 4.36),
          new MeshBasicMaterial({ map: shopSignTexture(b.name, b.emoji, b.color), transparent: true }),
        );
        signMesh.position.set(surfX + f.nx * 0.06, base + 2.06, surfZ + f.nz * 0.06);
        signMesh.rotation.y = f.rot;
        signGroup.add(signMesh);
        // A slim lit box behind the fascia so the sign reads as illuminated.
        box(bags, PALETTE.signPlate, across(signW + 0.1), signW / 4.36 + 0.1, along(signW + 0.1), surfX + f.nx * 0.02, base + 2.06, surfZ + f.nz * 0.02, { vertexColors: true, shade: 1, glow: 'sign' });
      } else {
        // Plain ground floor elsewhere: a service door and low windows.
        const gCols = Math.max(1, Math.round(f.width / 1.6));
        const gGap = f.width / gCols;
        for (let i = 0; i < gCols; i++) {
          const t = -f.width / 2 + gGap * (i + 0.5);
          const ww = Math.min(0.5, gGap * 0.36);
          box(bags, trim, across(ww + 0.11), 0.86, along(ww + 0.11), surfX + f.nx * 0.02 + ax * t, base + 1.2, surfZ + f.nz * 0.02 + az * t, trimOpts(base));
          box(bags, PALETTE.window, across(ww), 0.74, along(ww), surfX + f.nx * 0.06 + ax * t, base + 1.2, surfZ + f.nz * 0.06 + az * t, glassDark);
        }
        if (rand() < 0.5) {
          box(bags, PALETTE.darkMetal, across(0.6), 1.3, along(0.6), surfX + f.nx * 0.05 + ax * (f.width * 0.32), base + 0.65, surfZ + f.nz * 0.05 + az * (f.width * 0.32), trimOpts(base));
        }
        // Air-conditioning units and a downpipe: the back of a building is
        // never as tidy as the front, and saying so is what sells it.
        if (rand() < 0.55) {
          box(bags, PALETTE.metal, across(0.42), 0.34, along(0.42), surfX + f.nx * 0.2 + ax * (f.width * 0.2), base + 2.5, surfZ + f.nz * 0.2 + az * (f.width * 0.2), trimOpts(base));
        }
        box(bags, cornice, across(0.14), mainH - 0.4, along(0.14), surfX + f.nx * 0.08 + ax * (f.width * 0.44), base + mainH / 2, surfZ + f.nz * 0.08 + az * (f.width * 0.44), trimOpts(base));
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
  const inPark = (x: number, z: number) =>
    PARKS.find((p) => x > p.x && x < p.x + p.w && z > p.y && z < p.y + p.h);

  // Park planting: dense in Central and Riverside, sparse around the pitches.
  for (const p of PARKS) {
    const count = p.kind === 'sports' ? 16 : 46;
    for (let i = 0; i < count; i++) {
      const x = p.x + 0.8 + rand() * (p.w - 1.6);
      const z = p.y + 0.8 + rand() * (p.h - 1.6);
      // Keep the water, the lawns and the pitches clear.
      if (p.kind === 'central' && x > 1.1 && x < 4.6 && z > 1.6 && z < 4.4) continue;
      if (p.kind === 'riverside' && z > p.y + 2.2 && z < p.y + 6) continue;
      if (p.kind === 'sports' && x > p.x + 1.6 && x < p.x + p.w - 1.6 && z > p.y + 1.2) continue;
      spots.push({ x, z, s: 0.9 + rand() * 0.6, kind: Math.floor(rand() * 3) });
    }
  }

  for (let i = 0; i < 900; i++) {
    const x = rand() * GW;
    const z = rand() * GH;
    if (isRoad(Math.floor(x), Math.floor(z))) continue;
    if (inPark(x, z)) continue;
    if (blocked(x, z)) continue;
    spots.push({ x, z, s: 0.75 + rand() * 0.65, kind: Math.floor(rand() * 3) });
  }
  // A belt of woodland beyond the city limits. Without it the last block ends
  // at a hard line on an empty lawn; with it the city simply thins out into
  // trees and the fog takes over.
  const MARGIN = 26;
  for (let i = 0; i < 700; i++) {
    const x = -MARGIN + rand() * (GW + MARGIN * 2);
    const z = -MARGIN + rand() * (GH + MARGIN * 2);
    if (x > -1 && x < GW + 1 && z > -1 && z < GH + 1) continue;
    // Thicker the further out you look, so the edge itself stays open.
    const edge = Math.min(
      Math.max(-x, x - GW, 0) + Math.max(-z, z - GH, 0),
      MARGIN,
    );
    if (rand() > 0.25 + (edge / MARGIN) * 0.75) continue;
    spots.push({ x, z, s: 0.9 + rand() * 0.8, kind: Math.floor(rand() * 3) });
  }

  // Street trees along the kerbs.
  for (const r of HROADS) {
    for (let x = 1.5; x < GW; x += 3.6) {
      if (vColSet.has(Math.floor(x))) continue;
      for (const z of [r.rows[0] - 0.5, r.rows[ROAD_W - 1] + 1.5]) {
        if (z < 0 || z > GH || blocked(x, z)) continue;
        spots.push({ x, z, s: 0.85 + rand() * 0.25, kind: 0 });
      }
    }
  }
  for (const r of VROADS) {
    for (let z = 1.5; z < GH; z += 3.6) {
      if (hRowSet.has(Math.floor(z))) continue;
      for (const x of [r.cols[0] - 0.5, r.cols[ROAD_W - 1] + 1.5]) {
        if (x < 0 || x > GW || blocked(x, z)) continue;
        spots.push({ x, z, s: 0.85 + rand() * 0.25, kind: 2 });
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

function buildStreetProps(parent: Group, lamplight: Lamplight): void {
  const bags: GeoBag = new Map();
  const rand = mulberry32(515);
  const pools: { x: number; z: number; r: number }[] = [];
  const trim: BoxOpts = { vertexColors: true, ao: CURB };
  const lamp: BoxOpts = { vertexColors: true, shade: 1, glow: 'lamp' };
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
      box(bags, PALETTE.darkMetal, 0.12, 3.4, 0.12, x, CURB + 1.7, z, { ...trim, round: 0.05 });
      box(bags, PALETTE.darkMetal, 0.7, 0.1, 0.14, x - Math.sign(dx) * 0.34, CURB + 3.4, z, trim);
      box(bags, PALETTE.windowLit, 0.44, 0.12, 0.26, x - Math.sign(dx) * 0.62, CURB + 3.32, z, lamp);
      pools.push({ x: x - Math.sign(dx) * 0.62, z, r: 3.0 });
      // A short bollard row keeps cars off the corner and gives the crossing
      // a visible edge from above.
      for (let i = 0; i < 3; i++) {
        box(bags, PALETTE.metal, 0.14, 0.6, 0.14, x - Math.sign(dx) * (0.1 + i * 0.55), CURB + 0.3, z + Math.sign(dz) * 0.55, { ...trim, round: 0.06 });
      }
    }
  }

  // Mid-block lamps, so the long new avenues are not dark between corners.
  for (const r of HROADS) {
    for (let x = 4; x < GW; x += 9) {
      if (vColSet.has(Math.floor(x))) continue;
      for (const z of [r.rows[0] - 0.55, r.rows[ROAD_W - 1] + 1.55]) {
        box(bags, PALETTE.darkMetal, 0.11, 3.2, 0.11, x, CURB + 1.6, z, { ...trim, round: 0.05 });
        box(bags, PALETTE.windowLit, 0.34, 0.14, 0.34, x, CURB + 3.24, z, lamp);
        pools.push({ x, z, r: 2.7 });
      }
    }
  }

  // Benches, bins, hydrants and bus shelters along the busy streets.
  for (const r of [HROADS[0], HROADS[2], HROADS[4]]) {
    for (let x = 3.5; x < GW; x += 7) {
      if (vColSet.has(Math.floor(x))) continue;
      const z = r.rows[ROAD_W - 1] + 1.5;
      box(bags, '#a5764a', 1.4, 0.1, 0.46, x, CURB + 0.45, z, { ...trim, round: 0.04 });
      box(bags, '#a5764a', 1.4, 0.46, 0.1, x, CURB + 0.68, z - 0.2, { ...trim, round: 0.04 });
      box(bags, PALETTE.darkMetal, 0.1, 0.45, 0.46, x - 0.6, CURB + 0.22, z, trim);
      box(bags, PALETTE.darkMetal, 0.1, 0.45, 0.46, x + 0.6, CURB + 0.22, z, trim);
      box(bags, '#4f7f6a', 0.36, 0.55, 0.36, x + 1.7, CURB + 0.27, z, { ...trim, round: 0.05 });
      if (rand() < 0.4) {
        box(bags, '#c34a3f', 0.22, 0.5, 0.22, x - 1.7, CURB + 0.25, z, { ...trim, round: 0.08 });
        box(bags, '#c34a3f', 0.42, 0.12, 0.16, x - 1.7, CURB + 0.36, z, trim);
      }
    }
  }

  // Bus shelters at four stops, on the north pavement of the main streets.
  for (const r of [HROADS[0], HROADS[1], HROADS[3], HROADS[4]]) {
    const x = X_BANDS[2].a + 3.5;
    const z = r.rows[0] - 0.9;
    box(bags, PALETTE.window, 2.6, 1.9, 0.1, x, CURB + 1.05, z - 0.5, { vertexColors: true, shade: 1, roughness: 0.12 });
    box(bags, PALETTE.darkMetal, 2.8, 0.12, 1.3, x, CURB + 2.06, z, trim);
    for (const s of [-1, 1]) {
      box(bags, PALETTE.darkMetal, 0.1, 2.1, 0.1, x + s * 1.3, CURB + 1.05, z + 0.5, trim);
    }
    box(bags, '#b0784a', 2.2, 0.1, 0.38, x, CURB + 0.5, z - 0.28, trim);
    box(bags, PALETTE.windowLit, 0.7, 0.5, 0.06, x + 0.9, CURB + 1.3, z - 0.44, { vertexColors: true, shade: 1, glow: 'sign' });
  }

  // Newspaper kiosks and phone boxes scattered along the avenues.
  for (const r of VROADS) {
    for (const band of Y_BANDS) {
      if (rand() < 0.45) continue;
      const z = band.a + (band.b - band.a) * (0.3 + rand() * 0.4);
      const x = r.cols[0] - 0.9;
      box(bags, '#3f6f8f', 0.7, 1.9, 0.7, x, CURB + 0.95, z, { ...trim, round: 0.07 });
      box(bags, PALETTE.window, 0.5, 1.0, 0.06, x, CURB + 1.2, z - 0.36, { vertexColors: true, shade: 1, glow: 'window' });
      box(bags, '#2b3b4a', 0.86, 0.14, 0.86, x, CURB + 1.96, z, trim);
    }
  }

  lamplight.build(parent, pools);
  flush(bags, parent);
}

/* ------------------------------------------------------------------ *
 * Parks                                                               *
 * ------------------------------------------------------------------ */

function buildCentralPark(bags: GeoBag, p: Zone): void {
  const turf: BoxOpts = { map: 'grass', vertexColors: true, shade: 1 };
  const stone: BoxOpts = { map: 'paving', vertexColors: true, shade: 1 };
  const trim: BoxOpts = { vertexColors: true, ao: CURB };
  const cx = p.x + p.w / 2;
  const cz = p.y + p.h / 2;

  box(bags, PALETTE.park, p.w - 0.2, 0.05, p.h - 0.2, cx, CURB + 0.035, cz, turf);

  // Paths: a cross with a circular plaza where they meet.
  box(bags, '#cfc6ae', p.w - 0.6, 0.03, 0.9, cx, CURB + 0.07, cz, stone);
  box(bags, '#cfc6ae', 0.9, 0.03, p.h - 0.6, cx, CURB + 0.07, cz, stone);
  box(bags, '#d8cfb6', 2.6, 0.04, 2.6, cx, CURB + 0.08, cz, { ...stone, round: 0.6 });

  // Fountain at the crossing.
  box(bags, PALETTE.curb, 1.9, 0.28, 1.9, cx, CURB + 0.16, cz, { ...stone, round: 0.4 });
  box(bags, PALETTE.water, 1.5, 0.1, 1.5, cx, CURB + 0.31, cz, { vertexColors: true, shade: 1, roughness: 0.1 });
  box(bags, '#e8e4dc', 0.34, 0.8, 0.34, cx, CURB + 0.7, cz, { ...trim, round: 0.08 });
  box(bags, '#dfe9ef', 0.8, 0.12, 0.8, cx, CURB + 1.14, cz, trim);

  // Pond in the north-west quarter, with a rock and reeds.
  box(bags, PALETTE.curb, 3.4, 0.12, 2.6, p.x + 2.4, CURB + 0.05, p.y + 2.6, stone);
  box(bags, PALETTE.water, 3.0, 0.09, 2.2, p.x + 2.4, CURB + 0.09, p.y + 2.6, { vertexColors: true, shade: 1, roughness: 0.12 });
  box(bags, '#9a9a94', 0.5, 0.34, 0.42, p.x + 3.4, CURB + 0.2, p.y + 1.9, { ...trim, round: 0.12 });

  // Bandstand in the south-east quarter.
  const bx = p.x + p.w - 2.2;
  const bz = p.y + p.h - 2.2;
  box(bags, PALETTE.curb, 2.4, 0.24, 2.4, bx, CURB + 0.12, bz, { ...stone, round: 0.3 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(bags, '#efe6d2', 0.14, 1.7, 0.14, bx + sx * 0.9, CURB + 1.1, bz + sz * 0.9, trim);
    }
  }
  box(bags, '#c4655a', 2.8, 0.2, 2.8, bx, CURB + 2.02, bz, { map: 'roof', vertexColors: true, ao: CURB });
  box(bags, '#a8564c', 1.7, 0.34, 1.7, bx, CURB + 2.22, bz, { map: 'roof', vertexColors: true, ao: CURB });

  // Playground: sandpit, slide, two swings.
  const gx = p.x + 1.9;
  const gz = p.y + p.h - 2.0;
  box(bags, PALETTE.sand, 3.0, 0.06, 2.2, gx, CURB + 0.06, gz, stone);
  box(bags, '#e0a03f', 0.5, 0.1, 1.5, gx - 0.7, CURB + 0.62, gz, { ...trim, rotY: 0.0 });
  box(bags, '#c98a30', 0.5, 1.0, 0.16, gx - 0.7, CURB + 0.5, gz - 0.78, trim);
  box(bags, PALETTE.metal, 0.1, 1.3, 0.1, gx + 0.8, CURB + 0.65, gz - 0.6, trim);
  box(bags, PALETTE.metal, 0.1, 1.3, 0.1, gx + 0.8, CURB + 0.65, gz + 0.6, trim);
  box(bags, PALETTE.metal, 0.1, 0.1, 1.4, gx + 0.8, CURB + 1.3, gz, trim);
  for (const s of [-1, 1]) {
    box(bags, '#3f6f9c', 0.36, 0.08, 0.22, gx + 0.8, CURB + 0.52, gz + s * 0.38, trim);
  }

  // Flower beds along the north edge.
  for (let i = 0; i < 4; i++) {
    const x = p.x + 0.9 + i * 1.7;
    box(bags, PALETTE.planter, 1.3, 0.2, 0.6, x, CURB + 0.12, p.y + 0.75, trim);
    box(bags, i % 2 ? '#d0587a' : '#e8b64c', 1.15, 0.16, 0.46, x, CURB + 0.3, p.y + 0.75, { vertexColors: true, shade: 1, flat: true });
  }
}

function buildRiversidePark(bags: GeoBag, p: Zone): void {
  const turf: BoxOpts = { map: 'grass', vertexColors: true, shade: 1 };
  const stone: BoxOpts = { map: 'paving', vertexColors: true, shade: 1 };
  const trim: BoxOpts = { vertexColors: true, ao: CURB };
  const cx = p.x + p.w / 2;

  box(bags, PALETTE.park, p.w - 0.2, 0.05, p.h - 0.2, cx, CURB + 0.035, p.y + p.h / 2, turf);

  // The lake, with a sandy shore and a timber boardwalk along its north side.
  const lz = p.y + 4.1;
  box(bags, PALETTE.sand, p.w - 1.0, 0.06, 4.6, cx, CURB + 0.05, lz, stone);
  box(bags, PALETTE.water, p.w - 2.0, 0.1, 3.6, cx, CURB + 0.09, lz, {
    vertexColors: true,
    shade: 1,
    roughness: 0.08,
    metalness: 0.15,
  });
  for (let i = 0; i < 9; i++) {
    box(bags, '#9b6f42', 0.7, 0.07, 1.0, p.x + 0.8 + i * 0.78, CURB + 0.1, p.y + 1.9, stone);
  }

  // A jetty reaching into the water, with two moored rowing boats.
  box(bags, '#9b6f42', 0.9, 0.1, 2.4, cx + 1.4, CURB + 0.16, lz, trim);
  for (const s of [-1, 1]) {
    box(bags, PALETTE.darkMetal, 0.1, 0.5, 0.1, cx + 1.4 + s * 0.35, CURB + 0.3, lz - 1.1, trim);
  }
  for (const [ox, oz, col] of [
    [-1.6, -0.4, '#d0705f'],
    [-2.4, 0.9, '#5f8fd0'],
  ] as const) {
    box(bags, col, 1.5, 0.28, 0.6, cx + ox, CURB + 0.22, lz + oz, { ...trim, round: 0.12 });
    box(bags, '#e8dfc8', 1.1, 0.06, 0.16, cx + ox, CURB + 0.34, lz + oz, trim);
  }

  // A picnic lawn at the south end: three tables under the trees.
  for (let i = 0; i < 3; i++) {
    const x = p.x + 1.5 + i * 2.3;
    const z = p.y + p.h - 1.6;
    box(bags, '#b0824e', 1.3, 0.1, 0.8, x, CURB + 0.55, z, { ...trim, round: 0.04 });
    box(bags, '#8f6a3f', 0.12, 0.5, 0.7, x - 0.5, CURB + 0.27, z, trim);
    box(bags, '#8f6a3f', 0.12, 0.5, 0.7, x + 0.5, CURB + 0.27, z, trim);
    for (const s of [-1, 1]) {
      box(bags, '#b0824e', 1.3, 0.08, 0.28, x, CURB + 0.34, z + s * 0.62, trim);
    }
  }
}

function buildSportsPark(bags: GeoBag, p: Zone): void {
  const turf: BoxOpts = { map: 'grass', vertexColors: true, shade: 1 };
  const stone: BoxOpts = { map: 'paving', vertexColors: true, shade: 1 };
  const trim: BoxOpts = { vertexColors: true, ao: CURB };
  const flat: BoxOpts = { vertexColors: true, shade: 1 };
  const cx = p.x + p.w / 2;
  const cz = p.y + p.h / 2;

  box(bags, PALETTE.park, p.w - 0.2, 0.05, p.h - 0.2, cx, CURB + 0.035, cz, turf);

  // Running track around the whole zone, with the infield in pitch green.
  ring(bags, PALETTE.track, cx, cz, p.w / 2 - 0.7, p.h / 2 - 0.7, 0.9, CURB + 0.07, 0.04, stone);
  const fw = p.w - 4.6;
  const fd = p.h - 4.6;
  box(bags, PALETTE.pitch, fw, 0.05, fd, cx, CURB + 0.08, cz, turf);
  box(bags, '#f2f4ee', 0.08, 0.02, fd - 0.4, cx, CURB + 0.11, cz, flat);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    box(bags, '#f2f4ee', 0.12, 0.02, 0.12, cx + Math.cos(a) * 0.8, CURB + 0.11, cz + Math.sin(a) * 0.7, flat);
  }
  // Goals at both ends.
  for (const s of [-1, 1]) {
    const x = cx + s * (fw / 2 - 0.15);
    box(bags, '#f4f6f8', 0.1, 1.0, 0.1, x, CURB + 0.55, cz - 0.9, trim);
    box(bags, '#f4f6f8', 0.1, 1.0, 0.1, x, CURB + 0.55, cz + 0.9, trim);
    box(bags, '#f4f6f8', 0.1, 0.1, 1.9, x, CURB + 1.05, cz, trim);
  }

  // Basketball court in the north corner.
  const bx = p.x + 2.6;
  const bz = p.y + 1.9;
  box(bags, PALETTE.court, 4.0, 0.05, 2.4, bx, CURB + 0.09, bz, stone);
  ring(bags, '#f2f4ee', bx, bz, 1.9, 1.1, 0.07, CURB + 0.12, 0.02, flat);
  for (const s of [-1, 1]) {
    box(bags, PALETTE.metal, 0.1, 1.7, 0.1, bx + s * 1.75, CURB + 0.9, bz, trim);
    box(bags, '#f4f6f8', 0.08, 0.6, 0.8, bx + s * 1.62, CURB + 1.72, bz, trim);
  }

  // Small bleachers facing the pitch, and four floodlights.
  for (let i = 0; i < 3; i++) {
    box(bags, PALETTE.curb, fw * 0.55, 0.3, 0.5, cx, CURB + 0.15 + i * 0.3, cz + fd / 2 + 0.5 + i * 0.5, stone);
    box(bags, '#3f6f9c', fw * 0.53, 0.1, 0.3, cx, CURB + 0.32 + i * 0.3, cz + fd / 2 + 0.5 + i * 0.5, flat);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = cx + sx * (fw / 2 + 0.6);
      const z = cz + sz * (fd / 2 + 0.6);
      box(bags, PALETTE.metal, 0.16, 4.2, 0.16, x, CURB + 2.1, z, { ...trim, round: 0.05 });
      box(bags, PALETTE.windowLit, 0.7, 0.24, 0.3, x, CURB + 4.28, z, { vertexColors: true, shade: 1, glow: 'lamp' });
    }
  }
}

function buildParks(parent: Group): Sprite[] {
  const bags: GeoBag = new Map();
  const labels: Sprite[] = [];
  const signGroup = new Group();

  for (const p of PARKS) {
    if (p.kind === 'central') buildCentralPark(bags, p);
    else if (p.kind === 'riverside') buildRiversidePark(bags, p);
    else buildSportsPark(bags, p);

    // Timber entrance sign on two posts, facing the street the park is on.
    const sx = p.x + p.w / 2;
    const sz = p.kind === 'central' ? p.y + p.h - 0.55 : p.y + 0.55;
    const faceSouth = p.kind === 'central';
    for (const s of [-1, 1]) {
      box(bags, '#6b4826', 0.16, 1.5, 0.16, sx + s * 1.15, CURB + 0.75, sz, {
        vertexColors: true,
        ao: CURB,
      });
    }
    const board = new Mesh(
      new PlaneGeometry(2.9, 0.79),
      new MeshBasicMaterial({ map: zoneSignTexture(p.name, p.emoji), transparent: true }),
    );
    board.position.set(sx, CURB + 1.4, sz + (faceSouth ? 0.09 : -0.09));
    board.rotation.y = faceSouth ? 0 : Math.PI;
    signGroup.add(board);

    const label = zoneLabelSprite(p);
    label.position.set(p.x + p.w / 2, CURB + 3.4, p.y + p.h / 2);
    signGroup.add(label);
    labels.push(label);
  }

  flush(bags, parent, true, true);
  parent.add(signGroup);
  return labels;
}

/* ------------------------------------------------------------------ *
 * Public API                                                          *
 * ------------------------------------------------------------------ */

export class City {
  readonly group = new Group();
  readonly views: BuildingView[];
  /** Marker that pulses over the building a hint points at. */
  readonly hintMarker: Mesh;
  private painter = new DecalPainter();
  private lamplight = new Lamplight();
  private zoneLabels: Sprite[];

  constructor() {
    buildGround(this.group, this.painter);
    buildPavementNames(this.group, this.painter);
    this.zoneLabels = buildParks(this.group);
    this.views = buildBuildings(this.group);
    buildVegetation(this.group);
    buildStreetProps(this.group, this.lamplight);
    buildStreetBlades(this.group);

    const geo = new ConeGeometry(0.55, 1.1, 4);
    geo.rotateX(Math.PI);
    this.hintMarker = new Mesh(geo, new MeshBasicMaterial({ color: '#ffd447' }));
    this.hintMarker.visible = false;
    this.hintMarker.renderOrder = 4;
    this.group.add(this.hintMarker);

    this.group.updateMatrixWorld(true);
  }

  /** Dim the painted markings and light the lamps as the sun goes down. */
  setNight(night: number): void {
    this.painter.setNight(night);
    this.lamplight.setNight(night);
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
    if (bestA) showLabel(bestA.label);
    if (bestB) showLabel(bestB.label);

    // Park plates appear whenever the student is inside or beside the zone.
    PARKS.forEach((p, i) => {
      const dx = Math.max(p.x - playerX, 0, playerX - (p.x + p.w));
      const dz = Math.max(p.y - playerZ, 0, playerZ - (p.y + p.h));
      if (dx * dx + dz * dz < 16) showLabel(this.zoneLabels[i]);
      else this.zoneLabels[i].visible = false;
    });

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
