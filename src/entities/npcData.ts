/**
 * The citizens of the city. Positions are in tiles and always land on a
 * sidewalk so the player can reach them on foot.
 */

export type QuestKind = 'directions' | 'find' | 'grammar';

export interface NpcDef {
  name: string;
  /** Emoji face, drawn onto the billboard portrait above the character. */
  face: string;
  role: string;
  x: number;
  y: number;
  type: QuestKind;
  /** Shirt / hair colours for the low-poly body. */
  shirt: string;
  pants: string;
  skin: string;
  hair: string;
}

export const NPC_DEFS: NpcDef[] = [
  { name: 'Sofía', face: '👩‍🦰', role: 'Lost tourist', x: 10.5, y: 4.5, type: 'directions', shirt: '#e8637c', pants: '#3f4a6b', skin: '#f0c39a', hair: '#a8462c' },
  { name: 'Don Pepe', face: '👨‍🦳', role: 'Baker', x: 15.5, y: 4.5, type: 'find', shirt: '#f2f0e8', pants: '#8a8f9c', skin: '#e8b98d', hair: '#dcdcdc' },
  { name: 'Ramírez', face: '👮', role: 'Police officer', x: 4.5, y: 11.5, type: 'grammar', shirt: '#3f5a95', pants: '#2c3a5c', skin: '#c78a5c', hair: '#2a2018' },
  { name: 'Valery', face: '👧', role: 'Student', x: 24.5, y: 8.5, type: 'find', shirt: '#ffcf5c', pants: '#4f7fc0', skin: '#f0c39a', hair: '#5a3a20' },
  { name: 'Mike', face: '🧢', role: 'Skater', x: 27.5, y: 14.5, type: 'directions', shirt: '#4fbf8f', pants: '#33384a', skin: '#d8a273', hair: '#2a2018' },
  { name: 'Lucía', face: '👩‍⚕️', role: 'Nurse', x: 38.5, y: 8.5, type: 'grammar', shirt: '#f4f6fa', pants: '#6fb6c8', skin: '#b3764a', hair: '#241a12' },
  { name: 'Andrés', face: '🧔', role: 'Bus driver', x: 8.5, y: 18.5, type: 'directions', shirt: '#c9743f', pants: '#3b4152', skin: '#c78a5c', hair: '#33241a' },
  { name: 'Karol', face: '👱‍♀️', role: 'Shop assistant', x: 26.5, y: 18.5, type: 'find', shirt: '#d989c4', pants: '#5a4a7a', skin: '#f0c39a', hair: '#e8c96a' },
  { name: 'Ms. Lee', face: '👵', role: 'Grandmother', x: 41.5, y: 24.5, type: 'directions', shirt: '#9f8fd0', pants: '#6a6070', skin: '#e8c8a8', hair: '#e4e4e8' },
  { name: 'Tommy', face: '👦', role: 'Kid with a map', x: 11.5, y: 28.5, type: 'find', shirt: '#54a8e8', pants: '#3f6b3f', skin: '#e8b98d', hair: '#4a3018' },
  { name: 'Camila', face: '🎧', role: 'DJ', x: 30.5, y: 28.5, type: 'grammar', shirt: '#8f5be8', pants: '#22222e', skin: '#a5673d', hair: '#1a1420' },
  { name: 'Farmer Joe', face: '👨‍🌾', role: 'Farmer', x: 2.5, y: 4.5, type: 'find', shirt: '#79a84f', pants: '#7a5f3a', skin: '#d8a273', hair: '#8a6a3a' },
  { name: 'Coach Óscar', face: '🏋️', role: 'Coach', x: 15.5, y: 34.5, type: 'directions', shirt: '#e85d3d', pants: '#2f3542', skin: '#8a5a33', hair: '#1a1410' },
  { name: 'Paula', face: '👩‍🍳', role: 'Waitress', x: 36.5, y: 34.5, type: 'grammar', shirt: '#f0f0f0', pants: '#3a3a4a', skin: '#e0ae82', hair: '#5c3a22' },
  { name: 'Nico', face: '🕹️', role: 'Gamer', x: 18.5, y: 24.5, type: 'directions', shirt: '#3fc4c4', pants: '#4a4a5e', skin: '#f0c39a', hair: '#6a3ad0' },
  { name: 'Abuela Inés', face: '🧶', role: 'Grandma knitting', x: 22.5, y: 38.5, type: 'grammar', shirt: '#d0a8c8', pants: '#7a6a8a', skin: '#e8c8a8', hair: '#f0f0f0' },
];
