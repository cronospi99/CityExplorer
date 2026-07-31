/**
 * Traffic — cars, buses and the lights they obey.
 *
 * The simulation is the one from the 2D prototype, kept because it is
 * *teachable*: cars drive on the right, stop on red, queue behind each other
 * and brake for pedestrians, so "cross at the crosswalk when the light is red
 * for the cars" is a rule the student can actually observe.
 *
 * A note on the roofs. The first version stacked a cabin and a window band
 * whose top faces landed on exactly the same plane, so the two fought for the
 * depth buffer and every roof in the city flickered as the camera moved. Every
 * part of a vehicle now occupies its own depth slice — the glass sits *inside*
 * the cabin, the roof panel *straddles* its top edge — and the only thing that
 * blinks is the thing that is supposed to: the beacons and the indicators,
 * driven by the clock instead of by z-fighting.
 */

import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GH, GW, HROADS, INTERSECTIONS, ROAD_OVERRUN, ROAD_W, VROADS, laneOffsets } from './layout';
import { PALETTE, mat } from '../render/palette';
import { mulberry32 } from '../core/rng';
import { CURB } from './city';

export type LightColor = 'g' | 'y' | 'r';

const CYCLE = 9;

export function lightPhase(time: number, vi: number, hi: number): number {
  return (time + (vi * 2 + hi) * 1.45) % CYCLE;
}

export function lightState(time: number, vi: number, hi: number, axis: 'h' | 'v'): LightColor {
  const p = lightPhase(time, vi, hi);
  if (axis === 'h') return p < 3.8 ? 'g' : p < 4.5 ? 'y' : 'r';
  return p < 4.5 ? 'r' : p < 8.3 ? 'g' : 'y';
}

type VehicleKind = 'car' | 'bus' | 'police' | 'taxi';

interface Vehicle {
  kind: VehicleKind;
  axis: 'h' | 'v';
  /** Centre of the lane, in tiles (not a tile index — roads are ROAD_W wide). */
  lane: number;
  dir: 1 | -1;
  /** Position along the axis, in tiles. */
  pos: number;
  speed: number;
  len: number;
  color: string;
  hi: number;
  vi: number;
  mesh: Group;
  /** Roof beacons (police) — alternate, never both on. */
  beacons: Mesh[];
  /** Amber indicators, blinking only while the vehicle is stopped. */
  indicators: Mesh[];
  /** Brake lights, on whenever the vehicle is held. */
  brakes: Mesh[];
  stopped: boolean;
}

const CAR_COLORS = ['#e8635f', '#f0b95c', '#6fa8e0', '#9b7fe0', '#5fbf8a', '#e08a5f', '#8f97a8'];

/** Lamp materials shared by every vehicle: swapped, never re-created. */
const LAMP = {
  amberOn: new MeshBasicMaterial({ color: '#ffb020', toneMapped: false }),
  amberOff: new MeshBasicMaterial({ color: '#6b5320' }),
  redOn: new MeshBasicMaterial({ color: '#ff3b2f', toneMapped: false }),
  redOff: new MeshBasicMaterial({ color: '#6e211c' }),
  blueOn: new MeshBasicMaterial({ color: '#3f7bff', toneMapped: false }),
  blueOff: new MeshBasicMaterial({ color: '#1e2f6b' }),
};

interface VehicleBuild {
  group: Group;
  beacons: Mesh[];
  indicators: Mesh[];
  brakes: Mesh[];
}

function buildVehicleMesh(kind: VehicleKind, color: string, len: number): VehicleBuild {
  const g = new Group();
  const bus = kind === 'bus';
  const width = bus ? 1.05 : 0.9;
  const beacons: Mesh[] = [];
  const indicators: Mesh[] = [];
  const brakes: Mesh[] = [];

  /* ---- body ---- */
  const bodyGeos: BufferGeometry[] = [];
  const body = new RoundedBoxGeometry(len, bus ? 0.92 : 0.54, width, 1, 0.12);
  body.translate(0, bus ? 0.63 : 0.41, 0);
  bodyGeos.push(body);
  if (!bus) {
    // Cabin: 0.60 → 1.00 in y. Nothing else is allowed to end at 1.00.
    const cabin = new RoundedBoxGeometry(len * 0.52, 0.4, width * 0.88, 1, 0.1);
    cabin.translate(-len * 0.04, 0.8, 0);
    bodyGeos.push(cabin);
  }
  const bodyMesh = new Mesh(mergeGeometries(bodyGeos, false)!, mat(color));
  bodyMesh.castShadow = true;
  g.add(bodyMesh);

  /* ---- roof panel ---- */
  // Straddles the top edge of the cabin (0.98 → 1.04 against a cabin ending at
  // 1.00), so the two volumes intersect instead of touching. A painted roof
  // also breaks up the big flat colour when the camera looks down.
  const roofY = bus ? 1.09 : 1.01;
  const roof = new Mesh(
    new RoundedBoxGeometry(bus ? len * 0.94 : len * 0.44, 0.06, (bus ? width : width * 0.8) * 0.94, 1, 0.03),
    mat(bus ? '#e8e2d2' : '#f2eee4', { roughness: 0.55 }),
  );
  roof.position.set(bus ? 0 : -len * 0.04, roofY, 0);
  roof.castShadow = true;
  g.add(roof);

  /* ---- glazing, inset well inside the cabin ---- */
  const glass: BufferGeometry[] = [];
  if (bus) {
    for (let i = 0; i < 6; i++) {
      const w = new BoxGeometry(len * 0.12, 0.34, width + 0.04);
      w.translate(-len / 2 + len * 0.13 * (i + 1.05), 0.8, 0);
      glass.push(w);
    }
  } else {
    // 0.71 → 0.93 in y, 0.24 → 0.68 along x: fully enclosed by the cabin.
    const side = new BoxGeometry(len * 0.44, 0.22, width * 0.94);
    side.translate(-len * 0.04, 0.82, 0);
    glass.push(side);
    const front = new BoxGeometry(len * 0.06, 0.2, width * 0.72);
    front.translate(len * 0.22, 0.76, 0);
    glass.push(front);
  }
  const glassMesh = new Mesh(mergeGeometries(glass, false)!, mat(PALETTE.window, { roughness: 0.1 }));
  g.add(glassMesh);

  /* ---- wheels ---- */
  const wheelGeos: BufferGeometry[] = [];
  for (const sx of [-len * 0.31, len * 0.31]) {
    for (const sz of [-width / 2, width / 2]) {
      const c = new CylinderGeometry(0.19, 0.19, 0.15, 10);
      c.rotateX(Math.PI / 2);
      c.translate(sx, 0.19, sz);
      wheelGeos.push(c);
    }
  }
  g.add(new Mesh(mergeGeometries(wheelGeos, false)!, mat('#2b2b33')));

  /* ---- lamps ---- */
  const lampGeo = new BoxGeometry(0.09, 0.13, 0.2);
  const headY = bus ? 0.55 : 0.42;
  for (const sz of [-1, 1]) {
    const head = new Mesh(lampGeo, mat('#fff4d8', { glow: 'head', roughness: 0.2 }));
    head.position.set(len / 2 - 0.02, headY, sz * width * 0.32);
    g.add(head);

    const tail = new Mesh(lampGeo, LAMP.redOff);
    tail.position.set(-len / 2 + 0.02, headY, sz * width * 0.32);
    g.add(tail);
    brakes.push(tail);

    // Indicators sit at the outer corners, front and back.
    for (const sx of [-1, 1]) {
      const ind = new Mesh(new BoxGeometry(0.07, 0.1, 0.12), LAMP.amberOff);
      ind.position.set(sx * (len / 2 - 0.04), headY, sz * width * 0.47);
      g.add(ind);
      indicators.push(ind);
    }
  }

  /* ---- roof furniture ---- */
  if (kind === 'police') {
    const bar = new Mesh(new BoxGeometry(0.62, 0.06, 0.28), mat('#2b2b33'));
    bar.position.set(-len * 0.04, roofY + 0.07, 0);
    g.add(bar);
    for (const [sx, off] of [
      [-1, 0],
      [1, 1],
    ] as const) {
      const lamp = new Mesh(new BoxGeometry(0.26, 0.12, 0.24), off ? LAMP.blueOff : LAMP.redOff);
      lamp.position.set(-len * 0.04 + sx * 0.17, roofY + 0.15, 0);
      lamp.userData.hue = off ? 'blue' : 'red';
      g.add(lamp);
      beacons.push(lamp);
    }
  } else if (kind === 'taxi') {
    const sign = new Mesh(
      new BoxGeometry(0.42, 0.16, 0.18),
      mat('#ffe8ad', { glow: 'sign', roughness: 0.4 }),
    );
    sign.position.set(-len * 0.04, roofY + 0.11, 0);
    g.add(sign);
  } else if (bus) {
    for (const sx of [-0.6, 0.6]) {
      const hatch = new Mesh(new BoxGeometry(0.34, 0.07, 0.5), mat('#cfd4dc'));
      hatch.position.set(sx, roofY + 0.05, 0);
      g.add(hatch);
    }
  }

  return { group: g, beacons, indicators, brakes };
}

export class Traffic {
  readonly group = new Group();
  private vehicles: Vehicle[] = [];
  private lamps: { mesh: Mesh; vi: number; hi: number; axis: 'h' | 'v' }[] = [];
  private lampMats: Record<LightColor, MeshBasicMaterial>;

  constructor() {
    const rand = mulberry32(2026);

    const spawn = (
      axis: 'h' | 'v',
      lane: number,
      dir: 1 | -1,
      kind: VehicleKind,
      hi: number,
      vi: number,
      span: number,
    ): void => {
      const len = kind === 'bus' ? 2.8 : 1.6;
      const color =
        kind === 'bus'
          ? '#f0b93f'
          : kind === 'police'
            ? '#2f4f8f'
            : kind === 'taxi'
              ? '#f0cf40'
              : CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)];
      const build = buildVehicleMesh(kind, color, len);
      this.group.add(build.group);
      this.vehicles.push({
        kind,
        axis,
        lane,
        dir,
        pos: rand() * span,
        speed: (kind === 'bus' ? 1.7 : 2.0) + rand() * 1.3,
        len,
        color,
        hi,
        vi,
        mesh: build.group,
        beacons: build.beacons,
        indicators: build.indicators,
        brakes: build.brakes,
        stopped: false,
      });
    };

    HROADS.forEach((r, hi) => {
      for (let k = 0; k < 5; k++) {
        const east = k % 2 === 0;
        const kind: VehicleKind = k === 3 ? 'bus' : k === 4 && hi % 2 === 0 ? 'taxi' : 'car';
        spawn('h', r.rows[0] + (east ? laneOffsets[1] : laneOffsets[0]), east ? 1 : -1, kind, hi, -1, GW);
      }
    });

    VROADS.forEach((r, vi) => {
      for (let k = 0; k < 4; k++) {
        const south = k % 2 === 0;
        const kind: VehicleKind =
          vi === 1 && k === 2 ? 'bus' : vi === 2 && k === 3 ? 'police' : 'car';
        spawn('v', r.cols[0] + (south ? laneOffsets[0] : laneOffsets[1]), south ? 1 : -1, kind, -1, vi, GH);
      }
    });

    /* ---- traffic lights ---- */
    this.lampMats = {
      r: new MeshBasicMaterial({ color: '#ff4d4d', toneMapped: false }),
      y: new MeshBasicMaterial({ color: '#ffc633', toneMapped: false }),
      g: new MeshBasicMaterial({ color: '#3fdc73', toneMapped: false }),
    };
    const poles: BufferGeometry[] = [];
    const heads: BufferGeometry[] = [];
    const lampGeo = new CylinderGeometry(0.13, 0.13, 0.1, 8);
    lampGeo.rotateZ(Math.PI / 2);

    for (const it of INTERSECTIONS) {
      const specs: { x: number; z: number; axis: 'h' | 'v'; rot: number }[] = [
        { x: it.cx + ROAD_W / 2 + 0.4, z: it.cy - ROAD_W / 2 - 0.4, axis: 'h', rot: 0 },
        { x: it.cx - ROAD_W / 2 - 0.4, z: it.cy + ROAD_W / 2 + 0.4, axis: 'v', rot: Math.PI / 2 },
      ];
      for (const s of specs) {
        const pole = new CylinderGeometry(0.07, 0.07, 2.9, 6);
        pole.translate(s.x, CURB + 1.45, s.z);
        poles.push(pole);
        const head = new BoxGeometry(0.3, 0.78, 0.3);
        head.translate(s.x, CURB + 3.05, s.z);
        heads.push(head);
        const lamp = new Mesh(lampGeo, this.lampMats.g);
        lamp.position.set(s.x + 0.16, CURB + 3.05, s.z);
        lamp.rotation.y = s.rot;
        if (s.rot) lamp.position.set(s.x, CURB + 3.05, s.z + 0.16);
        this.group.add(lamp);
        this.lamps.push({ mesh: lamp, vi: it.vi, hi: it.hi, axis: s.axis });
      }
    }
    const poleMesh = new Mesh(mergeGeometries(poles, false)!, mat(PALETTE.darkMetal));
    poleMesh.castShadow = true;
    this.group.add(poleMesh);
    const headMesh = new Mesh(mergeGeometries(heads, false)!, new MeshLambertMaterial({ color: '#2b2f38' }));
    headMesh.castShadow = true;
    this.group.add(headMesh);
  }

  /** Distance to the next red/amber stop line ahead, in tiles. */
  private stopLineDist(v: Vehicle, time: number): number {
    let best = Infinity;
    if (v.axis === 'h') {
      for (let vi = 0; vi < VROADS.length; vi++) {
        const c = VROADS[vi].cols;
        const line = v.dir > 0 ? c[0] - 0.55 : c[0] + ROAD_W + 0.55;
        const d = (line - v.pos) * v.dir;
        if (d > -0.15 && d < best && lightState(time, vi, v.hi, 'h') !== 'g') best = d;
      }
    } else {
      for (let hi = 0; hi < HROADS.length; hi++) {
        const rows = HROADS[hi].rows;
        const line = v.dir > 0 ? rows[0] - 0.55 : rows[0] + ROAD_W + 0.55;
        const d = (line - v.pos) * v.dir;
        if (d > -0.15 && d < best && lightState(time, v.vi, hi, 'v') !== 'g') best = d;
      }
    }
    return best;
  }

  update(dt: number, time: number, playerX: number, playerZ: number): void {
    // One phase for the whole city, so a row of waiting cars blinks together —
    // which is exactly what a real queue at a red light looks like.
    const blinkOn = time % 0.9 < 0.45;
    const beaconOn = time % 0.6 < 0.3;

    for (const v of this.vehicles) {
      let stop = this.stopLineDist(v, time) < 0.75;

      if (!stop) {
        for (const o of this.vehicles) {
          if (o === v || o.axis !== v.axis || o.lane !== v.lane || o.dir !== v.dir) continue;
          const gap = (o.pos - v.pos) * v.dir;
          if (gap > 0 && gap < (v.len + o.len) / 2 + 0.4) {
            stop = true;
            break;
          }
        }
      }
      if (!stop) {
        // Brake for a pedestrian standing in the lane.
        const perp = v.axis === 'h' ? playerZ : playerX;
        const along = v.axis === 'h' ? playerX : playerZ;
        const ahead = (along - v.pos) * v.dir;
        if (Math.abs(perp - v.lane) < 0.7 && ahead > 0 && ahead < 1.8) stop = true;
      }
      if (!stop) {
        v.pos += v.speed * v.dir * dt;
        // Wrap out where the carriageway does, so traffic arrives from the
        // haze rather than popping into existence on the grass.
        const span = (v.axis === 'h' ? GW : GH) + ROAD_OVERRUN;
        if (v.pos > span) v.pos = -ROAD_OVERRUN;
        if (v.pos < -ROAD_OVERRUN) v.pos = span;
      }

      if (v.stopped !== stop) {
        v.stopped = stop;
        for (const b of v.brakes) b.material = stop ? LAMP.redOn : LAMP.redOff;
      }
      // Hazards while held, dark while rolling: one material swap per change,
      // not per frame.
      const wantAmber = stop && blinkOn;
      for (const ind of v.indicators) {
        const next = wantAmber ? LAMP.amberOn : LAMP.amberOff;
        if (ind.material !== next) ind.material = next;
      }
      for (const lamp of v.beacons) {
        const blue = lamp.userData.hue === 'blue';
        const on = blue ? !beaconOn : beaconOn;
        const next = blue ? (on ? LAMP.blueOn : LAMP.blueOff) : on ? LAMP.redOn : LAMP.redOff;
        if (lamp.material !== next) lamp.material = next;
      }

      if (v.axis === 'h') {
        v.mesh.position.set(v.pos, 0, v.lane);
        v.mesh.rotation.y = v.dir > 0 ? 0 : Math.PI;
      } else {
        v.mesh.position.set(v.lane, 0, v.pos);
        v.mesh.rotation.y = v.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      }
    }

    for (const l of this.lamps) {
      l.mesh.material = this.lampMats[lightState(time, l.vi, l.hi, l.axis)];
    }
  }
}
