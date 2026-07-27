/**
 * Minimap — the student's paper map.
 *
 * Deliberately 2D and top-down: reading a route off a flat map and then
 * walking it in 3D is exactly the skill the directions quests are testing.
 */

import { GH, GW, HROADS, PARK, VROADS } from '../world/layout';
import { BUILDINGS, type Building } from '../world/buildings';
import type { Npc } from '../game/quests';

export class Minimap {
  private ctx: CanvasRenderingContext2D;
  private sx: number;
  private sy: number;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.sx = canvas.width / GW;
    this.sy = canvas.height / GH;
  }

  draw(found: Set<string>, npcs: Npc[], playerX: number, playerZ: number, hint: Building | null): void {
    const { ctx, sx, sy } = this;
    ctx.fillStyle = '#9cbf78';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    ctx.fillStyle = '#2f8f45';
    ctx.fillRect(0, 0, PARK.w * sx, PARK.h * sy);

    ctx.fillStyle = '#7d818e';
    for (const r of HROADS) ctx.fillRect(0, r.rows[0] * sy, this.canvas.width, 2 * sy);
    for (const r of VROADS) ctx.fillRect(r.cols[0] * sx, 0, 2 * sx, this.canvas.height);

    for (const b of BUILDINGS) {
      ctx.fillStyle = found.has(b.id) ? '#ffd447' : '#e6e3f0';
      ctx.fillRect(b.x * sx, b.y * sy, b.w * sx, b.h * sy);
    }

    for (const n of npcs) {
      ctx.fillStyle = n.done ? '#31c04f' : '#ff8f20';
      ctx.beginPath();
      ctx.arc(n.x * sx, n.y * sy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    if (hint) {
      ctx.fillStyle = '#ffd447';
      ctx.font = '900 13px Nunito, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⭐', (hint.x + hint.w / 2) * sx, (hint.y + hint.h / 2) * sy + 4);
      ctx.textAlign = 'left';
    }

    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#1a103f';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(playerX * sx, playerZ * sy, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}
