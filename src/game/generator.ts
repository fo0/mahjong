import { expandLevelSlots } from './levels';
import { createRng, shuffleArray } from './rng';
import { getActiveTiles, getFreeSlots } from './rules';
import { getFaceById, TILE_GROUPS } from './tiles';
import type { LevelConfig, MovePair, Rng, Slot, Tile, TileFace } from './types';

export const MAX_GENERATION_ATTEMPTS = 200;

export interface GeneratedBoard {
  readonly tiles: Tile[];
  readonly solution: MovePair[];
  readonly seed: number;
}

export function buildPairList(
  totalTiles: number,
  groupCount: number,
  rng: Rng,
): [TileFace, TileFace][] {
  if (totalTiles % 2 !== 0) {
    throw new Error(`Ungerade Steinzahl: ${totalTiles}`);
  }
  const totalPairs = totalTiles / 2;
  if (groupCount < Math.ceil(totalPairs / 2) || groupCount > TILE_GROUPS.length || groupCount > totalPairs) {
    throw new Error(`Ungültige Gruppenanzahl ${groupCount} für ${totalTiles} Steine`);
  }

  const chosenGroups = shuffleArray(TILE_GROUPS, rng).slice(0, groupCount);
  const secondPairCount = totalPairs - groupCount;
  const pairs: [TileFace, TileFace][] = [];

  for (let i = 0; i < chosenGroups.length; i += 1) {
    const group = chosenGroups[i]!;
    const faces = shuffleArray(group.faces, rng);
    pairs.push([faces[0]!, faces[1]!]);
    if (i < secondPairCount) {
      pairs.push([faces[2]!, faces[3]!]);
    }
  }

  return shuffleArray(pairs, rng);
}

export function assignPairsToSlots(
  slots: readonly Slot[],
  pairs: readonly [TileFace, TileFace][],
  rng: Rng,
  maxAttempts = MAX_GENERATION_ATTEMPTS,
): { tiles: Tile[]; solution: MovePair[] } | null {
  if (slots.length !== pairs.length * 2) {
    return null;
  }

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const remaining: Slot[] = slots.slice();
    const assigned = new Map<number, TileFace>();
    const solution: MovePair[] = [];
    let failed = false;

    for (const [faceA, faceB] of pairs) {
      const free = getFreeSlots(remaining);
      if (free.length < 2) {
        failed = true;
        break;
      }

      const idxA = Math.floor(rng() * free.length);
      const slotA = free[idxA]!;
      let idxB = Math.floor(rng() * (free.length - 1));
      if (idxB >= idxA) {
        idxB += 1;
      }
      const slotB = free[idxB]!;

      assigned.set(slotA.id, faceA);
      assigned.set(slotB.id, faceB);
      solution.push([slotA.id, slotB.id]);

      const removePosA = remaining.findIndex((s) => s.id === slotA.id);
      remaining.splice(removePosA, 1);
      const removePosB = remaining.findIndex((s) => s.id === slotB.id);
      remaining.splice(removePosB, 1);
    }

    if (!failed && remaining.length === 0) {
      const tiles: Tile[] = slots.map((slot) => {
        const face = assigned.get(slot.id)!;
        return {
          id: slot.id,
          x: slot.x,
          y: slot.y,
          z: slot.z,
          groupId: face.groupId,
          faceId: face.faceId,
          removed: false,
        };
      });
      return { tiles, solution };
    }
  }

  return null;
}

export function generateLevelBoard(level: LevelConfig, seed: number): GeneratedBoard {
  const slots = expandLevelSlots(level);
  const rng = createRng(seed);
  const pairs = buildPairList(slots.length, level.groups, rng);
  const result = assignPairsToSlots(slots, pairs, rng, MAX_GENERATION_ATTEMPTS);

  if (!result) {
    throw new Error(`Konnte kein lösbares Brett für Stufe ${level.level} (Seed ${seed}) erzeugen`);
  }

  return {
    tiles: result.tiles,
    solution: result.solution,
    seed,
  };
}

export function shuffleRemainingTiles(
  tiles: readonly Tile[],
  seed: number,
  maxAttempts = MAX_GENERATION_ATTEMPTS,
): { tiles: Tile[]; solution: MovePair[] } | null {
  const active = getActiveTiles(tiles);
  if (active.length === 0) {
    return { tiles: tiles.slice(), solution: [] };
  }
  if (active.length % 2 !== 0) {
    return null;
  }
  if (getFreeSlots(active).length < 2) {
    return null;
  }

  const rng = createRng(seed);
  const facesByGroup = new Map<string, TileFace[]>();
  for (const tile of active) {
    const face = getFaceById(tile.faceId);
    if (!face) {
      return null;
    }
    const bucket = facesByGroup.get(tile.groupId);
    if (bucket) {
      bucket.push(face);
    } else {
      facesByGroup.set(tile.groupId, [face]);
    }
  }

  const pairs: [TileFace, TileFace][] = [];
  for (const bucket of facesByGroup.values()) {
    if (bucket.length % 2 !== 0) {
      return null;
    }
    const shuffled = shuffleArray(bucket, rng);
    for (let i = 0; i < shuffled.length; i += 2) {
      pairs.push([shuffled[i]!, shuffled[i + 1]!]);
    }
  }

  const shuffledPairs = shuffleArray(pairs, rng);
  const activeSlots: Slot[] = active.map(({ id, x, y, z }) => ({ id, x, y, z }));
  const placed = assignPairsToSlots(activeSlots, shuffledPairs, rng, maxAttempts);
  if (!placed) {
    return null;
  }

  const updatedById = new Map<number, Tile>();
  for (const tile of placed.tiles) {
    updatedById.set(tile.id, tile);
  }

  const merged = tiles.map((tile) => updatedById.get(tile.id) ?? tile);
  return {
    tiles: merged,
    solution: placed.solution,
  };
}
