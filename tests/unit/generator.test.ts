import { describe, expect, it } from 'vitest';
import { createGameState, removePair } from '../../src/game/engine';
import { LEVELS } from '../../src/game/levels';
import { canMatch } from '../../src/game/rules';
import { TILE_GROUPS } from '../../src/game/tiles';
import type { Tile } from '../../src/game/types';

describe('Solvable board generation', () => {
  it('defines exactly 36 groups of 4 tiles (144 tiles total)', () => {
    expect(TILE_GROUPS).toHaveLength(36);
    for (const group of TILE_GROUPS) {
      expect(group.faces).toHaveLength(4);
    }
  });

  for (const level of LEVELS) {
    it(`generates solvable boards for Stufe ${level.level} (${level.name}) across 50 seeds`, () => {
      for (let seed = 1; seed <= 50; seed += 1) {
        const { state: initialState, solution } = createGameState(level.level, seed);
        expect(solution.length).toBe(initialState.tiles.length / 2);

        const distinctGroups = new Set(initialState.tiles.map((t) => t.groupId));
        expect(distinctGroups.size).toBe(level.groups);

        let state = initialState;
        for (const [idA, idB] of solution) {
          const next = removePair(state, idA, idB);
          expect(next, `Stufe ${level.level}, Seed ${seed}, Zug [${idA}, ${idB}]`).not.toBeNull();
          state = next!;
        }

        expect(state.status).toBe('won');
        expect(state.tiles.every((t) => t.removed)).toBe(true);
      }
    });
  }

  it('matches any two flowers and any two seasons, but never flower with season', () => {
    const tiles: Tile[] = [
      { id: 0, x: 0, y: 0, z: 0, groupId: 'flower', faceId: 'Flower1', removed: false },
      { id: 1, x: 4, y: 0, z: 0, groupId: 'flower', faceId: 'Flower4', removed: false },
      { id: 2, x: 8, y: 0, z: 0, groupId: 'season', faceId: 'Season1', removed: false },
      { id: 3, x: 12, y: 0, z: 0, groupId: 'season', faceId: 'Season3', removed: false },
    ];

    expect(canMatch(tiles[0]!, tiles[1]!, tiles)).toBe(true);
    expect(canMatch(tiles[2]!, tiles[3]!, tiles)).toBe(true);
    expect(canMatch(tiles[0]!, tiles[2]!, tiles)).toBe(false);
    expect(canMatch(tiles[1]!, tiles[3]!, tiles)).toBe(false);
  });
});
