import {
  applyShuffle,
  canShuffle,
  canUndo,
  createGameState,
  giveUp,
  removePair,
  undoLastMove,
  useHint,
} from './game/engine';
import { getLevelConfig, MAX_LEVEL } from './game/levels';
import { createRandomSeed } from './game/rng';
import { getActiveTiles, isTileFree } from './game/rules';
import type { GameState, MovePair } from './game/types';
import './styles/main.css';
import { createBoardView } from './ui/board';
import {
  createDialogView,
  type DialogKind,
  type InstallViewState,
  type LevelStatsView,
  type UpdateViewState,
} from './ui/dialogs';
import { formatTime } from './ui/format';
import { createToast } from './ui/toast';

function createInitialStats(): Record<string, LevelStatsView> {
  const stats: Record<string, LevelStatsView> = {};
  for (let i = 1; i <= MAX_LEVEL; i += 1) {
    stats[String(i)] = { played: 0, won: 0, bestTimeMs: null };
  }
  return stats;
}

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('Root element #app not found');
}

// Build top bar and stage
const topbar = document.createElement('header');
topbar.className = 'topbar';

const infoGroup = document.createElement('div');
infoGroup.className = 'topbar-info';

const levelEl = document.createElement('span');
levelEl.className = 'topbar-level';
levelEl.dataset.testid = 'hud-level';

const tilesLeftEl = document.createElement('span');
tilesLeftEl.className = 'topbar-stat';
tilesLeftEl.dataset.testid = 'hud-tiles';

const timerEl = document.createElement('span');
timerEl.className = 'topbar-stat';
timerEl.dataset.testid = 'hud-timer';

infoGroup.append(levelEl, tilesLeftEl, timerEl);

const controlsGroup = document.createElement('div');
controlsGroup.className = 'topbar-controls';

const makeBarButton = (
  label: string,
  testId: string,
  withCount = false,
): { button: HTMLButtonElement; countEl?: HTMLSpanElement } => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'bar-btn';
  button.dataset.testid = testId;
  const labelSpan = document.createElement('span');
  labelSpan.textContent = label;
  button.appendChild(labelSpan);
  if (withCount) {
    const countEl = document.createElement('span');
    countEl.className = 'bar-count';
    button.appendChild(countEl);
    return { button, countEl };
  }
  return { button };
};

const hintCtrl = makeBarButton('Tipp', 'btn-hint', true);
const undoCtrl = makeBarButton('Zurück', 'btn-undo', true);
const shuffleCtrl = makeBarButton('Mischen', 'btn-shuffle', true);
const installCtrl = makeBarButton('Installieren', 'btn-topbar-install', false);
installCtrl.button.classList.add('bar-btn-install');
installCtrl.button.hidden = true;

const menuCtrl = makeBarButton('Menü', 'btn-menu', false);
const updateDot = document.createElement('span');
updateDot.className = 'update-dot';
updateDot.dataset.testid = 'menu-update-badge';
updateDot.hidden = true;
updateDot.setAttribute('aria-hidden', 'true');
menuCtrl.button.appendChild(updateDot);

controlsGroup.append(
  hintCtrl.button,
  undoCtrl.button,
  shuffleCtrl.button,
  installCtrl.button,
  menuCtrl.button,
);

topbar.append(infoGroup, controlsGroup);

const stageEl = document.createElement('main');
stageEl.className = 'stage';

appRoot.append(topbar, stageEl);

const toast = createToast(appRoot);

// Application runtime state (persistence wired in Step 3, PWA wired in Step 4)
let game: GameState = createGameState(1, createRandomSeed()).state;
let highestLevel = 1;
let dimBlocked = true;
let stats: Record<string, LevelStatsView> = createInitialStats();
let selectedId: number | null = null;
let hintPair: MovePair | null = null;
let activeDialog: DialogKind = 'none';
let lastWonWasBest = false;

const installState: InstallViewState = {
  isStandalone: false,
  canPromptInstall: false,
};

const updateState: UpdateViewState = {
  installedVersion: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0',
  status: 'up-to-date',
  availableVersion: null,
  availableNotes: [],
};

let lastTickAt = performance.now();

const flushTimer = (): void => {
  const now = performance.now();
  const delta = now - lastTickAt;
  lastTickAt = now;
  if (game.status === 'playing' && !document.hidden && delta > 0) {
    game = { ...game, elapsedMs: game.elapsedMs + Math.round(delta) };
  }
};

const recordOutcomeIfNeeded = (): void => {
  if ((game.status !== 'won' && game.status !== 'lost') || game.countedInStats) {
    return;
  }
  const key = String(game.level);
  const entry = stats[key] ?? { played: 0, won: 0, bestTimeMs: null };
  const nextEntry: LevelStatsView = {
    played: entry.played + 1,
    won: game.status === 'won' ? entry.won + 1 : entry.won,
    bestTimeMs: entry.bestTimeMs,
  };
  lastWonWasBest = false;
  if (game.status === 'won') {
    if (entry.bestTimeMs === null || game.elapsedMs < entry.bestTimeMs) {
      nextEntry.bestTimeMs = game.elapsedMs;
      lastWonWasBest = true;
    }
    highestLevel = Math.min(MAX_LEVEL, Math.max(highestLevel, game.level + 1));
  }
  stats = { ...stats, [key]: nextEntry };
  game = { ...game, countedInStats: true };
};

const syncDialogWithGameStatus = (): void => {
  if (game.status === 'won') {
    activeDialog = 'won';
  } else if (game.status === 'lost') {
    activeDialog = 'lost';
  } else if (game.status === 'stuck') {
    activeDialog = 'stuck';
  } else if (activeDialog === 'stuck' || activeDialog === 'won' || activeDialog === 'lost') {
    activeDialog = 'none';
  }
};

const startLevel = (levelNumber: number): void => {
  const clamped = Math.max(1, Math.min(MAX_LEVEL, levelNumber));
  game = createGameState(clamped, createRandomSeed()).state;
  highestLevel = Math.max(highestLevel, clamped);
  selectedId = null;
  hintPair = null;
  activeDialog = 'none';
  lastWonWasBest = false;
  lastTickAt = performance.now();
  renderAll();
};

const handleShuffleAction = (): void => {
  flushTimer();
  const result = applyShuffle(game, createRandomSeed());
  if (!result.ok) {
    toast.show('Mischen ist bei dieser Steinlage nicht möglich.');
    renderAll();
    return;
  }
  game = result.state;
  selectedId = null;
  hintPair = null;
  syncDialogWithGameStatus();
  renderAll();
};

const handleUndoAction = (): void => {
  flushTimer();
  const next = undoLastMove(game);
  if (!next) {
    return;
  }
  game = next;
  selectedId = null;
  hintPair = null;
  syncDialogWithGameStatus();
  renderAll();
};

const handleHintAction = (): void => {
  if (game.status !== 'playing') {
    return;
  }
  // If an active hint pair is still free on the board, keep it highlighted without spending another hint
  if (hintPair) {
    const a = game.tiles.find((t) => t.id === hintPair![0]);
    const b = game.tiles.find((t) => t.id === hintPair![1]);
    if (a && b && isTileFree(a, game.tiles) && isTileFree(b, game.tiles)) {
      renderAll();
      return;
    }
  }
  const result = useHint(game);
  if (!result) {
    return;
  }
  game = result.state;
  hintPair = result.pair;
  selectedId = null;
  renderAll();
};

const handleTileClick = (tileId: number): void => {
  if (game.status !== 'playing' || activeDialog !== 'none') {
    return;
  }
  const tile = game.tiles.find((t) => t.id === tileId);
  if (!tile || tile.removed) {
    return;
  }
  if (!isTileFree(tile, game.tiles)) {
    boardView.shakeTile(tileId);
    return;
  }

  if (selectedId === null) {
    selectedId = tileId;
    renderAll();
    return;
  }

  if (selectedId === tileId) {
    selectedId = null;
    renderAll();
    return;
  }

  const prev = game.tiles.find((t) => t.id === selectedId);
  if (prev && prev.groupId === tile.groupId) {
    flushTimer();
    const next = removePair(game, prev.id, tile.id);
    if (next) {
      game = next;
      selectedId = null;
      hintPair = null;
      recordOutcomeIfNeeded();
      syncDialogWithGameStatus();
      renderAll();
      return;
    }
  }

  selectedId = tileId;
  renderAll();
};

const boardView = createBoardView(stageEl, handleTileClick);

const dialogView = createDialogView(appRoot, {
  onClose: () => {
    if (dialogView.isClosable(activeDialog)) {
      activeDialog = 'none';
      syncDialogWithGameStatus();
      renderAll();
    }
  },
  onToggleDimBlocked: (enabled) => {
    dimBlocked = enabled;
    renderAll();
  },
  onRequestGiveUp: () => {
    activeDialog = 'confirm-give-up';
    renderAll();
  },
  onConfirmGiveUp: () => {
    flushTimer();
    game = giveUp(game);
    selectedId = null;
    hintPair = null;
    recordOutcomeIfNeeded();
    activeDialog = 'lost';
    renderAll();
  },
  onRequestDeleteProfile: () => {
    activeDialog = 'confirm-delete-profile';
    renderAll();
  },
  onConfirmDeleteProfile: () => {
    stats = createInitialStats();
    highestLevel = 1;
    dimBlocked = true;
    startLevel(1);
  },
  onNextLevel: () => {
    startLevel(game.level + 1);
  },
  onRetryLevel: () => {
    startLevel(game.level);
  },
  onPreviousLevel: () => {
    startLevel(Math.max(1, game.level - 1));
  },
  onStuckShuffle: () => {
    handleShuffleAction();
  },
  onStuckUndo: () => {
    handleUndoAction();
  },
  onStuckGiveUp: () => {
    flushTimer();
    game = giveUp(game);
    recordOutcomeIfNeeded();
    activeDialog = 'lost';
    renderAll();
  },
  onTriggerInstall: () => {
    // Wired in Step 4
  },
  onCheckUpdates: () => {
    // Wired in Step 4
  },
  onApplyUpdate: () => {
    // Wired in Step 4
  },
});

const renderHud = (): void => {
  const cfg = getLevelConfig(game.level);
  const remaining = getActiveTiles(game.tiles).length;
  levelEl.textContent = `Stufe ${cfg.level} · ${cfg.name}`;
  tilesLeftEl.textContent = `${remaining} Steine`;
  timerEl.textContent = formatTime(game.elapsedMs);

  hintCtrl.countEl!.textContent = String(game.hintsLeft);
  hintCtrl.button.disabled = game.status !== 'playing' || game.hintsLeft <= 0;

  undoCtrl.countEl!.textContent = String(game.undosLeft);
  undoCtrl.button.disabled =
    (game.status !== 'playing' && game.status !== 'stuck') || !canUndo(game);

  shuffleCtrl.countEl!.textContent = String(game.shufflesLeft);
  shuffleCtrl.button.disabled =
    (game.status !== 'playing' && game.status !== 'stuck') || game.shufflesLeft <= 0;

  installCtrl.button.hidden = installState.isStandalone || !installState.canPromptInstall;
  const hasUpdate = updateState.status === 'available';
  updateDot.hidden = !hasUpdate;
  menuCtrl.button.setAttribute(
    'aria-label',
    hasUpdate ? 'Menü (Update verfügbar)' : 'Menü',
  );
};

const renderAll = (): void => {
  const cfg = getLevelConfig(game.level);
  renderHud();
  boardView.render({
    game,
    selectedId,
    hintPair,
    dimBlocked,
  });
  dialogView.render({
    kind: activeDialog,
    level: game.level,
    levelName: cfg.name,
    highestLevel,
    elapsedMs: game.elapsedMs,
    isNewBestTime: lastWonWasBest,
    gameStatus: game.status,
    canUndo: canUndo(game),
    undosLeft: game.undosLeft,
    canShuffle: game.status === 'stuck' ? canShuffle(game) : game.shufflesLeft > 0,
    shufflesLeft: game.shufflesLeft,
    dimBlocked,
    stats,
    install: installState,
    update: updateState,
  });
};

hintCtrl.button.addEventListener('click', handleHintAction);
undoCtrl.button.addEventListener('click', handleUndoAction);
shuffleCtrl.button.addEventListener('click', handleShuffleAction);
menuCtrl.button.addEventListener('click', () => {
  flushTimer();
  activeDialog = 'menu';
  renderAll();
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && dialogView.isClosable(activeDialog)) {
    event.preventDefault();
    activeDialog = 'none';
    syncDialogWithGameStatus();
    renderAll();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    flushTimer();
  } else {
    lastTickAt = performance.now();
  }
});

window.setInterval(() => {
  if (game.status === 'playing' && !document.hidden) {
    flushTimer();
    timerEl.textContent = formatTime(game.elapsedMs);
  }
}, 1000);

renderAll();
