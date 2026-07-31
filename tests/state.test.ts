/** Progress must survive a reload — a lesson is 50 minutes, not one session. */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSave,
  createState,
  hasSave,
  levelOf,
  loadState,
  saveState,
  statFor,
  XP_PER_LEVEL,
} from '../src/game/state';
import { MISSIONS } from '../src/game/missions';
import { GRAMMAR_TAGS } from '../src/game/grammar';

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
  removeItem(k: string): void {
    this.data.delete(k);
  }
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: new MemoryStorage(),
    configurable: true,
  });
});

describe('levels', () => {
  it('starts at level 1 and rises every 300 XP', () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(XP_PER_LEVEL - 1)).toBe(1);
    expect(levelOf(XP_PER_LEVEL)).toBe(2);
    expect(levelOf(XP_PER_LEVEL * 4)).toBe(5);
  });
});

describe('persistence', () => {
  it('round-trips everything the report needs', () => {
    const a = createState();
    a.score = 750;
    a.correct = 8;
    a.found.add('city-bank');
    a.helped.add(3);
    a.missionsDone.add('m1');
    a.playtime = 640;
    const stat = statFor(a, 'a-an');
    stat.asked = 4;
    stat.correct = 4;
    stat.firstTry = 3;
    saveState(a);

    expect(hasSave()).toBe(true);
    const b = createState();
    expect(loadState(b)).toBe(true);
    expect(b.score).toBe(750);
    expect(b.level).toBe(3);
    expect([...b.found]).toEqual(['city-bank']);
    expect([...b.helped]).toEqual([3]);
    expect([...b.missionsDone]).toEqual(['m1']);
    expect(b.skills['a-an'].firstTry).toBe(3);
  });

  it('reports no save on a fresh browser', () => {
    expect(hasSave()).toBe(false);
    expect(loadState(createState())).toBe(false);
  });

  it('forgets everything after a reset', () => {
    const a = createState();
    a.score = 100;
    saveState(a);
    clearSave();
    expect(hasSave()).toBe(false);
  });

  it('survives a corrupted save instead of crashing', () => {
    localStorage.setItem('city-explorer:save:v4', '{not json');
    expect(loadState(createState())).toBe(false);
  });
});

describe('missions', () => {
  it('start at zero — except the level mission, which starts at level 1', () => {
    const s = createState();
    for (const m of MISSIONS) {
      expect({ id: m.id, value: m.get(s) }).toEqual({ id: m.id, value: m.id === 'm-champion' ? 1 : 0 });
    }
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
  });

  it('covers every language point in the grammar bank', () => {
    for (const tag of GRAMMAR_TAGS) {
      expect(MISSIONS.some((m) => m.tag === tag)).toBe(true);
    }
    // …and the two skills that come from the city itself, not from the bank.
    expect(MISSIONS.some((m) => m.tag === 'directions')).toBe(true);
    expect(MISSIONS.some((m) => m.tag === 'prepositions')).toBe(true);
  });

  it('has a reachable goal for every grammar mission', () => {
    const s = createState();
    for (const m of MISSIONS.filter((x) => x.tag)) {
      statFor(s, m.tag!).correct = m.goal;
      expect(m.get(s)).toBeGreaterThanOrEqual(m.goal);
    }
  });
});
