/**
 * Traffic — cars, buses and the lights they obey.
 *
 * The simulation is the one from the 2D prototype, kept because it is
 * *teachable*: cars drive on the right, stop on red, queue behind each other
 * and brake for pedestrians, so "cross at the crosswalk when the light is red
 * for the cars" is a rule the student can actually observe.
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
import { GH, GW, HROADS, INTERSECTIONS, ROAD_W, VROADS, laneOffsets } from './layout';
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

interface Vehicle {
  kind: 'car' | 'bus';
  axis: 'h' | 'v';
  /** Centre of the lane, in tiles (not a tile index — roads are 3 wide). */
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
}

const CAR_COLORS = ['#e8635f', '#f0b95c', '#6fa8e0', '#9b7fe0', '#5fbf8a', '#e08a5f', '#8f97a8'];

function buildVehicleMesh(kind: 'car' | 'bus', color: string, len: number): Group {
  const g = new Group();
  const width = kind === 'bus' ? 1.0 : 0.86;
  const bodyGeos: BufferGeometry[] = [];
  const body = new RoundedBoxGeometry(len, kind === 'bus' ? 0.9 : 0.52, width, 1, 0.12);
  body.translate(0, kind === 'bus' ? 0.62 : 0.4, 0);
  bodyGeos.push(body);
  if (kind === 'car') {
    const cabin = new RoundedBoxGeometry(len * 0.5, 0.36, width * 0.86, 1, 0.1);
    cabin.translate(-len * 0.05, 0.78, 0);
    bodyGeos.push(cabin);
  }
  const bodyMesh = new Mesh(mergeGeometries(bodyGeos, false)!, mat(color));
  bodyMesh.castShadow = true;
  g.add(bodyMesh);

  const glass: BufferGeometry[] = [];
  if (kind === 'bus') {
    for (let i = 0; i < 5; i++) {
      const w = new BoxGeometry(len * 0.13, 0.34, width + 0.03);
      w.translate(-len / 2 + len * 0.13 * (i + 1.1), 0.82, 0);
      glass.push(w);
    }
  } else {
    const w = new BoxGeometry(len * 0.42, 0.24, width * 0.9);
    w.translate(-len * 0.05, 0.84, 0);
    glass.push(w);
  }
  g.add(new Mesh(mergeGeometries(glass, false)!, mat(PALETTE.window)));

  const wheelGeos: BufferGeometry[] = [];
  const wheel = () => {
    const c = new CylinderGeometry(0.18, 0.18, 0.14, 8);
    c.rotateX(Math.PI / 2);
    return c;
  };
  for (const sx of [-len * 0.3, len * 0.3]) {
    for (const sz of [-width / 2, width / 2]) {
      const c = wheel();
      c.translate(sx, 0.18, sz);
      wheelGeos.push(c);
    }
  }
  g.add(new Mesh(mergeGeometries(wheelGeos, false)!, mat('#2b2b33')));
  return g;
}

export class Traffic {
  readonly group = new Group();
  private vehicles: Vehicle[] = [];
  private lamps: { mesh: Mesh; vi: number; hi: number; axis: 'h' | 'v' }[] = [];
  private lampMats: Record<LightColor, MeshBasicMaterial>;

  constructor() {
    const rand = mulberry32(2026);

    HROADS.forEach((r, hi) => {
      for (let k = 0; k < 4; k++) {
        const east = k % 2 === 0;
        const kind = k === 3 ? 'bus' : 'car';
        const len = kind === 'bus' ? 2.6 : 1.5;
        const color = kind === 'bus' ? '#f0b93f' : CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)];
        const mesh = buildVehicleMesh(kind, color, len);
        this.group.add(mesh);
        this.vehicles.push({
          kind,
          axis: 'h',
          lane: r.rows[0] + (east ? laneOffsets[1] : laneOffsets[0]),
          dir: east ? 1 : -1,
          pos: rand() * GW,
          speed: 1.9 + rand() * 1.3,
          len,
          color,
          hi,
          vi: -1,
          mesh,
        });
      }
    });

    VROADS.forEach((r, vi) => {
      for (let k = 0; k < 3; k++) {
        const south = k % 2 === 0;
        const kind = vi === 1 && k === 2 ? 'bus' : 'car';
        const len = kind === 'bus' ? 2.6 : 1.5;
        const color = kind === 'bus' ? '#f0b93f' : CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)];
        const mesh = buildVehicleMesh(kind, color, len);
        this.group.add(mesh);
        this.vehicles.push({
          kind,
          axis: 'v',
          lane: r.cols[0] + (south ? laneOffsets[0] : laneOffsets[1]),
          dir: south ? 1 : -1,
          pos: rand() * GH,
          speed: 1.7 + rand() * 1.2,
          len,
          color,
          hi: -1,
          vi,
          mesh,
        });
      }
    });

    /* ---- traffic lights ---- */
    this.lampMats = {
      r: new MeshBasicMaterial({ color: '#ff4d4d' }),
      y: new MeshBasicMaterial({ color: '#ffc633' }),
      g: new MeshBasicMaterial({ color: '#3fdc73' }),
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
        const laneC = v.lane;
        const perp = v.axis === 'h' ? playerZ : playerX;
        const along = v.axis === 'h' ? playerX : playerZ;
        const ahead = (along - v.pos) * v.dir;
        if (Math.abs(perp - laneC) < 0.7 && ahead > 0 && ahead < 1.8) stop = true;
      }
      if (!stop) {
        v.pos += v.speed * v.dir * dt;
        const span = (v.axis === 'h' ? GW : GH) + 4;
        if (v.pos > span) v.pos = -4;
        if (v.pos < -4) v.pos = span;
      }

      const laneC = v.lane;
      if (v.axis === 'h') {
        v.mesh.position.set(v.pos, 0, laneC);
        v.mesh.rotation.y = v.dir > 0 ? 0 : Math.PI;
      } else {
        v.mesh.position.set(laneC, 0, v.pos);
        v.mesh.rotation.y = v.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      }
    }
    void dt;

    for (const l of this.lamps) {
      l.mesh.material = this.lampMats[lightState(time, l.vi, l.hi, l.axis)];
    }
  }
}
