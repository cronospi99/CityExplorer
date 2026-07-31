/**
 * Minimap — the student's paper map.
 *
 * Deliberately 2D and top-down: reading a route off a flat map and then
 * walking it in 3D is exactly the skill the directions quests are testing.
 */

import { GH, GW, HROADS, PARKS, ROAD_W, VROADS } from '../world/layout';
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

  /**
   * Always drawn north-up, whatever the camera is doing. A rotating map would
   * defeat the point: reading a fixed map and then walking the route in 3D is
   * the skill the directions quests test. The compass needle shows which way
   * the camera is looking instead.
   */
  draw(
    found: Set<string>,
    npcs: Npc[],
    playerX: number,
    playerZ: number,
    hint: Building | null,
    heading = 0,
  ): void {
    const { ctx, sx, sy } = this;
    ctx.fillStyle = '#9cbf78';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    for (const p of PARKS) {
      ctx.fillStyle = p.kind === 'sports' ? '#3f9e5e' : '#2f8f45';
      ctx.fillRect(p.x * sx, p.y * sy, p.w * sx, p.h * sy);
    }

    ctx.fillStyle = '#7d818e';
    for (const r of HROADS) ctx.fillRect(0, r.rows[0] * sy, this.canvas.width, ROAD_W * sy);
    for (const r of VROADS) ctx.fillRect(r.cols[0] * sx, 0, ROAD_W * sx, this.canvas.height);
    // Centre lines, so a student can count blocks off the map.
    ctx.strokeStyle = 'rgba(255,246,214,.55)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    for (const r of HROADS) {
      const y = (r.rows[0] + ROAD_W / 2) * sy;
      ctx.moveTo(0, y);
      ctx.lineTo(this.canvas.width, y);
    }
    for (const r of VROADS) {
      const x = (r.cols[0] + ROAD_W / 2) * sx;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.canvas.height);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    for (const b of BUILDINGS) {
      ctx.fillStyle = found.has(b.id) ? '#ffd447' : b.landmark ? '#c8c2dc' : '#e6e3f0';
      ctx.fillRect(b.x * sx, b.y * sy, Math.max(1.5, b.w * sx), Math.max(1.5, b.h * sy));
    }

    for (const n of npcs) {
      ctx.fillStyle = n.done ? '#31c04f' : '#ff8f20';
      ctx.beginPath();
      ctx.arc(n.x * sx, n.y * sy, 2.4, 0, Math.PI * 2);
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

    this.drawCompass(heading);
  }

  /** Small N-up compass whose needle tracks the camera. */
  private drawCompass(heading: number): void {
    const { ctx } = this;
    const r = 15;
    const cx = this.canvas.width - r - 6;
    const cy = r + 6;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20,10,50,.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.translate(cx, cy);
    // heading 0 means the camera looks north (towards −z, i.e. up the map).
    ctx.rotate(-heading);
    ctx.beginPath();
    ctx.moveTo(0, -r + 4);
    ctx.lineTo(4.5, 3);
    ctx.lineTo(0, 0.5);
    ctx.lineTo(-4.5, 3);
    ctx.closePath();
    ctx.fillStyle = '#ff5468';
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#fff';
    ctx.font = '900 9px Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy - r + 8.5);
    ctx.textAlign = 'left';
  }
}
