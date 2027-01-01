import { describe, expect, it } from 'vitest';
import {
  applyShuffle,
  createGameState,
  evaluateStatus,
  removePair,
  undoLastMove,
} from '../../src/game/engine';
import type { GameState, Tile } from '../../src/game/types';

function sortedFaceIds(tiles: readonly Tile[]): string[] {
  return tiles
    .filter((t) => !t.removed)
    .map((t) => t.faceId)
    .sort();
}

describe('Shuffle, undo, and deadlock rules', () => {
  it('preserves remaining motifs, clears undo history, and yields a solvable board', () => {
    const { state: initial, solution } = createGameState(3, 42);
    let state = initial;
    for (let i = 0; i < 6; i += 1) {
      const [idA, idB] = solution[i]!;
      state = removePair(state, idA, idB)!;
    }

    expect(state.history).toHaveLength(6);
    const facesBefore = sortedFaceIds(state.tiles);
    const shufflesBefore = state.shufflesLeft;

    const shuffled = applyShuffle(state, 999);
    expect(shuffled.ok).toBe(true);
    expect(shuffled.solution).toBeDefined();
    expect(shuffled.state.shufflesLeft).toBe(shufflesBefore - 1);
    expect(shuffled.state.history).toHaveLength(0);
    expect(sortedFaceIds(shuffled.state.tiles)).toEqual(facesBefore);

    let replay = shuffled.state;
    for (const [idA, idB] of shuffled.solution!) {
      const next = removePair(replay, idA, idB);
      expect(next).not.toBeNull();
      replay = next!;
    }
    expect(replay.status).toBe('won');
  });

  it('treats two vertically stacked remaining tiles as unshufflable and does not deduct a shuffle', () => {
    const stackedState: GameState = {
      level: 1,
      seed: 1,
      tiles: [
        { id: 0, x: 0, y: 0, z: 0, groupId: 'man-1', faceId: 'Man1', removed: false },
        { id: 1, x: 0, y: 0, z: 1, groupId: 'man-1', faceId: 'Man1', removed: false },
      ],
      history: [],
      hintsLeft: 2,
      shufflesLeft: 3,
      undosLeft: 0,
      elapsedMs: 1000,
      status: 'playing',
      countedInStats: false,
    };

    const result = applyShuffle(stackedState, 7);
    expect(result.ok).toBe(false);
    expect(result.state.shufflesLeft).toBe(3);
    expect(evaluateStatus(stackedState)).toBe('lost');
  });

  it('enters stuck when no moves remain but undo is available, and restores via undo', () => {
    const realDeadlock: GameState = {
      level: 1,
      seed: 5,
      tiles: [
        { id: 0, x: 0, y: 0, z: 0, groupId: 'man-1', faceId: 'Man1', removed: false },
        { id: 1, x: 2, y: 0, z: 0, groupId: 'man-1', faceId: 'Man1', removed: false },
        { id: 2, x: 4, y: 0, z: 0, groupId: 'pin-1', faceId: 'Pin1', removed: false },
        { id: 3, x: 6, y: 0, z: 0, groupId: 'pin-1', faceId: 'Pin1', removed: false },
        { id: 4, x: 0, y: 4, z: 0, groupId: 'sou-1', faceId: 'Sou1', removed: true },
        { id: 5, x: 4, y: 4, z: 0, groupId: 'sou-1', faceId: 'Sou1', removed: true },
      ],
      history: [[4, 5]],
      hintsLeft: 1,
      shufflesLeft: 0,
      undosLeft: 2,
      elapsedMs: 5000,
      status: 'stuck',
      countedInStats: false,
    };

    expect(evaluateStatus(realDeadlock)).toBe('stuck');

    const undone = undoLastMove(realDeadlock);
    expect(undone).not.toBeNull();
    expect(undone!.undosLeft).toBe(1);
    expect(undone!.history).toHaveLength(0);
    expect(undone!.status).toBe('playing');

    const lostState: GameState = {
      ...realDeadlock,
      undosLeft: 0,
    };
    expect(evaluateStatus(lostState)).toBe('lost');
  });
});
