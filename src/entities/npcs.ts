/**
 * Citizens in the 3D world.
 *
 * Each one is a low-poly character plus three billboards: a name plate (who am
 * I, what do I do — free vocabulary), a quest marker (❓ still to help,
 * ✅ done) and a speech bubble carrying their line of small talk. NPCs turn to
 * face the player when they are close enough to talk, which is the only "come
 * and speak to me" cue the game needs.
 *
 * Some citizens pace a short stretch of pavement. Only the ones whose quest
 * does not depend on where they stand ever move: a tourist who tells you to
 * "turn left at the second corner" has to still be at the corner they meant.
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
  bubble: Sprite;
  group: Group;
  /** Where this citizen stands when not pacing. */
  home: { x: number; y: number };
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

/**
 * The small-talk bubble. It is deliberately a *different* shape and colour
 * from the name plate — white with a tail — so a student reads it as speech
 * rather than as another label.
 */
function speechBubble(text: string): Sprite {
  const sprite = makeSprite(
    (ctx) => {
      ctx.fillStyle = 'rgba(255,255,255,.96)';
      roundRect(ctx, 8, 8, 496, 96, 26);
      ctx.fill();
      ctx.strokeStyle = '#1a103f';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(230, 100);
      ctx.lineTo(280, 100);
      ctx.lineTo(246, 126);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,.96)';
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#241154';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let size = 34;
      ctx.font = `800 ${size}px Nunito, Arial, sans-serif`;
      while (ctx.measureText(text).width > 452 && size > 16) {
        size -= 2;
        ctx.font = `800 ${size}px Nunito, Arial, sans-serif`;
      }
      ctx.fillText(text, 256, 56);
    },
    512,
    136,
  );
  sprite.scale.set(3.0, 0.8, 1);
  sprite.renderOrder = 6;
  sprite.visible = false;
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

const MARKER_Y = 2.05;
const PLATE_Y = 2.62;
const BUBBLE_Y = 3.3;

export class NpcManager {
  readonly group = new Group();
  readonly views: NpcView[] = [];
  readonly npcs: Npc[];
  /** Talk radius in tiles. */
  static readonly TALK_RANGE = 1.8;

  constructor() {
    this.npcs = buildNpcs();
    for (const npc of this.npcs) {
      const g = new Group();
      const character = new Character(npc, 1);
      const plate = namePlate(npc);
      plate.position.y = PLATE_Y;
      plate.visible = false;
      const bubble = speechBubble(npc.greet);
      bubble.position.y = BUBBLE_Y;
      const marker = questMarker(false);
      marker.position.y = MARKER_Y;
      g.add(character.group, plate, bubble, marker);
      g.position.set(npc.x, CURB, npc.y);
      this.group.add(g);
      this.views.push({ npc, character, marker, plate, bubble, group: g, home: { x: npc.x, y: npc.y } });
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
      const npc = v.npc;
      let speed01 = 0;

      // Pacing: a slow sine along the pavement. Because the amplitude is small
      // and the axis follows the street, a citizen never steps into the road.
      if (npc.walk) {
        const w = time * 0.32 + npc.id * 1.7;
        const offset = Math.sin(w) * npc.walk;
        const velocity = Math.cos(w) * npc.walk * 0.32;
        if (npc.axis === 'v') {
          npc.x = v.home.x;
          npc.y = v.home.y + offset;
        } else {
          npc.x = v.home.x + offset;
          npc.y = v.home.y;
        }
        v.group.position.set(npc.x, CURB, npc.y);
        speed01 = Math.min(1, Math.abs(velocity) / 1.1);
      }

      const dx = playerX - npc.x;
      const dz = playerZ - npc.y;
      const dist = Math.hypot(dx, dz);
      v.plate.visible = dist < 7;
      v.bubble.visible = dist < 3.6 && !npc.done;
      v.marker.position.y = MARKER_Y + Math.sin(time * 2.2 + npc.id) * 0.09;
      v.bubble.position.y = BUBBLE_Y + Math.sin(time * 1.6 + npc.id) * 0.05;

      if (dist < 4.5) {
        // Turn to greet the player; that beats any amount of walking animation
        // as a signal that this person is waiting to be spoken to.
        v.character.faceTowards(Math.atan2(dx, dz), dt);
        speed01 *= 0.3;
      } else if (npc.walk) {
        const heading = npc.axis === 'v' ? (Math.cos(time * 0.32 + npc.id * 1.7) > 0 ? 0 : Math.PI) : Math.cos(time * 0.32 + npc.id * 1.7) > 0 ? Math.PI / 2 : -Math.PI / 2;
        v.character.faceTowards(heading, dt);
      }
      v.character.update(dt, speed01);
    }
  }
}
