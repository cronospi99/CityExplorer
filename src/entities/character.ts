/**
 * Low-poly character rig — shared by the player and by all citizens.
 *
 * Six boxes, one procedural walk cycle, no skeleton and no animation files:
 * enough personality to read at the game's camera distance, cheap enough to
 * put sixteen of them on screen on a school laptop.
 */

import { Group, Mesh, MeshLambertMaterial } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mat } from '../render/palette';

export interface CharacterColors {
  shirt: string;
  pants: string;
  skin: string;
  hair: string;
}

const geo = {
  torso: new RoundedBoxGeometry(0.5, 0.5, 0.32, 1, 0.09),
  head: new RoundedBoxGeometry(0.38, 0.36, 0.34, 1, 0.11),
  hair: new RoundedBoxGeometry(0.42, 0.16, 0.38, 1, 0.07),
  limb: new RoundedBoxGeometry(0.15, 0.42, 0.16, 1, 0.06),
  arm: new RoundedBoxGeometry(0.13, 0.4, 0.14, 1, 0.05),
};

export class Character {
  readonly group = new Group();
  private legL: Mesh;
  private legR: Mesh;
  private armL: Mesh;
  private armR: Mesh;
  private upper = new Group();
  private phase = 0;

  constructor(colors: CharacterColors, scale = 1) {
    const shirt = mat(colors.shirt);
    const pants = mat(colors.pants);
    const skin = mat(colors.skin);
    const hair = mat(colors.hair);

    this.legL = new Mesh(geo.limb, pants);
    this.legR = new Mesh(geo.limb, pants);
    this.legL.position.set(-0.12, 0.21, 0);
    this.legR.position.set(0.12, 0.21, 0);

    const torso = new Mesh(geo.torso, shirt);
    torso.position.y = 0.67;

    this.armL = new Mesh(geo.arm, shirt);
    this.armR = new Mesh(geo.arm, shirt);
    this.armL.position.set(-0.32, 0.72, 0);
    this.armR.position.set(0.32, 0.72, 0);

    const head = new Mesh(geo.head, skin);
    head.position.y = 1.09;
    const cap = new Mesh(geo.hair, hair);
    cap.position.y = 1.24;

    this.upper.add(torso, this.armL, this.armR, head, cap);
    this.group.add(this.legL, this.legR, this.upper);

    this.group.traverse((o) => {
      if (o instanceof Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        (o.material as MeshLambertMaterial).needsUpdate = true;
      }
    });
    this.group.scale.setScalar(scale);
  }

  /** `speed01` is 0 when idle and 1 at full walking speed. */
  update(dt: number, speed01: number): void {
    this.phase += dt * (4 + speed01 * 7);
    const swing = Math.sin(this.phase) * (0.15 + speed01 * 0.75);
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    this.armL.rotation.x = -swing * 0.85;
    this.armR.rotation.x = swing * 0.85;
    // Idle characters breathe; walking characters bounce.
    this.upper.position.y = Math.abs(Math.sin(this.phase)) * (0.015 + speed01 * 0.055);
    this.group.position.y = Math.abs(Math.sin(this.phase)) * speed01 * 0.045;
  }

  /** Turn smoothly towards a heading in radians. */
  faceTowards(angle: number, dt: number): void {
    let diff = angle - this.group.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.group.rotation.y += diff * Math.min(1, dt * 12);
  }
}
