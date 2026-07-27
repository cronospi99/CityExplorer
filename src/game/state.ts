/**
 * Game state + persistence.
 *
 * The state is deliberately small and serialisable: everything a teacher needs
 * to see progress (places discovered, citizens helped, accuracy per grammar
 * point) lives here and survives a page reload through localStorage.
 */

import type { GrammarTag } from './grammar';
import { BUILDINGS } from '../world/buildings';

export type SkillTag = GrammarTag | 'directions' | 'prepositions';

export interface SkillStat {
  asked: number;
  correct: number;
  firstTry: number;
  hints: number;
}

export interface GameState {
  running: boolean;
  score: number;
  level: number;
  correct: number;
  attempts: number;
  found: Set<string>;
  helped: Set<number>;
  skills: Record<string, SkillStat>;
  missionsDone: Set<string>;
  champion: boolean;
  /** Seconds of active play. */
  playtime: number;
  /** Building highlighted by a hint, if any. */
  hintTargetId: string | null;
}

export const TOTAL_PLACES = BUILDINGS.length + 1; // +1 for Central Park

export function createState(): GameState {
  return {
    running: false,
    score: 0,
    level: 1,
    correct: 0,
    attempts: 0,
    found: new Set(),
    helped: new Set(),
    skills: {},
    missionsDone: new Set(),
    champion: false,
    playtime: 0,
    hintTargetId: null,
  };
}

export function statFor(state: GameState, tag: SkillTag): SkillStat {
  return (state.skills[tag] ??= { asked: 0, correct: 0, firstTry: 0, hints: 0 });
}

export const XP_PER_CORRECT = 100;
export const XP_WITH_HINT = 50;
export const XP_PER_LEVEL = 300;

export function levelOf(score: number): number {
  return Math.floor(score / XP_PER_LEVEL) + 1;
}

/* ------------------------------ persistence ------------------------------ */

const SAVE_KEY = 'city-explorer:save:v3';

interface SaveShape {
  v: 3;
  score: number;
  correct: number;
  attempts: number;
  found: string[];
  helped: number[];
  skills: Record<string, SkillStat>;
  missionsDone: string[];
  champion: boolean;
  playtime: number;
  savedAt: number;
}

export function saveState(state: GameState): void {
  try {
    const payload: SaveShape = {
      v: 3,
      score: state.score,
      correct: state.correct,
      attempts: state.attempts,
      found: [...state.found],
      helped: [...state.helped],
      skills: state.skills,
      missionsDone: [...state.missionsDone],
      champion: state.champion,
      playtime: Math.round(state.playtime),
      savedAt: Date.now(),
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
  } catch {
    /* private browsing / quota — the game keeps working, it just forgets. */
  }
}

export function loadState(state: GameState): boolean {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw) as SaveShape;
    if (data.v !== 3) return false;
    state.score = data.score ?? 0;
    state.correct = data.correct ?? 0;
    state.attempts = data.attempts ?? 0;
    state.found = new Set(data.found ?? []);
    state.helped = new Set(data.helped ?? []);
    state.skills = data.skills ?? {};
    state.missionsDone = new Set(data.missionsDone ?? []);
    state.champion = !!data.champion;
    state.playtime = data.playtime ?? 0;
    state.level = levelOf(state.score);
    return true;
  } catch {
    return false;
  }
}

export function hasSave(): boolean {
  try {
    return !!localStorage.getItem(SAVE_KEY);
  } catch {
    return false;
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
}
