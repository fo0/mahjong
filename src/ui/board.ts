import { expandLevelSlots, getLevelConfig } from '../game/levels';
import { getActiveTiles, isSlotFree } from '../game/rules';
import { getFaceById } from '../game/tiles';
import type { GameState, MovePair, Tile } from '../game/types';

export interface BoardRenderState {
  game: GameState;
  selectedId: number | null;
  hintPair: MovePair | null;
  dimBlocked: boolean;
}

export interface BoardView {
  render(state: BoardRenderState): void;
  shakeTile(tileId: number): void;
  relayout(): void;
  destroy(): void;
}

const Z_SHIFT_X_RATIO = 0.08;
const Z_SHIFT_Y_RATIO = 0.08;
const BEVEL_RATIO = 0.08;
const TILE_ASPECT_H_OVER_W = 4 / 3;

export function createBoardView(
  stageEl: HTMLElement,
  onTileClick: (tileId: number) => void,
): BoardView {
  const boardEl = document.createElement('div');
  boardEl.className = 'board';
  boardEl.setAttribute('role', 'region');
  boardEl.setAttribute('aria-label', 'Mahjong-Spielbrett');
  stageEl.appendChild(boardEl);

  const baseUrl = import.meta.env.BASE_URL;
  let lastState: BoardRenderState | null = null;
  const tileElements = new Map<number, HTMLButtonElement>();
  const shakeTimers = new Map<number, number>();
  let renderedLevel = -1;
  let renderedSeed = -1;

  const computeMetrics = (levelNumber: number) => {
    const config = getLevelConfig(levelNumber);
    const slots = expandLevelSlots(config);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxZ = 0;

    for (const s of slots) {
      if (s.x < minX) minX = s.x;
      if (s.x + 2 > maxX) maxX = s.x + 2;
      if (s.y < minY) minY = s.y;
      if (s.y + 2 > maxY) maxY = s.y + 2;
      if (s.z > maxZ) maxZ = s.z;
    }

    const gridCols = (maxX - minX) / 2;
    const gridRows = (maxY - minY) / 2;

    const style = window.getComputedStyle(stageEl);
    const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    const availW = Math.max(100, stageEl.clientWidth - padX);
    const availH = Math.max(100, stageEl.clientHeight - padY);

    const totalWFactor = gridCols + maxZ * Z_SHIFT_X_RATIO + BEVEL_RATIO;
    const totalHFactor =
      gridRows * TILE_ASPECT_H_OVER_W + maxZ * Z_SHIFT_Y_RATIO + BEVEL_RATIO;

    const rawTileW = Math.min(availW / totalWFactor, availH / totalHFactor);
    const tileW = Math.max(24, Math.floor(rawTileW * 2) / 2);
    const tileH = tileW * TILE_ASPECT_H_OVER_W;

    const boardW = totalWFactor * tileW;
    const boardH = totalHFactor * tileW;

    return { minX, minY, maxZ, tileW, tileH, boardW, boardH };
  };

  const buildTileElement = (tile: Tile): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tile';
    btn.dataset.tileId = String(tile.id);

    const depth = document.createElement('span');
    depth.className = 'tile-depth';
    depth.setAttribute('aria-hidden', 'true');

    const faceWrap = document.createElement('span');
    faceWrap.className = 'tile-face';

    const frontImg = document.createElement('img');
    frontImg.className = 'tile-front';
    frontImg.src = `${baseUrl}tiles/Front.svg`;
    frontImg.alt = '';
    frontImg.draggable = false;

    const motifImg = document.createElement('img');
    motifImg.className = 'tile-motif';
    motifImg.alt = '';
    motifImg.draggable = false;

    const dimOverlay = document.createElement('span');
    dimOverlay.className = 'tile-dim-overlay';
    dimOverlay.setAttribute('aria-hidden', 'true');

    const badge = document.createElement('span');
    badge.className = 'tile-badge';
    badge.setAttribute('aria-hidden', 'true');

    faceWrap.append(frontImg, motifImg, dimOverlay, badge);
    btn.append(depth, faceWrap);

    btn.addEventListener('click', () => {
      onTileClick(tile.id);
    });

    return btn;
  };

  const applyLayoutAndState = (): void => {
    if (!lastState) {
      return;
    }
    const { game, selectedId, hintPair, dimBlocked } = lastState;
    const metrics = computeMetrics(game.level);

    boardEl.classList.toggle('dim-blocked', dimBlocked);
    boardEl.style.width = `${metrics.boardW}px`;
    boardEl.style.height = `${metrics.boardH}px`;
    boardEl.style.setProperty('--tile-w', `${metrics.tileW}px`);
    boardEl.style.setProperty('--tile-h', `${metrics.tileH}px`);
    boardEl.style.setProperty('--tile-bevel', `${metrics.tileW * BEVEL_RATIO}px`);

    const needRebuild = renderedLevel !== game.level || renderedSeed !== game.seed;
    if (needRebuild) {
      for (const timer of shakeTimers.values()) {
        window.clearTimeout(timer);
      }
      shakeTimers.clear();
      boardEl.replaceChildren();
      tileElements.clear();
      for (const tile of game.tiles) {
        const el = buildTileElement(tile);
        tileElements.set(tile.id, el);
        boardEl.appendChild(el);
      }
      renderedLevel = game.level;
      renderedSeed = game.seed;
    }

    const activeTiles = getActiveTiles(game.tiles);
    const shiftX = metrics.tileW * Z_SHIFT_X_RATIO;
    const shiftY = metrics.tileW * Z_SHIFT_Y_RATIO;
    const originOffsetX = metrics.maxZ * shiftX;
    const originOffsetY = metrics.maxZ * shiftY;

    for (const tile of game.tiles) {
      const btn = tileElements.get(tile.id);
      if (!btn) {
        continue;
      }

      if (tile.removed) {
        btn.hidden = true;
        btn.tabIndex = -1;
        btn.setAttribute('aria-hidden', 'true');
        btn.classList.remove('is-selected', 'is-hint', 'is-free', 'is-blocked');
        continue;
      }

      btn.hidden = false;
      btn.removeAttribute('aria-hidden');

      const free = isSlotFree(tile, activeTiles);
      const isSelected = selectedId === tile.id;
      const isHint = hintPair !== null && (hintPair[0] === tile.id || hintPair[1] === tile.id);

      const left = originOffsetX + ((tile.x - metrics.minX) / 2) * metrics.tileW - tile.z * shiftX;
      const top = originOffsetY + ((tile.y - metrics.minY) / 2) * metrics.tileH - tile.z * shiftY;
      const zIndex = tile.z * 1000 + Math.round(tile.y + 20) * 30 + Math.round(tile.x + 20);

      btn.style.left = `${left}px`;
      btn.style.top = `${top}px`;
      btn.style.width = `${metrics.tileW}px`;
      btn.style.height = `${metrics.tileH}px`;
      btn.style.zIndex = String(zIndex);

      btn.dataset.group = tile.groupId;
      btn.dataset.face = tile.faceId;
      btn.dataset.free = free ? 'true' : 'false';

      const motifImg = btn.querySelector<HTMLImageElement>('.tile-motif');
      const expectedSrc = `${baseUrl}tiles/${tile.faceId}.svg`;
      if (motifImg && motifImg.getAttribute('src') !== expectedSrc) {
        motifImg.setAttribute('src', expectedSrc);
      }

      btn.classList.toggle('is-free', free);
      btn.classList.toggle('is-blocked', !free);
      btn.classList.toggle('is-selected', isSelected);
      btn.classList.toggle('is-hint', isHint);

      btn.tabIndex = free ? 0 : -1;
      btn.setAttribute('aria-disabled', free ? 'false' : 'true');
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

      const faceLabel = getFaceById(tile.faceId)?.label ?? tile.faceId;
      const statusParts = [faceLabel, free ? 'frei' : 'blockiert'];
      if (isSelected) statusParts.push('ausgewählt');
      if (isHint) statusParts.push('Tipp');
      btn.setAttribute('aria-label', statusParts.join(', '));

      const badge = btn.querySelector<HTMLElement>('.tile-badge');
      if (badge) {
        badge.textContent = isSelected ? '✓' : isHint ? '★' : '';
      }
    }
  };

  const resizeObserver = new ResizeObserver(() => {
    applyLayoutAndState();
  });
  resizeObserver.observe(stageEl);

  const onWindowResize = (): void => {
    applyLayoutAndState();
  };
  window.addEventListener('resize', onWindowResize);

  const shakeTile = (tileId: number): void => {
    const btn = tileElements.get(tileId);
    if (!btn) {
      return;
    }
    const existing = shakeTimers.get(tileId);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }
    btn.classList.remove('is-shaking');
    void btn.offsetWidth;
    btn.classList.add('is-shaking');
    const timer = window.setTimeout(() => {
      btn.classList.remove('is-shaking');
      shakeTimers.delete(tileId);
    }, 280);
    shakeTimers.set(tileId, timer);
  };

  const render = (state: BoardRenderState): void => {
    lastState = state;
    applyLayoutAndState();
  };

  const destroy = (): void => {
    resizeObserver.disconnect();
    window.removeEventListener('resize', onWindowResize);
    for (const timer of shakeTimers.values()) {
      window.clearTimeout(timer);
    }
    shakeTimers.clear();
  };

  return {
    render,
    shakeTile,
    relayout: applyLayoutAndState,
    destroy,
  };
}
