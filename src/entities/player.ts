/**
 * The player: movement, collision and the pedestrian rules.
 *
 * Walking is restricted to pavements, crossings and the park — the same rule
 * as the 2D prototype. It is a language constraint as much as a safety one:
 * if the student can cut across a block, "go straight for two blocks and turn
 * left" stops being the only way to get anywhere.
 */

import { Group, Vector3 } from 'three';
import { Character } from './character';
import { CROSSING_REACH, GH, GW, INTERSECTIONS, inZone, isRoad, isSidewalk } from '../world/layout';
import { BUILDINGS } from '../world/buildings';
import { CURB } from '../world/city';

const EDGE = 0.14;
const PAD = 0.12;

/** Can a pedestrian stand at this tile-space position? */
export function walkable(x: number, z: number): boolean {
  if (x < EDGE || z < EDGE || x > GW - EDGE || z > GH - EDGE) return false;
  for (const b of BUILDINGS) {
    if (x > b.x - PAD && x < b.x + b.w + PAD && z > b.y - PAD && z < b.y + b.h + PAD) return false;
  }
  // Parks and squares are open ground: the student may roam them freely.
  if (inZone(x, z)) return true;
  const tx = Math.floor(x);
  const tz = Math.floor(z);
  if (isSidewalk(tx, tz)) return true;
  if (isRoad(tx, tz)) {
    for (const it of INTERSECTIONS) {
      if (Math.abs(x - it.cx) < CROSSING_REACH && Math.abs(z - it.cy) < CROSSING_REACH) return true;
    }
  }
  return false;
}

export const WALK_SPEED = 4.0;
export const RUN_MULTIPLIER = 1.7;

export class Player {
  readonly group = new Group();
  readonly character: Character;
  readonly position = new Vector3(14, CURB, 7.5);
  /** 0..1, used to drive the walk cycle and the footstep sounds. */
  speed01 = 0;

  constructor() {
    // The explorer: cyan jacket, violet hair and the backpack every citizen
    // recognises. Scaled up a touch so the player never gets lost in a crowd.
    this.character = new Character(
      { shirt: '#19d3ff', pants: '#3a2a5e', skin: '#ffd9b0', hair: '#7a3df0', outfit: 'backpack' },
      1.08,
    );
    this.group.add(this.character.group);
    this.group.position.copy(this.position);
  }

  reset(x = 14, z = 7.5): void {
    this.position.set(x, CURB, z);
    this.group.position.copy(this.position);
  }

  update(dt: number, ix: number, iz: number, running: boolean): void {
    const len = Math.hypot(ix, iz);
    if (len > 0.01) {
      const nx = ix / len;
      const nz = iz / len;
      const speed = WALK_SPEED * (running ? RUN_MULTIPLIER : 1) * Math.min(1, len);
      const step = speed * dt;
      // Axis-separated movement: the player slides along walls instead of
      // sticking to them, which matters a lot with a D-pad on a phone.
      if (walkable(this.position.x + nx * step, this.position.z)) this.position.x += nx * step;
      if (walkable(this.position.x, this.position.z + nz * step)) this.position.z += nz * step;
      this.speed01 = Math.min(1, speed / (WALK_SPEED * RUN_MULTIPLIER));
      this.character.faceTowards(Math.atan2(nx, nz), dt);
    } else {
      this.speed01 *= Math.pow(0.001, dt);
      if (this.speed01 < 0.02) this.speed01 = 0;
    }

    // Step down onto the asphalt when crossing the street.
    const onRoad = isRoad(Math.floor(this.position.x), Math.floor(this.position.z));
    const targetY = onRoad ? 0.02 : CURB;
    this.position.y += (targetY - this.position.y) * Math.min(1, dt * 12);

    this.group.position.copy(this.position);
    this.character.update(dt, this.speed01);
  }
}
