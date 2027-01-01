import type { Slot, Tile } from './types';

export function isCovered(slot: Slot, activeSlots: readonly Slot[]): boolean {
  const upperZ = slot.z + 1;
  for (const other of activeSlots) {
    if (
      other.z === upperZ &&
      Math.abs(other.x - slot.x) < 2 &&
      Math.abs(other.y - slot.y) < 2
    ) {
      return true;
    }
  }
  return false;
}

export function isBlockedLeft(slot: Slot, activeSlots: readonly Slot[]): boolean {
  for (const other of activeSlots) {
    if (
      other.z === slot.z &&
      other.x === slot.x - 2 &&
      Math.abs(other.y - slot.y) < 2
    ) {
      return true;
    }
  }
  return false;
}

export function isBlockedRight(slot: Slot, activeSlots: readonly Slot[]): boolean {
  for (const other of activeSlots) {
    if (
      other.z === slot.z &&
      other.x === slot.x + 2 &&
      Math.abs(other.y - slot.y) < 2
    ) {
      return true;
    }
  }
  return false;
}

export function isSlotFree(slot: Slot, activeSlots: readonly Slot[]): boolean {
  if (isCovered(slot, activeSlots)) {
    return false;
  }
  return !(isBlockedLeft(slot, activeSlots) && isBlockedRight(slot, activeSlots));
}

export function getActiveTiles(tiles: readonly Tile[]): Tile[] {
  return tiles.filter((tile) => !tile.removed);
}

export function isTileFree(tile: Tile, tiles: readonly Tile[]): boolean {
  if (tile.removed) {
    return false;
  }
  const active = getActiveTiles(tiles);
  return isSlotFree(tile, active);
}

export function getFreeSlots<T extends Slot>(activeSlots: readonly T[]): T[] {
  return activeSlots.filter((slot) => isSlotFree(slot, activeSlots));
}

export function getFreeTiles(tiles: readonly Tile[]): Tile[] {
  const active = getActiveTiles(tiles);
  return active.filter((tile) => isSlotFree(tile, active));
}

export function canMatch(a: Tile, b: Tile, tiles: readonly Tile[]): boolean {
  if (a.id === b.id || a.removed || b.removed || a.groupId !== b.groupId) {
    return false;
  }
  const active = getActiveTiles(tiles);
  return isSlotFree(a, active) && isSlotFree(b, active);
}

export function findAvailablePairs(tiles: readonly Tile[]): [Tile, Tile][] {
  const free = getFreeTiles(tiles);
  const byGroup = new Map<string, Tile[]>();
  for (const tile of free) {
    const bucket = byGroup.get(tile.groupId);
    if (bucket) {
      bucket.push(tile);
    } else {
      byGroup.set(tile.groupId, [tile]);
    }
  }

  const pairs: [Tile, Tile][] = [];
  for (const bucket of byGroup.values()) {
    for (let i = 0; i < bucket.length; i += 1) {
      for (let j = i + 1; j < bucket.length; j += 1) {
        pairs.push([bucket[i]!, bucket[j]!]);
      }
    }
  }
  return pairs;
}

export function hasOverlaps(slots: readonly Slot[]): boolean {
  for (let i = 0; i < slots.length; i += 1) {
    const a = slots[i]!;
    for (let j = i + 1; j < slots.length; j += 1) {
      const b = slots[j]!;
      if (a.z === b.z && Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2) {
        return true;
      }
    }
  }
  return false;
}
