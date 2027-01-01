import { generateLevelBoard, shuffleRemainingTiles } from './generator';
import { getLevelConfig } from './levels';
import { canMatch, findAvailablePairs, getActiveTiles, getFreeSlots } from './rules';
import type { GameState, GameStatus, MovePair, Tile } from './types';

export function canUndo(state: GameState): boolean {
  return state.undosLeft > 0 && state.history.length > 0;
}

export function canShuffleRemaining(tiles: readonly Tile[], probeSeed = 1337): boolean {
  const active = getActiveTiles(tiles);
  if (active.length < 2) {
    return false;
  }
  if (getFreeSlots(active).length < 2) {
    return false;
  }
  return shuffleRemainingTiles(tiles, probeSeed) !== null;
}

export function canShuffle(state: GameState, probeSeed = 1337): boolean {
  return state.shufflesLeft > 0 && canShuffleRemaining(state.tiles, probeSeed);
}

export function evaluateStatus(
  state: Pick<GameState, 'tiles' | 'history' | 'shufflesLeft' | 'undosLeft' | 'seed'>,
): GameStatus {
  const active = getActiveTiles(state.tiles);
  if (active.length === 0) {
    return 'won';
  }
  if (findAvailablePairs(state.tiles).length > 0) {
    return 'playing';
  }

  const undoAvailable = state.undosLeft > 0 && state.history.length > 0;
  const shuffleAvailable =
    state.shufflesLeft > 0 && canShuffleRemaining(state.tiles, (state.seed ^ active.length) >>> 0);

  return undoAvailable || shuffleAvailable ? 'stuck' : 'lost';
}

export function createGameState(
  levelNumber: number,
  seed: number,
): { state: GameState; solution: MovePair[] } {
  const config = getLevelConfig(levelNumber);
  const generated = generateLevelBoard(config, seed);
  const base: GameState = {
    level: config.level,
    seed,
    tiles: generated.tiles,
    history: [],
    hintsLeft: config.hints,
    shufflesLeft: config.shuffles,
    undosLeft: config.undos,
    elapsedMs: 0,
    status: 'playing',
    countedInStats: false,
  };
  return {
    state: {
      ...base,
      status: evaluateStatus(base),
    },
    solution: generated.solution,
  };
}

export function removePair(state: GameState, idA: number, idB: number): GameState | null {
  if (state.status !== 'playing') {
    return null;
  }
  const tileA = state.tiles.find((t) => t.id === idA);
  const tileB = state.tiles.find((t) => t.id === idB);
  if (!tileA || !tileB || !canMatch(tileA, tileB, state.tiles)) {
    return null;
  }

  const nextTiles = state.tiles.map((tile) =>
    tile.id === idA || tile.id === idB ? { ...tile, removed: true } : tile,
  );
  const nextHistory: MovePair[] = [...state.history, [idA, idB]];
  const nextBase: GameState = {
    ...state,
    tiles: nextTiles,
    history: nextHistory,
  };
  return {
    ...nextBase,
    status: evaluateStatus(nextBase),
  };
}

export function undoLastMove(state: GameState): GameState | null {
  if (state.status !== 'playing' && state.status !== 'stuck') {
    return null;
  }
  if (!canUndo(state)) {
    return null;
  }
  const lastPair = state.history[state.history.length - 1]!;
  const [idA, idB] = lastPair;

  const nextTiles = state.tiles.map((tile) =>
    tile.id === idA || tile.id === idB ? { ...tile, removed: false } : tile,
  );
  const nextHistory = state.history.slice(0, -1);
  const nextBase: GameState = {
    ...state,
    tiles: nextTiles,
    history: nextHistory,
    undosLeft: state.undosLeft - 1,
  };
  return {
    ...nextBase,
    status: evaluateStatus(nextBase),
  };
}

export function useHint(state: GameState): { state: GameState; pair: MovePair } | null {
  if (state.status !== 'playing' || state.hintsLeft <= 0) {
    return null;
  }
  const pairs = findAvailablePairs(state.tiles);
  const first = pairs[0];
  if (!first) {
    return null;
  }
  return {
    state: {
      ...state,
      hintsLeft: state.hintsLeft - 1,
    },
    pair: [first[0].id, first[1].id],
  };
}

export function applyShuffle(
  state: GameState,
  seed: number,
): { state: GameState; ok: boolean; solution?: MovePair[] } {
  if (state.status !== 'playing' && state.status !== 'stuck') {
    return { state, ok: false };
  }
  if (state.shufflesLeft <= 0) {
    return { state, ok: false };
  }
  const shuffled = shuffleRemainingTiles(state.tiles, seed);
  if (!shuffled) {
    return { state, ok: false };
  }
  const nextBase: GameState = {
    ...state,
    tiles: shuffled.tiles,
    history: [],
    shufflesLeft: state.shufflesLeft - 1,
  };
  return {
    state: {
      ...nextBase,
      status: evaluateStatus(nextBase),
    },
    ok: true,
    solution: shuffled.solution,
  };
}

export function giveUp(state: GameState): GameState {
  if (state.status === 'won' || state.status === 'lost') {
    return state;
  }
  return {
    ...state,
    status: 'lost',
  };
}
