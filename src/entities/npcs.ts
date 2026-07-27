/**
 * Citizens in the 3D world.
 *
 * Each one is a low-poly character plus two billboards: a name plate (who am
 * I, what do I do — free vocabulary) and a quest marker (❓ still to help,
 * ✅ done). NPCs turn to face the player when they are close enough to talk,
 * which is the only "come and speak to me" cue the game needs.
 */

import { CanvasTexture, Group, SRGBColorSpace, Sprite, SpriteMaterial } from 'three';
import { Character } from './character';
import { buildNpcs, type Npc } from '../game/quests';
import { CURB } from '../world/city';

export interface NpcView {
  npc: Npc;
  character: Character;
  marker: Sprite;
  plate: Sprite;
  group: Group;
}

function makeSprite(draw: (ctx: CanvasRenderingContext2D) => void, w: number, h: number): Sprite {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  return new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function namePlate(npc: Npc): Sprite {
  const sprite = makeSprite(
    (ctx) => {
      ctx.fillStyle = 'rgba(26,16,63,.9)';
      roundRect(ctx, 6, 6, 500, 116, 30);
      ctx.fill();
      ctx.strokeStyle = '#19d3ff';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.textBaseline = 'middle';
      ctx.font = '54px serif';
      ctx.textAlign = 'left';
      ctx.fillText(npc.face, 26, 62);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 42px Nunito, Arial, sans-serif';
      ctx.fillText(npc.name, 96, 46, 400);
      ctx.fillStyle = '#9fd8ff';
      ctx.font = '800 30px Nunito, Arial, sans-serif';
      ctx.fillText(npc.role, 96, 88, 400);
    },
    512,
    128,
  );
  sprite.scale.set(3.1, 0.78, 1);
  sprite.renderOrder = 6;
  return sprite;
}

function questMarker(done: boolean): Sprite {
  const sprite = makeSprite(
    (ctx) => {
      ctx.fillStyle = done ? '#31c04f' : '#ffffff';
      ctx.beginPath();
      ctx.arc(64, 64, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#1a103f';
      ctx.stroke();
      ctx.fillStyle = done ? '#ffffff' : '#1a103f';
      ctx.font = '900 76px Nunito, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(done ? '✓' : '?', 64, 70);
    },
    128,
    128,
  );
  sprite.scale.set(0.62, 0.62, 1);
  sprite.renderOrder = 7;
  return sprite;
}

export class NpcManager {
  readonly group = new Group();
  readonly views: NpcView[] = [];
  readonly npcs: Npc[];
  /** Talk radius in tiles. */
  static readonly TALK_RANGE = 1.6;

  constructor() {
    this.npcs = buildNpcs();
    for (const npc of this.npcs) {
      const g = new Group();
      const character = new Character(npc, 1);
      const plate = namePlate(npc);
      plate.position.y = 2.35;
      plate.visible = false;
      const marker = questMarker(false);
      marker.position.y = 1.75;
      g.add(character.group, plate, marker);
      g.position.set(npc.x, CURB, npc.y);
      this.group.add(g);
      this.views.push({ npc, character, marker, plate, group: g });
    }
  }

  /** Restore "already helped" flags coming from a save file. */
  applyProgress(helped: Set<number>): void {
    for (const v of this.views) {
      if (helped.has(v.npc.id)) {
        v.npc.done = true;
        this.refreshMarker(v);
      }
    }
  }

  refreshMarker(view: NpcView): void {
    const next = questMarker(view.npc.done);
    next.position.copy(view.marker.position);
    view.group.remove(view.marker);
    view.marker.material.map?.dispose();
    view.marker.material.dispose();
    (view as { marker: Sprite }).marker = next;
    view.group.add(next);
  }

  /** Closest citizen within talking range, or null. */
  nearest(x: number, z: number): Npc | null {
    let best: Npc | null = null;
    let bd = NpcManager.TALK_RANGE;
    for (const v of this.views) {
      const d = Math.hypot(v.npc.x - x, v.npc.y - z);
      if (d < bd) {
        bd = d;
        best = v.npc;
      }
    }
    return best;
  }

  update(dt: number, time: number, playerX: number, playerZ: number): void {
    for (const v of this.views) {
      const dx = playerX - v.npc.x;
      const dz = playerZ - v.npc.y;
      const dist = Math.hypot(dx, dz);
      const near = dist < 6;
      v.plate.visible = near;
      v.marker.position.y = 1.75 + Math.sin(time * 2.2 + v.npc.id) * 0.09;
      if (dist < 4.5) v.character.faceTowards(Math.atan2(dx, dz), dt);
      v.character.update(dt, 0);
    }
  }
}
