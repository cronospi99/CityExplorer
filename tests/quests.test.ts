/**
 * Quest quality gates.
 *
 * A distractor that is obviously silly teaches nothing, and a question whose
 * "correct" answer is not actually correct teaches something wrong. These
 * tests are the guard rail for both.
 */

import { describe, expect, it } from 'vitest';
import { buildNpcs, refreshGrammarQuest } from '../src/game/quests';
import { GRAMMAR_BANK, GRAMMAR_TAGS } from '../src/game/grammar';
import { BUILDING_BY_ID } from '../src/world/buildings';
import { NPC_DEFS } from '../src/entities/npcData';

const npcs = buildNpcs();

describe('citizens', () => {
  it('gives everybody exactly one quest', () => {
    expect(npcs).toHaveLength(NPC_DEFS.length);
    for (const n of npcs) expect(n.quest).toBeDefined();
  });

  it('offers three distinct options including the right one', () => {
    for (const n of npcs) {
      expect(n.quest.options).toHaveLength(3);
      expect(new Set(n.quest.options).size).toBe(3);
      expect(n.quest.options).toContain(n.quest.correct);
    }
  });

  it('never repeats the correct answer among the distractors', () => {
    for (const n of npcs) expect(n.quest.wrongs).not.toContain(n.quest.correct);
  });

  it('is deterministic — the same citizen asks the same question forever', () => {
    const again = buildNpcs();
    for (let i = 0; i < npcs.length; i++) {
      expect(again[i].quest.q).toBe(npcs[i].quest.q);
      expect(again[i].quest.correct).toBe(npcs[i].quest.correct);
      expect(again[i].quest.options).toEqual(npcs[i].quest.options);
    }
  });

  it('always explains and hints without giving the answer away', () => {
    for (const n of npcs) {
      expect(n.quest.explain.length).toBeGreaterThan(10);
      expect(n.quest.hint.length).toBeGreaterThan(10);
      if (n.quest.kind === 'grammar') {
        // Whole-word match: "a" as an answer must not disqualify the word
        // "countable" in the hint, but it must not be handed over either.
        const answer = n.quest.correct.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        expect(n.quest.hint.toLowerCase()).not.toMatch(new RegExp(`\\b${answer}\\b`));
      }
    }
  });
});

describe('directions quests', () => {
  const directions = npcs.filter((n) => n.quest.kind === 'directions');

  it('point at a real place', () => {
    for (const n of directions) {
      expect(BUILDING_BY_ID.get(n.quest.target!.id)).toBe(n.quest.target);
    }
  });

  it('read as a route: street names, block counts and a final side', () => {
    for (const n of directions) {
      expect(n.quest.correct).toMatch(/^Go straight on .+ for \d+ blocks?/);
      expect(n.quest.correct).toMatch(/on your (left|right)\.?$|on your (left|right),/);
    }
  });

  it('builds distractors that differ only in the parts being tested', () => {
    for (const n of directions) {
      for (const wrong of n.quest.wrongs) {
        expect(wrong).not.toBe(n.quest.correct);
        expect(wrong).toMatch(/^Go straight on /);
      }
    }
  });
});

describe('prepositions quests', () => {
  const finds = npcs.filter((n) => n.quest.kind === 'find');

  it('use a preposition of place', () => {
    for (const n of finds) {
      expect(n.quest.correct).toMatch(/between | next to | opposite | on the corner of /);
    }
  });

  it('name the street the place is really on', () => {
    for (const n of finds) {
      expect(n.quest.correct).toContain(n.quest.target!.street);
    }
  });
});

describe('grammar practice', () => {
  it('keeps dealing new questions once a citizen has been helped', () => {
    const fresh = buildNpcs();
    const teacher = fresh.find((n) => n.quest.kind === 'grammar')!;
    const asked = new Set([teacher.quest.q]);
    for (let i = 0; i < 5; i++) {
      refreshGrammarQuest(teacher);
      expect(teacher.practice).toBe(true);
      expect(teacher.quest.kind).toBe('grammar');
      expect(teacher.quest.options).toContain(teacher.quest.correct);
      asked.add(teacher.quest.q);
    }
    expect(asked.size).toBe(6);
  });

  it('leaves the citizens who talk about the city alone', () => {
    const fresh = buildNpcs();
    for (const n of fresh.filter((x) => x.quest.kind !== 'grammar')) {
      const before = n.quest;
      refreshGrammarQuest(n);
      expect(n.quest).toBe(before);
      expect(n.practice).toBe(false);
    }
  });
});

describe('grammar bank', () => {
  it('covers every language point it declares', () => {
    for (const tag of GRAMMAR_TAGS) {
      expect(GRAMMAR_BANK.filter((g) => g.tag === tag).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('marks a valid answer index for every item', () => {
    for (const g of GRAMMAR_BANK) {
      expect(g.o[g.c]).toBeDefined();
      expect(g.o.length).toBeGreaterThanOrEqual(3);
      expect(new Set(g.o).size).toBe(g.o.length);
    }
  });

  it('has a gap to fill in every sentence', () => {
    for (const g of GRAMMAR_BANK) expect(g.q).toContain('___');
  });

  it('deals a different item to each grammar citizen', () => {
    const asked = npcs.filter((n) => n.quest.kind === 'grammar').map((n) => n.quest.q);
    expect(new Set(asked).size).toBe(asked.length);
  });
});
