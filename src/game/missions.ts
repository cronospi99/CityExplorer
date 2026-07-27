/**
 * Missions — the lesson plan, expressed as goals.
 *
 * Order matters: the HUD ticker always shows the first unfinished mission, so
 * this list is effectively the sequence a class walks through.
 */

import type { GameState } from './state';

export interface Mission {
  id: string;
  icon: string;
  label: string;
  goal: number;
  get: (s: GameState) => number;
}

export const MISSIONS: Mission[] = [
  {
    id: 'm1',
    icon: '🏙️',
    label: 'Discover 15 places in the city',
    goal: 15,
    get: (s) => s.found.size,
  },
  {
    id: 'm2',
    icon: '💬',
    label: 'Help 8 citizens (answer correctly)',
    goal: 8,
    get: (s) => s.helped.size,
  },
  { id: 'm3', icon: '✅', label: 'Get 12 correct answers', goal: 12, get: (s) => s.correct },
  {
    id: 'm4',
    icon: '🏟️',
    label: 'Find the Stadium, the Church and the Airport',
    goal: 3,
    get: (s) =>
      ['national-stadium', 'st-mary-s-church', 'el-dorado-airport'].filter((id) => s.found.has(id))
        .length,
  },
  {
    id: 'm5',
    icon: '👑',
    label: 'Reach Level 5 (XP comes only from correct answers!)',
    goal: 5,
    get: (s) => s.level,
  },
];
