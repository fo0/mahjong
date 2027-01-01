import { describe, expect, it } from 'vitest';
import { expandLevelSlots, LEVELS } from '../../src/game/levels';
import { getFreeSlots, hasOverlaps } from '../../src/game/rules';

interface ExpectedLevelStats {
  level: number;
  total: number;
  perZ: number[];
  initialFree: number;
}

const EXPECTED: readonly ExpectedLevelStats[] = [
  { level: 1, total: 36, perZ: [32, 4], initialFree: 12 },
  { level: 2, total: 48, perZ: [32, 12, 4], initialFree: 16 },
  { level: 3, total: 64, perZ: [42, 18, 4], initialFree: 20 },
  { level: 4, total: 96, perZ: [60, 30, 6], initialFree: 26 },
  { level: 5, total: 104, perZ: [60, 32, 8, 4], initialFree: 28 },
  { level: 6, total: 120, perZ: [72, 32, 14, 2], initialFree: 28 },
  { level: 7, total: 144, perZ: [87, 36, 16, 4, 1], initialFree: 35 },
  { level: 8, total: 144, perZ: [70, 40, 18, 12, 4], initialFree: 40 },
];

describe('Levels geometry and targets', () => {
  it('defines all 8 levels matching exact target table without overlaps', () => {
    expect(LEVELS).toHaveLength(8);

    for (const target of EXPECTED) {
      const config = LEVELS.find((l) => l.level === target.level);
      expect(config).toBeDefined();
      const slots = expandLevelSlots(config!);

      expect(slots.length, `Stufe ${target.level} Gesamtsteine`).toBe(target.total);
      expect(hasOverlaps(slots), `Stufe ${target.level} Überlappungen`).toBe(false);

      const countsByZ = new Map<number, number>();
      for (const slot of slots) {
        countsByZ.set(slot.z, (countsByZ.get(slot.z) ?? 0) + 1);
      }
      const perZ = Array.from(countsByZ.keys())
        .sort((a, b) => a - b)
        .map((z) => countsByZ.get(z)!);
      expect(perZ, `Stufe ${target.level} Steine je Ebene`).toEqual(target.perZ);

      const initialFree = getFreeSlots(slots).length;
      expect(initialFree, `Stufe ${target.level} freie Steine am Anfang`).toBe(target.initialFree);
    }
  });
});
