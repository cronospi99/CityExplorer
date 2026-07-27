/**
 * City geometry builder.
 *
 * Everything is procedural: streets, kerbs, crossings, 55 shopfronts, trees,
 * lamps and benches are generated from `layout.ts` + `buildings.ts` and then
 * **merged per material**, so the whole city renders in a few dozen draw calls
 * instead of a few thousand meshes.
 */

import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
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
  VROADS,
  hRowSet,
  isRoad,
  vColSet,
} from './layout';
import { BUILDINGS, type Building } from './buildings';
import { PALETTE, cutoutMat, mat, vary } from '../render/palette';
import { mulberry32 } from '../core/rng';

/** Ground level of pavements; roads sit at y = 0. */
export const CURB = 0.14;

type GeoBag = Map<string, BufferGeometry[]>;

function bag(bags: GeoBag, color: string): BufferGeometry[] {
  let list = bags.get(color);
  if (!list) bags.set(color, (list = []));
  return list;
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
): void {
  const g = new BoxGeometry(w, h, d);
  g.translate(x, y, z);
  bag(bags, color).push(g);
}

function roundBox(
  bags: GeoBag,
  color: string,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  radius = 0.06,
): void {
  const r = Math.min(radius, w / 2.5, h / 2.5, d / 2.5);
  const g = new RoundedBoxGeometry(w, h, d, 1, r);
  g.translate(x, y, z);
  bag(bags, color).push(g);
}

const cutoutCache = new Map<string, ReturnType<typeof cutoutMat>>();

function flush(
  bags: GeoBag,
  parent: Group,
  cast = true,
  receive = true,
  seeThrough = false,
): void {
  for (const [color, geos] of bags) {
    if (!geos.length) continue;
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    geos.forEach((g) => g.dispose());
    let material = mat(color);
    if (seeThrough) {
      let cm = cutoutCache.get(color);
      if (!cm) cutoutCache.set(color, (cm = cutoutMat(color)));
      material = cm;
    }
    const mesh = new Mesh(merged, material);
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

  // Roads: one long slab per street (asphalt sits at y = 0).
  for (const r of HROADS) box(bags, PALETTE.asphalt, GW, 0.16, 2, GW / 2, -0.08, r.rows[0] + 1);
  for (const r of VROADS) box(bags, PALETTE.asphalt, 2, 0.16, GH, r.cols[0] + 1, -0.08, GH / 2);

  // Blocks: a kerb slab, then the grass inset on top of it.
  for (const xb of X_BANDS) {
    for (const yb of Y_BANDS) {
      const w = xb.b - xb.a + 1;
      const d = yb.b - yb.a + 1;
      const cx = xb.a + w / 2;
      const cz = yb.a + d / 2;
      box(bags, PALETTE.curb, w, CURB, d, cx, CURB / 2, cz);
      box(bags, PALETTE.sidewalk, w - 0.06, 0.02, d - 0.06, cx, CURB, cz);

      // Grass core = the block minus its sidewalk ring (1 tile per road side).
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
          0.03,
          gd,
          xb.a + l + gw / 2,
          CURB + 0.015,
          yb.a + t + gd / 2,
        );
      }
    }
  }
  flush(bags, parent, false, true);

  // Lane markings + crossings are unlit quads so they stay crisp in shadow.
  const marks: BufferGeometry[] = [];
  const dash = (w: number, d: number, x: number, z: number) => {
    const g = new PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0.012, z);
    marks.push(g);
  };
  for (const r of HROADS) {
    const z = r.rows[0] + 1;
    for (let x = 0.5; x < GW; x += 1.6) {
      if (vColSet.has(Math.floor(x))) continue;
      dash(0.85, 0.09, x, z);
    }
  }
  for (const r of VROADS) {
    const x = r.cols[0] + 1;
    for (let z = 0.5; z < GH; z += 1.6) {
      if (hRowSet.has(Math.floor(z))) continue;
      dash(0.09, 0.85, x, z);
    }
  }
  const dashMesh = new Mesh(mergeGeometries(marks, false)!, new MeshBasicMaterial({ color: PALETTE.laneMark }));
  dashMesh.matrixAutoUpdate = false;
  parent.add(dashMesh);
  marks.forEach((g) => g.dispose());

  const zebra: BufferGeometry[] = [];
  const stripe = (w: number, d: number, x: number, z: number) => {
    const g = new PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, 0.014, z);
    zebra.push(g);
  };
  for (const it of INTERSECTIONS) {
    for (let i = 0; i < 5; i++) {
      const o = -0.8 + i * 0.4;
      stripe(0.26, 1.7, it.cx - 1.42, it.cy + o); // west crossing
      stripe(0.26, 1.7, it.cx + 1.42, it.cy + o); // east crossing
      stripe(1.7, 0.26, it.cx + o, it.cy - 1.42); // north crossing
      stripe(1.7, 0.26, it.cx + o, it.cy + 1.42); // south crossing
    }
  }
  const zebraMesh = new Mesh(mergeGeometries(zebra, false)!, new MeshBasicMaterial({ color: PALETTE.crosswalk }));
  zebraMesh.matrixAutoUpdate = false;
  parent.add(zebraMesh);
  zebra.forEach((g) => g.dispose());
}

/* ------------------------------------------------------------------ *
 * Shop signs — the only textures in the game.                         *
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
  tex.anisotropy = 4;
  return tex;
}

function labelSprite(building: Building): Sprite {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 160;
  const ctx = cv.getContext('2d')!;
  const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  ctx.fillStyle = 'rgba(26,16,63,.88)';
  roundRect(8, 8, 496, 100, 26);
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

function buildBuildings(parent: Group): BuildingView[] {
  const rand = mulberry32(1337);
  const bags: GeoBag = new Map();
  const views: BuildingView[] = [];
  const signGroup = new Group();

  for (const b of BUILDINGS) {
    const w = b.w;
    const d = b.h;
    const cx = b.x + w / 2;
    const cz = b.y + d / 2;
    const base = CURB;
    const body = vary(b.color, 1, rand);
    const front = b.face === 'down' ? 1 : -1; // +z = south

    // Main volume, with an occasional setback tower for a varied skyline.
    const tall = b.height > 4.4 && rand() < 0.55;
    const mainH = tall ? b.height * 0.72 : b.height;
    roundBox(bags, body, w, mainH, d, cx, base + mainH / 2, cz, 0.08);
    if (tall) {
      const tw = w * 0.62;
      const td = d * 0.7;
      roundBox(bags, body, tw, b.height - mainH, td, cx, base + mainH + (b.height - mainH) / 2, cz, 0.08);
    }

    // Roof slab + a little rooftop clutter.
    const roofY = base + (tall ? b.height : mainH);
    const roofW = tall ? w * 0.62 + 0.12 : w + 0.12;
    const roofD = tall ? d * 0.7 + 0.12 : d + 0.12;
    box(bags, b.roofColor, roofW, 0.16, roofD, cx, roofY + 0.08, cz);
    if (rand() < 0.7) {
      box(bags, PALETTE.metal, 0.5, 0.34, 0.5, cx + (rand() - 0.5) * (roofW - 1), roofY + 0.33, cz + (rand() - 0.5) * (roofD - 0.9));
    }
    if (rand() < 0.35) {
      box(bags, PALETTE.darkMetal, 0.09, 1.1, 0.09, cx + roofW / 2 - 0.35, roofY + 0.7, cz);
    }

    // Windows: a row per floor on the street facade and on the back.
    const cols = Math.max(2, Math.round(w / 0.95));
    const gap = w / cols;
    for (let f = 1; f < b.floors; f++) {
      const y = base + f * 1.15 + 0.28;
      if (y + 0.4 > roofY) break;
      for (let i = 0; i < cols; i++) {
        const x = b.x + gap * (i + 0.5);
        box(bags, PALETTE.window, gap * 0.52, 0.62, 0.08, x, y, cz + front * (d / 2 + 0.01));
        box(bags, PALETTE.window, gap * 0.52, 0.62, 0.08, x, y, cz - front * (d / 2 + 0.01));
      }
      // Side windows on wide buildings.
      if (d > 2.5) {
        box(bags, PALETTE.window, 0.08, 0.62, d * 0.4, b.x + 0.01, y, cz);
        box(bags, PALETTE.window, 0.08, 0.62, d * 0.4, b.x + w - 0.01, y, cz);
      }
    }

    // Ground floor: shop window, door, awning.
    const fz = cz + front * (d / 2 + 0.02);
    box(bags, PALETTE.window, w * 0.66, 0.78, 0.06, cx, base + 0.72, fz);
    box(bags, '#4a3527', 0.62, 1.0, 0.1, cx - w * 0.34 + 0.36, base + 0.5, fz);
    for (let i = 0; i < Math.max(2, Math.round(w / 0.55)); i++) {
      const stripeW = w * 0.86 / Math.max(2, Math.round(w / 0.55));
      box(
        bags,
        i % 2 ? '#f6f2e8' : b.roofColor,
        stripeW,
        0.08,
        0.44,
        b.x + w * 0.07 + stripeW * (i + 0.5),
        base + 1.32,
        fz + front * 0.2,
      );
    }

    // The sign: an unlit quad on the facade — this is what students read.
    const signW = Math.min(w * 0.92, 3.6);
    const signMesh = new Mesh(
      new PlaneGeometry(signW, signW / 4),
      new MeshBasicMaterial({ map: signTexture(b.name, b.emoji), transparent: false }),
    );
    signMesh.position.set(cx, base + 1.72, fz + front * 0.03);
    if (front < 0) signMesh.rotation.y = Math.PI;
    signGroup.add(signMesh);

    const label = labelSprite(b);
    label.position.set(cx, base + b.height + 1.15, cz);
    signGroup.add(label);
    views.push({ building: b, label });
  }

  flush(bags, parent, true, true, true);
  parent.add(signGroup);
  return views;
}

/* ------------------------------------------------------------------ *
 * Vegetation and street furniture                                     *
 * ------------------------------------------------------------------ */

const dummy = new Object3D();

function instanced(geo: BufferGeometry, color: string, count: number, parent: Group): InstancedMesh {
  const m = new InstancedMesh(geo, mat(color, { flat: true }), count);
  m.castShadow = true;
  m.receiveShadow = true;
  m.instanceMatrix.setUsage(35044 /* StaticDrawUsage */);
  parent.add(m);
  return m;
}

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
    BUILDINGS.some((b) => x > b.x - 0.6 && x < b.x + b.w + 0.6 && z > b.y - 0.6 && z < b.y + b.h + 0.6);

  // Park trees.
  for (let i = 0; i < 26; i++) {
    const x = 0.6 + rand() * (PARK.w - 1.2);
    const z = 0.6 + rand() * (PARK.h - 1.2);
    if (x > 1.0 && x < 3.2 && z > 1.4 && z < 3.0) continue; // keep the pond clear
    spots.push({ x, z, s: 0.85 + rand() * 0.5, kind: Math.floor(rand() * 3) });
  }
  // Trees inside the blocks (the green courtyards you see from above).
  for (let i = 0; i < 260; i++) {
    const x = rand() * GW;
    const z = rand() * GH;
    const tx = Math.floor(x);
    const tz = Math.floor(z);
    if (isRoad(tx, tz)) continue;
    if (x < PARK.w && z < PARK.h) continue;
    if (blocked(x, z)) continue;
    spots.push({ x, z, s: 0.7 + rand() * 0.6, kind: Math.floor(rand() * 3) });
  }
  // Street trees along the kerbs.
  for (const r of HROADS) {
    for (let x = 1.5; x < GW; x += 3) {
      if (vColSet.has(Math.floor(x))) continue;
      for (const z of [r.rows[0] - 0.5, r.rows[1] + 1.5]) {
        if (z < 0 || z > GH || blocked(x, z)) continue;
        spots.push({ x, z, s: 0.75 + rand() * 0.25, kind: 0 });
      }
    }
  }
  return spots;
}

function buildVegetation(parent: Group): void {
  const rand = mulberry32(21);
  const spots = treeSpots();

  const trunkGeo = new CylinderGeometry(0.09, 0.13, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const trunks = instanced(trunkGeo, PALETTE.trunk, spots.length, parent);

  const leafGeos = [
    new IcosahedronGeometry(0.62, 0),
    new CylinderGeometry(0, 0.72, 1.5, 7),
    new IcosahedronGeometry(0.52, 1),
  ];
  const leafColors = [PALETTE.leafA, PALETTE.leafB, PALETTE.leafC];
  const buckets: TreeSpot[][] = [[], [], []];
  spots.forEach((s) => buckets[s.kind].push(s));

  spots.forEach((s, i) => {
    dummy.position.set(s.x, CURB, s.z);
    dummy.scale.set(s.s, s.s * (0.9 + rand() * 0.4), s.s);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
  });
  trunks.instanceMatrix.needsUpdate = true;

  buckets.forEach((bucket, k) => {
    if (!bucket.length) return;
    const mesh = instanced(leafGeos[k], leafColors[k], bucket.length, parent);
    bucket.forEach((s, i) => {
      const h = k === 1 ? 1.15 : 1.05;
      dummy.position.set(s.x, CURB + s.s * h, s.z);
      dummy.scale.setScalar(s.s * (0.9 + rand() * 0.35));
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
}

function buildStreetProps(parent: Group): void {
  const bags: GeoBag = new Map();
  // Lamp posts on every corner of every block.
  for (const it of INTERSECTIONS) {
    for (const [dx, dz] of [
      [-1.9, -1.9],
      [1.9, -1.9],
      [-1.9, 1.9],
      [1.9, 1.9],
    ] as const) {
      const x = it.cx + dx;
      const z = it.cy + dz;
      box(bags, PALETTE.darkMetal, 0.1, 2.6, 0.1, x, CURB + 1.3, z);
      box(bags, PALETTE.darkMetal, 0.5, 0.08, 0.12, x + Math.sign(dx) * -0.22, CURB + 2.6, z);
      box(bags, PALETTE.windowLit, 0.34, 0.1, 0.2, x + Math.sign(dx) * -0.44, CURB + 2.54, z);
    }
  }
  // Benches and bins along Main Street and River Road.
  for (const r of [HROADS[0], HROADS[2]]) {
    for (let x = 2.5; x < GW; x += 5.5) {
      if (vColSet.has(Math.floor(x))) continue;
      const z = r.rows[1] + 1.5;
      box(bags, '#a5764a', 1.3, 0.09, 0.42, x, CURB + 0.42, z);
      box(bags, '#a5764a', 1.3, 0.42, 0.09, x, CURB + 0.62, z - 0.18);
      box(bags, PALETTE.darkMetal, 0.09, 0.42, 0.42, x - 0.55, CURB + 0.21, z);
      box(bags, PALETTE.darkMetal, 0.09, 0.42, 0.42, x + 0.55, CURB + 0.21, z);
      box(bags, '#4f7f6a', 0.34, 0.5, 0.34, x + 1.5, CURB + 0.25, z);
    }
  }
  flush(bags, parent);
}

function buildPark(parent: Group): void {
  const bags: GeoBag = new Map();
  box(bags, PALETTE.park, PARK.w - 0.2, 0.04, PARK.h - 0.2, PARK.w / 2, CURB + 0.03, PARK.h / 2);
  // Pond + fountain.
  box(bags, PALETTE.water, 2.1, 0.08, 1.5, 2.05, CURB + 0.02, 2.2);
  box(bags, PALETTE.curb, 2.3, 0.1, 1.7, 2.05, CURB + 0.01, 2.2);
  box(bags, '#e8e4dc', 0.4, 0.6, 0.4, 3.7, CURB + 0.3, 1.0);
  box(bags, '#dfe9ef', 0.9, 0.12, 0.9, 3.7, CURB + 0.62, 1.0);
  // Paths.
  box(bags, '#cfc6ae', PARK.w - 0.6, 0.02, 0.55, PARK.w / 2, CURB + 0.05, 4.0);
  box(bags, '#cfc6ae', 0.55, 0.02, PARK.h - 1.4, 4.1, CURB + 0.05, PARK.h / 2);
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

    const geo = new CylinderGeometry(0, 0.55, 1.1, 4);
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
      const d = dx * dx + dz * dz;
      if (d > 49) continue;
      if (d < dA) {
        dB = dA;
        bestB = bestA;
        dA = d;
        bestA = v;
      } else if (d < dB) {
        dB = d;
        bestB = v;
      }
    }
    if (bestA) bestA.label.visible = true;
    if (bestB) bestB.label.visible = true;
    if (hintTarget) {
      this.hintMarker.visible = true;
      this.hintMarker.position.set(
        hintTarget.x + hintTarget.w / 2,
        CURB + hintTarget.height + 1.9 + Math.sin(time * 3) * 0.18,
        hintTarget.y + hintTarget.h / 2,
      );
      this.hintMarker.rotation.y = time * 1.4;
    } else {
      this.hintMarker.visible = false;
    }
  }
}
