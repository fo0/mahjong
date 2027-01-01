import { describe, expect, it } from 'vitest';
import { createGameState, giveUp, removePair } from '../../src/game/engine';
import {
  BROKEN_SAVE_KEY,
  clearProfileStorage,
  createFreshProfile,
  loadProfile,
  migrateAndValidateSave,
  recordGameOutcome,
  SAVE_KEY,
  saveProfile,
  type StorageLike,
} from '../../src/storage/save';

class MemoryStorage implements StorageLike {
  private readonly store = new Map<string, string>();

  get length(): number {
    return this.store.size;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }
}

describe('Profile persistence and migration', () => {
  it('round-trips mid-game and completed state identically', () => {
    const storage = new MemoryStorage();
    const { state, solution } = createGameState(1, 101);
    const afterOneMove = removePair(state, solution[0]![0], solution[0]![1])!;

    const profile = {
      ...createFreshProfile(101),
      settings: { dimBlocked: false },
      game: {
        ...afterOneMove,
        elapsedMs: 12345,
      },
    };
    saveProfile(storage, profile);

    const loaded = loadProfile(storage);
    expect(loaded.recoveredFromCorrupt).toBe(false);
    expect(loaded.migrated).toBe(false);
    expect(loaded.profile).toEqual(profile);
  });

  it('counts statistics exactly once per game even when recorded repeatedly', () => {
    const { state, solution } = createGameState(1, 55);
    let current = state;
    for (const [a, b] of solution) {
      current = removePair(current, a, b)!;
    }
    current = { ...current, elapsedMs: 42000 };

    const baseProfile = {
      ...createFreshProfile(55),
      game: current,
    };

    const first = recordGameOutcome(baseProfile);
    expect(first.isNewBestTime).toBe(true);
    expect(first.profile.stats['1']).toEqual({ played: 1, won: 1, bestTimeMs: 42000 });
    expect(first.profile.highestLevel).toBe(2);
    expect(first.profile.game.countedInStats).toBe(true);

    // Repeating recordGameOutcome (e.g., after reload with open won dialog) must not double-count
    const second = recordGameOutcome(first.profile);
    expect(second.profile.stats['1']).toEqual({ played: 1, won: 1, bestTimeMs: 42000 });

    // Loss also counted once
    const lostBase = {
      ...createFreshProfile(99),
      game: giveUp(createGameState(1, 99).state),
    };
    const lostRecorded = recordGameOutcome(lostBase).profile;
    expect(lostRecorded.stats['1']).toEqual({ played: 1, won: 0, bestTimeMs: null });
    expect(recordGameOutcome(lostRecorded).profile.stats['1']).toEqual({
      played: 1,
      won: 0,
      bestTimeMs: null,
    });
  });

  it('backs up corrupt JSON or invalid payload to mahjong:save-broken and starts fresh', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, '{broken json');

    const loaded = loadProfile(storage, 7);
    expect(loaded.recoveredFromCorrupt).toBe(true);
    expect(storage.getItem(BROKEN_SAVE_KEY)).toBe('{broken json');
    expect(loaded.profile.schema).toBe(1);
    expect(loaded.profile.currentLevel).toBe(1);

    // Invalid schema structure
    const badPayload = JSON.stringify({ schema: 1, currentLevel: 99, highestLevel: 99 });
    storage.setItem(SAVE_KEY, badPayload);
    const loaded2 = loadProfile(storage, 8);
    expect(loaded2.recoveredFromCorrupt).toBe(true);
    expect(storage.getItem(BROKEN_SAVE_KEY)).toBe(badPayload);
    expect(loaded2.profile.currentLevel).toBe(1);
  });

  it('migrates older schema v0 saves to schema 1 without losing data', () => {
    const { state } = createGameState(2, 33);
    const { countedInStats: _removed, ...legacyGame } = state;
    const legacySave = {
      schema: 0,
      currentLevel: 2,
      highestLevel: 3,
      stats: {
        '1': { played: 2, won: 2, bestTimeMs: 31000 },
      },
      settings: { dimBlocked: false },
      game: legacyGame,
    };

    const result = migrateAndValidateSave(legacySave);
    expect(result).not.toBeNull();
    expect(result!.migrated).toBe(true);
    expect(result!.profile.schema).toBe(1);
    expect(result!.profile.currentLevel).toBe(2);
    expect(result!.profile.highestLevel).toBe(3);
    expect(result!.profile.stats['1']).toEqual({ played: 2, won: 2, bestTimeMs: 31000 });
    expect(result!.profile.settings.dimBlocked).toBe(false);
    expect(result!.profile.game.countedInStats).toBe(false);
  });

  it('deletes only mahjong: keys and preserves foreign keys on shared origin', () => {
    const storage = new MemoryStorage();
    storage.setItem('otherapp:token', 'keep-me');
    storage.setItem('fo0:theme', 'dark');
    storage.setItem('mahjong:save', '{}');
    storage.setItem('mahjong:save-broken', '{}');
    storage.setItem('mahjong:just-updated-from', '1.0.0');

    clearProfileStorage(storage);

    expect(storage.getItem('otherapp:token')).toBe('keep-me');
    expect(storage.getItem('fo0:theme')).toBe('dark');
    expect(storage.getItem('mahjong:save')).toBeNull();
    expect(storage.getItem('mahjong:save-broken')).toBeNull();
    expect(storage.getItem('mahjong:just-updated-from')).toBeNull();
  });
});
