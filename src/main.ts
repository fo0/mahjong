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
import type { MovePair } from './game/types';
import { createInstallController } from './pwa/install';
import { createUpdateController } from './pwa/updater';
import {
  clearProfileStorage,
  createFreshProfile,
  loadProfile,
  recordGameOutcome,
  saveProfile,
  type ProfileSaveV1,
} from './storage/save';
import './styles/main.css';
import { createBoardView } from './ui/board';
import { createDialogView, type DialogKind } from './ui/dialogs';
import { formatTime } from './ui/format';
import { createToast } from './ui/toast';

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

// PWA controllers
const installController = createInstallController();
const updateController = createUpdateController();

// Load persisted profile
const initialLoad = loadProfile(window.localStorage);
let profile: ProfileSaveV1 = initialLoad.profile;
let selectedId: number | null = null;
let hintPair: MovePair | null = null;
let activeDialog: DialogKind = 'none';
let lastWonWasBest = false;
let storagePersistRequested = false;

let lastTickAt = performance.now();

const persistNow = (): void => {
  try {
    saveProfile(window.localStorage, profile);
  } catch {
    // Storage quota or private mode error should not crash gameplay
  }
};

const flushTimer = (): void => {
  const now = performance.now();
  const delta = now - lastTickAt;
  lastTickAt = now;
  if (profile.game.status === 'playing' && !document.hidden && delta > 0) {
    profile = {
      ...profile,
      game: {
        ...profile.game,
        elapsedMs: profile.game.elapsedMs + Math.round(delta),
      },
    };
  }
};

const requestPersistentStorageOnce = (): void => {
  if (storagePersistRequested) {
    return;
  }
  storagePersistRequested = true;
  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    void navigator.storage.persist().catch(() => false);
  }
};

const syncDialogWithGameStatus = (): void => {
  const status = profile.game.status;
  if (status === 'won') {
    activeDialog = 'won';
  } else if (status === 'lost') {
    activeDialog = 'lost';
  } else if (status === 'stuck') {
    activeDialog = 'stuck';
  } else if (activeDialog === 'stuck' || activeDialog === 'won' || activeDialog === 'lost') {
    activeDialog = 'none';
  }
};

const startLevel = (levelNumber: number): void => {
  const clamped = Math.max(1, Math.min(MAX_LEVEL, levelNumber));
  const { state } = createGameState(clamped, createRandomSeed());
  profile = {
    ...profile,
    currentLevel: clamped,
    highestLevel: Math.max(profile.highestLevel, clamped),
    game: state,
  };
  selectedId = null;
  hintPair = null;
  activeDialog = 'none';
  lastWonWasBest = false;
  lastTickAt = performance.now();
  persistNow();
  renderAll();
};

const handleShuffleAction = (): void => {
  flushTimer();
  const result = applyShuffle(profile.game, createRandomSeed());
  if (!result.ok) {
    toast.show('Mischen ist bei dieser Steinlage nicht möglich.');
    persistNow();
    renderAll();
    return;
  }
  profile = { ...profile, game: result.state };
  selectedId = null;
  hintPair = null;
  syncDialogWithGameStatus();
  persistNow();
  renderAll();
};

const handleUndoAction = (): void => {
  flushTimer();
  const next = undoLastMove(profile.game);
  if (!next) {
    return;
  }
  profile = { ...profile, game: next };
  selectedId = null;
  hintPair = null;
  syncDialogWithGameStatus();
  persistNow();
  renderAll();
};

const handleHintAction = (): void => {
  if (profile.game.status !== 'playing') {
    return;
  }
  if (hintPair) {
    const a = profile.game.tiles.find((t) => t.id === hintPair![0]);
    const b = profile.game.tiles.find((t) => t.id === hintPair![1]);
    if (a && b && isTileFree(a, profile.game.tiles) && isTileFree(b, profile.game.tiles)) {
      renderAll();
      return;
    }
  }
  flushTimer();
  const result = useHint(profile.game);
  if (!result) {
    return;
  }
  profile = { ...profile, game: result.state };
  hintPair = result.pair;
  selectedId = null;
  persistNow();
  renderAll();
};

const handleTileClick = (tileId: number): void => {
  if (profile.game.status !== 'playing' || activeDialog !== 'none') {
    return;
  }
  const tile = profile.game.tiles.find((t) => t.id === tileId);
  if (!tile || tile.removed) {
    return;
  }
  if (!isTileFree(tile, profile.game.tiles)) {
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

  const prev = profile.game.tiles.find((t) => t.id === selectedId);
  if (prev && prev.groupId === tile.groupId) {
    flushTimer();
    const next = removePair(profile.game, prev.id, tile.id);
    if (next) {
      requestPersistentStorageOnce();
      const recorded = recordGameOutcome({ ...profile, game: next });
      profile = recorded.profile;
      lastWonWasBest = recorded.isNewBestTime;
      selectedId = null;
      hintPair = null;
      syncDialogWithGameStatus();
      persistNow();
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
    profile = {
      ...profile,
      settings: {
        ...profile.settings,
        dimBlocked: enabled,
      },
    };
    persistNow();
    renderAll();
  },
  onRequestGiveUp: () => {
    activeDialog = 'confirm-give-up';
    renderAll();
  },
  onConfirmGiveUp: () => {
    flushTimer();
    const lostGame = giveUp(profile.game);
    const recorded = recordGameOutcome({ ...profile, game: lostGame });
    profile = recorded.profile;
    lastWonWasBest = false;
    selectedId = null;
    hintPair = null;
    activeDialog = 'lost';
    persistNow();
    renderAll();
  },
  onRequestDeleteProfile: () => {
    activeDialog = 'confirm-delete-profile';
    renderAll();
  },
  onConfirmDeleteProfile: () => {
    clearProfileStorage(window.localStorage);
    profile = createFreshProfile(createRandomSeed());
    selectedId = null;
    hintPair = null;
    activeDialog = 'none';
    lastWonWasBest = false;
    lastTickAt = performance.now();
    persistNow();
    renderAll();
  },
  onNextLevel: () => {
    startLevel(profile.game.level + 1);
  },
  onRetryLevel: () => {
    startLevel(profile.game.level);
  },
  onPreviousLevel: () => {
    startLevel(Math.max(1, profile.game.level - 1));
  },
  onStuckShuffle: () => {
    handleShuffleAction();
  },
  onStuckUndo: () => {
    handleUndoAction();
  },
  onStuckGiveUp: () => {
    flushTimer();
    const lostGame = giveUp(profile.game);
    const recorded = recordGameOutcome({ ...profile, game: lostGame });
    profile = recorded.profile;
    lastWonWasBest = false;
    activeDialog = 'lost';
    persistNow();
    renderAll();
  },
  onTriggerInstall: () => {
    void installController.triggerInstall();
  },
  onCheckUpdates: () => {
    void updateController.checkForUpdates(true);
  },
  onApplyUpdate: () => {
    void updateController.applyUpdate(() => {
      flushTimer();
      persistNow();
    });
  },
});

const renderHud = (): void => {
  const { game } = profile;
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

  const installState = installController.getState();
  installCtrl.button.hidden = installState.isStandalone || !installState.canPromptInstall;

  const updateState = updateController.getState();
  const hasUpdate = updateState.status === 'available';
  updateDot.hidden = !hasUpdate;
  menuCtrl.button.setAttribute(
    'aria-label',
    hasUpdate ? 'Menü (Update verfügbar)' : 'Menü',
  );
};

const renderAll = (): void => {
  const { game } = profile;
  const cfg = getLevelConfig(game.level);
  renderHud();
  boardView.render({
    game,
    selectedId,
    hintPair,
    dimBlocked: profile.settings.dimBlocked,
  });
  dialogView.render({
    kind: activeDialog,
    level: game.level,
    levelName: cfg.name,
    highestLevel: profile.highestLevel,
    elapsedMs: game.elapsedMs,
    isNewBestTime: lastWonWasBest,
    gameStatus: game.status,
    canUndo: canUndo(game),
    undosLeft: game.undosLeft,
    canShuffle: game.status === 'stuck' ? canShuffle(game) : game.shufflesLeft > 0,
    shufflesLeft: game.shufflesLeft,
    dimBlocked: profile.settings.dimBlocked,
    stats: profile.stats,
    install: installController.getState(),
    update: updateController.getState(),
  });
};

installController.subscribe(() => {
  renderAll();
});

updateController.subscribe(() => {
  renderAll();
});

hintCtrl.button.addEventListener('click', handleHintAction);
undoCtrl.button.addEventListener('click', handleUndoAction);
shuffleCtrl.button.addEventListener('click', handleShuffleAction);
installCtrl.button.addEventListener('click', () => {
  void installController.triggerInstall();
});
menuCtrl.button.addEventListener('click', () => {
  flushTimer();
  persistNow();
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
    persistNow();
  } else {
    lastTickAt = performance.now();
  }
});

window.addEventListener('pagehide', () => {
  flushTimer();
  persistNow();
});

window.addEventListener('beforeunload', () => {
  flushTimer();
  persistNow();
});

window.setInterval(() => {
  if (profile.game.status === 'playing' && !document.hidden) {
    flushTimer();
    timerEl.textContent = formatTime(profile.game.elapsedMs);
  }
}, 1000);

syncDialogWithGameStatus();
renderAll();

const updatedToVersion = updateController.consumeJustUpdatedVersion();
if (updatedToVersion) {
  toast.show(`Aktualisiert auf Version ${updatedToVersion}`, 6000);
} else if (initialLoad.recoveredFromCorrupt) {
  toast.show(
    'Der gespeicherte Spielstand war beschädigt und wurde gesichert. Ein neues Profil wurde gestartet.',
    7000,
  );
}
