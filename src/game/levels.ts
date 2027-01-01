import type { LevelConfig, Slot } from './types';

export const LEVELS: readonly LevelConfig[] = [
  {
    level: 1,
    name: 'Terrasse',
    groups: 18,
    hints: 5,
    shuffles: 3,
    undos: 10,
    rects: [
      [0, 0, 0, 8, 4],
      [1, 6, 2, 2, 2],
    ],
  },
  {
    level: 2,
    name: 'Brücke',
    groups: 20,
    hints: 5,
    shuffles: 3,
    undos: 10,
    rects: [
      [0, 0, 0, 8, 4],
      [1, 2, 2, 6, 2],
      [2, 6, 2, 2, 2],
    ],
  },
  {
    level: 3,
    name: 'Pyramide',
    groups: 24,
    hints: 4,
    shuffles: 3,
    undos: 8,
    rects: [
      [0, 0, 0, 8, 5],
      [1, 2, 2, 6, 3],
      [2, 6, 3, 2, 2],
      [0, -2, 4, 1, 1],
      [0, 16, 4, 1, 1],
    ],
  },
  {
    level: 4,
    name: 'Kreuz',
    groups: 30,
    hints: 4,
    shuffles: 2,
    undos: 6,
    rects: [
      [0, 6, 0, 6, 2],
      [0, 0, 4, 12, 3],
      [0, 6, 10, 6, 2],
      [1, 6, 2, 6, 5],
      [2, 10, 4, 2, 3],
    ],
  },
  {
    level: 5,
    name: 'Festung',
    groups: 34,
    hints: 3,
    shuffles: 2,
    undos: 5,
    rects: [
      [0, 0, 0, 10, 6],
      [1, 2, 2, 8, 4],
      [2, 6, 4, 4, 2],
      [3, 8, 4, 2, 2],
    ],
  },
  {
    level: 6,
    name: 'Tempel',
    groups: 34,
    hints: 3,
    shuffles: 2,
    undos: 4,
    rects: [
      [0, 0, 0, 12, 6],
      [1, 4, 2, 8, 4],
      [2, 6, 3, 6, 2],
      [2, 10, 7, 2, 1],
      [3, 10, 3, 2, 1],
    ],
  },
  {
    level: 7,
    name: 'Schildkröte',
    groups: 36,
    hints: 2,
    shuffles: 1,
    undos: 3,
    rects: [
      [0, 2, 0, 12, 1],
      [0, 6, 2, 8, 1],
      [0, 4, 4, 10, 1],
      [0, 2, 6, 12, 2],
      [0, 4, 10, 10, 1],
      [0, 6, 12, 8, 1],
      [0, 2, 14, 12, 1],
      [0, 0, 7, 1, 1],
      [0, 26, 7, 2, 1],
      [1, 8, 2, 6, 6],
      [2, 10, 4, 4, 4],
      [3, 12, 6, 2, 2],
      [4, 13, 7, 1, 1],
    ],
  },
  {
    level: 8,
    name: 'Drachenturm',
    groups: 36,
    hints: 1,
    shuffles: 0,
    undos: 2,
    rects: [
      [0, 0, 0, 10, 7],
      [1, 2, 2, 8, 5],
      [2, 4, 4, 6, 3],
      [3, 6, 4, 4, 3],
      [4, 8, 5, 2, 2],
    ],
  },
];

export const MAX_LEVEL = LEVELS.length;

export function getLevelConfig(level: number): LevelConfig {
  const config = LEVELS.find((entry) => entry.level === level);
  if (!config) {
    throw new RangeError(`Unbekannte Stufe: ${level}`);
  }
  return config;
}

export function expandLevelSlots(level: LevelConfig): Slot[] {
  const slots: Slot[] = [];
  for (const [z, startX, startY, cols, rows] of level.rects) {
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        slots.push({
          id: slots.length,
          x: startX + col * 2,
          y: startY + row * 2,
          z,
        });
      }
    }
  }
  return slots;
}
