/** HUD: XP badge, mission ticker, toasts, talk prompt, minimap. */

import { MISSIONS } from '../game/missions';
import { TOTAL_PLACES, XP_PER_LEVEL, type GameState } from '../game/state';
import { Minimap } from './minimap';
import type { Npc } from '../game/quests';
import type { Building } from '../world/buildings';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

export class Hud {
  readonly minimap = new Minimap($<HTMLCanvasElement>('minimap'));
  private toastTimer = 0;

  setVisible(on: boolean): void {
    $('hud').classList.toggle('on', on);
  }

  update(state: GameState): void {
    $('scoreTxt').textContent = `${state.score} XP`;
    $('lvlTxt').textContent = String(state.level);
    $<HTMLElement>('xpFill').style.width = `${((state.score % XP_PER_LEVEL) / XP_PER_LEVEL) * 100}%`;
    $('placesTxt').textContent = `${state.found.size}/${TOTAL_PLACES}`;
    const next = MISSIONS.find((m) => !state.missionsDone.has(m.id));
    $('tickerTxt').textContent = next
      ? `${next.label} (${Math.min(next.get(state), next.goal)}/${next.goal})`
      : 'All missions complete! 🏆';
  }

  /** The on-screen city clock: time, phase and a matching sky icon. */
  setClock(time: string, phase: { emoji: string; name: string }): void {
    $('clockTime').textContent = time;
    $('clockIcon').textContent = phase.emoji;
    $('clockPhase').textContent = phase.name;
  }

  toast(emoji: string, title: string, sub: string): void {
    $('toastEmoji').textContent = emoji;
    $('toastTitle').textContent = title;
    $('toastSub').textContent = sub;
    const el = $('toast');
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 2800);
  }

  setTalkHint(npc: Npc | null): void {
    const el = $('talkHint');
    el.style.display = npc ? 'block' : 'none';
    if (npc) el.innerHTML = `💬 Press <b>E</b> to talk to ${npc.name}`;
  }

  drawMinimap(
    state: GameState,
    npcs: Npc[],
    x: number,
    z: number,
    hint: Building | null,
    heading: number,
  ): void {
    this.minimap.draw(state.found, npcs, x, z, hint, heading);
  }
}
