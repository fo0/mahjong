import { createGameState } from '../game/engine';
import { expandLevelSlots, getLevelConfig, MAX_LEVEL } from '../game/levels';
import { createRandomSeed } from '../game/rng';
import { isValidFaceForGroup, isValidGroupId } from '../game/tiles';
import type { GameState, GameStatus, MovePair, Tile } from '../game/types';

export const STORAGE_PREFIX = 'mahjong:';
export const SAVE_KEY = 'mahjong:save';
export const BROKEN_SAVE_KEY = 'mahjong:save-broken';
export const UPDATED_FROM_KEY = 'mahjong:just-updated-from';
export const CURRENT_SCHEMA = 1 as const;

export interface LevelStats {
  readonly played: number;
  readonly won: number;
  readonly bestTimeMs: number | null;
}

export interface Settings {
  readonly dimBlocked: boolean;
}

export interface ProfileSaveV1 {
  readonly schema: 1;
  readonly currentLevel: number;
  readonly highestLevel: number;
  readonly stats: Record<string, LevelStats>;
  readonly settings: Settings;
  readonly game: GameState;
}

export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LoadProfileResult {
  readonly profile: ProfileSaveV1;
  readonly recoveredFromCorrupt: boolean;
  readonly migrated: boolean;
}

export function createEmptyStats(): Record<string, LevelStats> {
  const stats: Record<string, LevelStats> = {};
  for (let level = 1; level <= MAX_LEVEL; level += 1) {
    stats[String(level)] = { played: 0, won: 0, bestTimeMs: null };
  }
  return stats;
}

export function createFreshProfile(seed = createRandomSeed()): ProfileSaveV1 {
  const { state } = createGameState(1, seed);
  return {
    schema: CURRENT_SCHEMA,
    currentLevel: 1,
    highestLevel: 1,
    stats: createEmptyStats(),
    settings: { dimBlocked: true },
    game: state,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isLevelNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_LEVEL;
}

function isValidStatus(value: unknown): value is GameStatus {
  return value === 'playing' || value === 'stuck' || value === 'won' || value === 'lost';
}

function validateStats(raw: unknown): Record<string, LevelStats> | null {
  if (!isRecord(raw)) {
    return null;
  }
  const result = createEmptyStats();
  for (let level = 1; level <= MAX_LEVEL; level += 1) {
    const key = String(level);
    const entry = raw[key];
    if (entry === undefined) {
      continue;
    }
    if (!isRecord(entry)) {
      return null;
    }
    const { played, won, bestTimeMs } = entry;
    if (!isNonNegativeInt(played) || !isNonNegativeInt(won) || won > played) {
      return null;
    }
    if (
      bestTimeMs !== null &&
      (typeof bestTimeMs !== 'number' || !Number.isFinite(bestTimeMs) || bestTimeMs < 0)
    ) {
      return null;
    }
    result[key] = { played, won, bestTimeMs };
  }
  return result;
}

function validateGame(raw: unknown): GameState | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (!isLevelNumber(raw.level)) {
    return null;
  }
  if (typeof raw.seed !== 'number' || !Number.isFinite(raw.seed)) {
    return null;
  }
  if (
    !isNonNegativeInt(raw.hintsLeft) ||
    !isNonNegativeInt(raw.shufflesLeft) ||
    !isNonNegativeInt(raw.undosLeft)
  ) {
    return null;
  }
  if (typeof raw.elapsedMs !== 'number' || !Number.isFinite(raw.elapsedMs) || raw.elapsedMs < 0) {
    return null;
  }
  if (!isValidStatus(raw.status)) {
    return null;
  }
  if (typeof raw.countedInStats !== 'boolean') {
    return null;
  }
  if (!Array.isArray(raw.tiles) || !Array.isArray(raw.history)) {
    return null;
  }

  const expectedSlots = expandLevelSlots(getLevelConfig(raw.level));
  if (raw.tiles.length !== expectedSlots.length) {
    return null;
  }

  const tiles: Tile[] = [];
  const tileById = new Map<number, Tile>();
  for (let i = 0; i < raw.tiles.length; i += 1) {
    const item = raw.tiles[i];
    const slot = expectedSlots[i]!;
    if (!isRecord(item)) {
      return null;
    }
    if (
      item.id !== slot.id ||
      item.x !== slot.x ||
      item.y !== slot.y ||
      item.z !== slot.z ||
      typeof item.groupId !== 'string' ||
      !isValidGroupId(item.groupId) ||
      typeof item.faceId !== 'string' ||
      !isValidFaceForGroup(item.faceId, item.groupId) ||
      typeof item.removed !== 'boolean'
    ) {
      return null;
    }
    const validated: Tile = {
      id: item.id,
      x: item.x,
      y: item.y,
      z: item.z,
      groupId: item.groupId,
      faceId: item.faceId,
      removed: item.removed,
    };
    tiles.push(validated);
    tileById.set(validated.id, validated);
  }

  const history: MovePair[] = [];
  for (const pair of raw.history) {
    if (!Array.isArray(pair) || pair.length !== 2) {
      return null;
    }
    const [a, b] = pair;
    if (typeof a !== 'number' || typeof b !== 'number' || a === b) {
      return null;
    }
    const tileA = tileById.get(a);
    const tileB = tileById.get(b);
    if (!tileA || !tileB || !tileA.removed || !tileB.removed) {
      return null;
    }
    history.push([a, b]);
  }

  return {
    level: raw.level,
    seed: raw.seed,
    tiles,
    history,
    hintsLeft: raw.hintsLeft,
    shufflesLeft: raw.shufflesLeft,
    undosLeft: raw.undosLeft,
    elapsedMs: Math.round(raw.elapsedMs),
    status: raw.status,
    countedInStats: raw.countedInStats,
  };
}

function migrateFromV0(raw: Record<string, unknown>): Record<string, unknown> | null {
  const rawGame = isRecord(raw.game) ? raw.game : null;
  if (!rawGame) {
    return null;
  }
  const migratedGame: Record<string, unknown> = {
    ...rawGame,
    countedInStats:
      typeof rawGame.countedInStats === 'boolean'
        ? rawGame.countedInStats
        : rawGame.status === 'won' || rawGame.status === 'lost',
  };
  const rawSettings = isRecord(raw.settings) ? raw.settings : {};
  const currentLevel = raw.currentLevel;
  const highestLevel =
    typeof raw.highestLevel === 'number' ? raw.highestLevel : currentLevel;

  return {
    schema: 1,
    currentLevel,
    highestLevel,
    stats: isRecord(raw.stats) ? raw.stats : createEmptyStats(),
    settings: {
      dimBlocked: typeof rawSettings.dimBlocked === 'boolean' ? rawSettings.dimBlocked : true,
    },
    game: migratedGame,
  };
}

export function migrateAndValidateSave(
  raw: unknown,
): { profile: ProfileSaveV1; migrated: boolean } | null {
  if (!isRecord(raw)) {
    return null;
  }

  let candidate: Record<string, unknown> | null = raw;
  let migrated = false;

  if (candidate.schema === 0 || candidate.schema === undefined) {
    candidate = migrateFromV0(candidate);
    migrated = true;
  }

  if (!candidate || candidate.schema !== CURRENT_SCHEMA) {
    return null;
  }

  if (!isLevelNumber(candidate.currentLevel) || !isLevelNumber(candidate.highestLevel)) {
    return null;
  }
  if (candidate.highestLevel < candidate.currentLevel) {
    return null;
  }

  const stats = validateStats(candidate.stats);
  if (!stats) {
    return null;
  }

  if (!isRecord(candidate.settings) || typeof candidate.settings.dimBlocked !== 'boolean') {
    return null;
  }

  const game = validateGame(candidate.game);
  if (!game || game.level !== candidate.currentLevel) {
    return null;
  }

  return {
    profile: {
      schema: CURRENT_SCHEMA,
      currentLevel: candidate.currentLevel,
      highestLevel: candidate.highestLevel,
      stats,
      settings: { dimBlocked: candidate.settings.dimBlocked },
      game,
    },
    migrated,
  };
}

export function saveProfile(storage: StorageLike, profile: ProfileSaveV1): void {
  storage.setItem(SAVE_KEY, JSON.stringify(profile));
}

export function loadProfile(
  storage: StorageLike,
  fallbackSeed?: number,
): LoadProfileResult {
  const rawString = storage.getItem(SAVE_KEY);
  if (rawString === null) {
    const fresh = createFreshProfile(fallbackSeed);
    saveProfile(storage, fresh);
    return { profile: fresh, recoveredFromCorrupt: false, migrated: false };
  }

  try {
    const parsed: unknown = JSON.parse(rawString);
    const validated = migrateAndValidateSave(parsed);
    if (validated) {
      if (validated.migrated) {
        saveProfile(storage, validated.profile);
      }
      return {
        profile: validated.profile,
        recoveredFromCorrupt: false,
        migrated: validated.migrated,
      };
    }
  } catch {
    // Fall through to corrupt backup recovery
  }

  storage.setItem(BROKEN_SAVE_KEY, rawString);
  const fresh = createFreshProfile(fallbackSeed);
  saveProfile(storage, fresh);
  return { profile: fresh, recoveredFromCorrupt: true, migrated: false };
}

export function clearProfileStorage(storage: StorageLike): void {
  const keysToRemove: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key !== null && key.startsWith(STORAGE_PREFIX)) {
      keysToRemove.push(key);
    }
  }
  for (const key of keysToRemove) {
    storage.removeItem(key);
  }
}

export function recordGameOutcome(
  profile: ProfileSaveV1,
): { profile: ProfileSaveV1; isNewBestTime: boolean } {
  const { game } = profile;
  if ((game.status !== 'won' && game.status !== 'lost') || game.countedInStats) {
    return { profile, isNewBestTime: false };
  }

  const key = String(game.level);
  const existing = profile.stats[key] ?? { played: 0, won: 0, bestTimeMs: null };
  let bestTimeMs = existing.bestTimeMs;
  let isNewBestTime = false;
  let highestLevel = profile.highestLevel;

  if (game.status === 'won') {
    if (existing.bestTimeMs === null || game.elapsedMs < existing.bestTimeMs) {
      bestTimeMs = game.elapsedMs;
      isNewBestTime = true;
    }
    highestLevel = Math.min(MAX_LEVEL, Math.max(highestLevel, game.level + 1));
  }

  const updatedStats: Record<string, LevelStats> = {
    ...profile.stats,
    [key]: {
      played: existing.played + 1,
      won: game.status === 'won' ? existing.won + 1 : existing.won,
      bestTimeMs,
    },
  };

  return {
    profile: {
      ...profile,
      highestLevel,
      stats: updatedStats,
      game: {
        ...game,
        countedInStats: true,
      },
    },
    isNewBestTime,
  };
}
