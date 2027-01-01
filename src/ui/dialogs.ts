import { LEVELS, MAX_LEVEL } from '../game/levels';
import { formatTime } from './format';

export type DialogKind =
  | 'none'
  | 'menu'
  | 'confirm-give-up'
  | 'confirm-delete-profile'
  | 'stuck'
  | 'won'
  | 'lost';

export interface LevelStatsView {
  played: number;
  won: number;
  bestTimeMs: number | null;
}

export type UpdateStatus = 'checking' | 'up-to-date' | 'available' | 'offline';

export interface UpdateViewState {
  installedVersion: string;
  status: UpdateStatus;
  availableVersion: string | null;
  availableNotes: readonly string[];
}

export interface InstallViewState {
  isStandalone: boolean;
  canPromptInstall: boolean;
}

export interface DialogViewModel {
  kind: DialogKind;
  level: number;
  levelName: string;
  highestLevel: number;
  elapsedMs: number;
  isNewBestTime: boolean;
  gameStatus: 'playing' | 'stuck' | 'won' | 'lost';
  canUndo: boolean;
  undosLeft: number;
  canShuffle: boolean;
  shufflesLeft: number;
  dimBlocked: boolean;
  stats: Record<string, LevelStatsView>;
  install: InstallViewState;
  update: UpdateViewState;
}

export interface DialogCallbacks {
  onClose(): void;
  onToggleDimBlocked(enabled: boolean): void;
  onRequestGiveUp(): void;
  onConfirmGiveUp(): void;
  onRequestDeleteProfile(): void;
  onConfirmDeleteProfile(): void;
  onNextLevel(): void;
  onRetryLevel(): void;
  onPreviousLevel(): void;
  onStuckShuffle(): void;
  onStuckUndo(): void;
  onStuckGiveUp(): void;
  onTriggerInstall(): void;
  onCheckUpdates(): void;
  onApplyUpdate(): void;
}

export interface DialogView {
  render(model: DialogViewModel): void;
  isClosable(kind: DialogKind): boolean;
}

const CLOSABLE_KINDS: ReadonlySet<DialogKind> = new Set([
  'menu',
  'confirm-give-up',
  'confirm-delete-profile',
]);

export function createDialogView(
  root: HTMLElement,
  callbacks: DialogCallbacks,
): DialogView {
  const backdrop = document.createElement('div');
  backdrop.className = 'dialog-backdrop';
  backdrop.hidden = true;
  root.appendChild(backdrop);

  let currentKind: DialogKind = 'none';

  const isClosable = (kind: DialogKind): boolean => CLOSABLE_KINDS.has(kind);

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop && isClosable(currentKind)) {
      callbacks.onClose();
    }
  });

  const makeButton = (
    label: string,
    className: string,
    onClick: () => void,
    testId?: string,
  ): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.textContent = label;
    if (testId) {
      btn.dataset.testid = testId;
    }
    btn.addEventListener('click', onClick);
    return btn;
  };

  const renderMenu = (card: HTMLElement, model: DialogViewModel): void => {
    const header = document.createElement('div');
    header.className = 'dialog-header';

    const title = document.createElement('h2');
    title.id = 'dialog-title';
    title.textContent = 'Menü';

    const closeBtn = makeButton('×', 'btn-icon', callbacks.onClose, 'btn-menu-close');
    closeBtn.setAttribute('aria-label', 'Menü schließen');
    header.append(title, closeBtn);
    card.appendChild(header);

    const body = document.createElement('div');
    body.className = 'dialog-body menu-body';

    // Game actions & settings
    const settingsSection = document.createElement('section');
    settingsSection.className = 'menu-section';
    const settingsHeading = document.createElement('h3');
    settingsHeading.textContent = 'Einstellungen & Spiel';

    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'toggle-row';
    const toggleInput = document.createElement('input');
    toggleInput.type = 'checkbox';
    toggleInput.checked = model.dimBlocked;
    toggleInput.dataset.testid = 'toggle-dim-blocked';
    toggleInput.addEventListener('change', () => {
      callbacks.onToggleDimBlocked(toggleInput.checked);
    });
    const toggleText = document.createElement('span');
    toggleText.textContent = 'Blockierte Steine abdunkeln';
    toggleLabel.append(toggleInput, toggleText);

    const actionRow = document.createElement('div');
    actionRow.className = 'menu-actions-row';
    const giveUpBtn = makeButton(
      'Aufgeben',
      'btn btn-secondary',
      callbacks.onRequestGiveUp,
      'btn-menu-give-up',
    );
    giveUpBtn.disabled = model.gameStatus === 'won' || model.gameStatus === 'lost';
    actionRow.appendChild(giveUpBtn);

    settingsSection.append(settingsHeading, toggleLabel, actionRow);
    body.appendChild(settingsSection);

    // Installation section (hidden when running as installed standalone app)
    if (!model.install.isStandalone) {
      const installSection = document.createElement('section');
      installSection.className = 'menu-section';
      installSection.dataset.testid = 'menu-install-section';
      const installHeading = document.createElement('h3');
      installHeading.textContent = 'Installation';

      if (model.install.canPromptInstall) {
        const installBtn = makeButton(
          'Installieren',
          'btn btn-primary',
          callbacks.onTriggerInstall,
          'btn-menu-install',
        );
        installSection.append(installHeading, installBtn);
      } else {
        const hint = document.createElement('p');
        hint.className = 'menu-hint';
        hint.textContent =
          'Du kannst Mahjong über das Installationssymbol in der Adressleiste deines Browsers als App installieren.';
        installSection.append(installHeading, hint);
      }
      body.appendChild(installSection);
    }

    // Updates section
    const updateSection = document.createElement('section');
    updateSection.className = 'menu-section';
    updateSection.dataset.testid = 'menu-update-section';
    const updateHeading = document.createElement('h3');
    updateHeading.textContent = 'App-Version & Updates';

    const versionLine = document.createElement('p');
    versionLine.className = 'version-line';
    versionLine.dataset.testid = 'installed-version';
    versionLine.textContent = `Installierte Version: ${model.update.installedVersion}`;

    const statusBox = document.createElement('div');
    statusBox.className = `update-status update-status-${model.update.status}`;
    statusBox.dataset.testid = 'update-status';

    if (model.update.status === 'checking') {
      statusBox.textContent = 'Suche läuft';
    } else if (model.update.status === 'up-to-date') {
      statusBox.textContent = 'App ist aktuell';
    } else if (model.update.status === 'offline') {
      statusBox.textContent = 'Keine Verbindung';
    } else if (model.update.status === 'available') {
      const availTitle = document.createElement('p');
      availTitle.className = 'update-available-title';
      availTitle.textContent = `Version ${model.update.availableVersion ?? ''} verfügbar`;
      statusBox.appendChild(availTitle);

      if (model.update.availableNotes.length > 0) {
        const notesList = document.createElement('ul');
        notesList.className = 'release-notes-list';
        for (const note of model.update.availableNotes) {
          const li = document.createElement('li');
          li.textContent = note;
          notesList.appendChild(li);
        }
        statusBox.appendChild(notesList);
      }

      const applyBtn = makeButton(
        'Jetzt aktualisieren',
        'btn btn-primary',
        callbacks.onApplyUpdate,
        'btn-apply-update',
      );
      statusBox.appendChild(applyBtn);
    }

    const checkBtn = makeButton(
      'Nach Updates suchen',
      'btn btn-secondary',
      callbacks.onCheckUpdates,
      'btn-check-updates',
    );
    checkBtn.disabled = model.update.status === 'checking';

    updateSection.append(updateHeading, versionLine, statusBox, checkBtn);
    body.appendChild(updateSection);

    // Statistics section
    const statsSection = document.createElement('section');
    statsSection.className = 'menu-section';
    const statsHeading = document.createElement('h3');
    statsHeading.textContent = `Statistik (Stufe ${model.level}, höchste: ${model.highestLevel})`;

    const table = document.createElement('table');
    table.className = 'stats-table';
    table.innerHTML =
      '<thead><tr><th>Stufe</th><th>Gespielt</th><th>Gewonnen</th><th>Bestzeit</th></tr></thead>';
    const tbody = document.createElement('tbody');

    for (const lvl of LEVELS) {
      const entry = model.stats[String(lvl.level)] ?? {
        played: 0,
        won: 0,
        bestTimeMs: null,
      };
      const tr = document.createElement('tr');
      if (lvl.level === model.level) {
        tr.className = 'is-current-level';
      }
      const tdName = document.createElement('td');
      tdName.textContent = `${lvl.level}. ${lvl.name}`;
      const tdPlayed = document.createElement('td');
      tdPlayed.textContent = String(entry.played);
      const tdWon = document.createElement('td');
      tdWon.textContent = String(entry.won);
      const tdBest = document.createElement('td');
      tdBest.textContent = entry.bestTimeMs !== null ? formatTime(entry.bestTimeMs) : '–';
      tr.append(tdName, tdPlayed, tdWon, tdBest);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    statsSection.append(statsHeading, table);
    body.appendChild(statsSection);

    // Danger zone: delete profile
    const dangerSection = document.createElement('section');
    dangerSection.className = 'menu-section menu-danger';
    const deleteBtn = makeButton(
      'Profil löschen',
      'btn btn-danger',
      callbacks.onRequestDeleteProfile,
      'btn-delete-profile',
    );
    dangerSection.appendChild(deleteBtn);
    body.appendChild(dangerSection);

    card.appendChild(body);
  };

  const renderConfirmGiveUp = (card: HTMLElement, model: DialogViewModel): void => {
    const title = document.createElement('h2');
    title.id = 'dialog-title';
    title.textContent = 'Runde aufgeben?';

    const desc = document.createElement('p');
    desc.className = 'dialog-message';
    desc.textContent = `Möchtest du Stufe ${model.level} (${model.levelName}) wirklich aufgeben? Das Spiel wird als verloren gewertet.`;

    const actions = document.createElement('div');
    actions.className = 'dialog-actions';
    actions.append(
      makeButton('Abbrechen', 'btn btn-secondary', callbacks.onClose, 'btn-cancel-give-up'),
      makeButton('Aufgeben', 'btn btn-danger', callbacks.onConfirmGiveUp, 'btn-confirm-give-up'),
    );

    card.append(title, desc, actions);
  };

  const renderConfirmDeleteProfile = (card: HTMLElement): void => {
    const title = document.createElement('h2');
    title.id = 'dialog-title';
    title.textContent = 'Profil wirklich löschen?';

    const desc = document.createElement('p');
    desc.className = 'dialog-message';
    desc.textContent =
      'Deine erreichte Stufe, die gesamte Statistik und das laufende Spiel gehen unwiderruflich verloren. Danach beginnt ein neues Profil auf Stufe 1.';

    const actions = document.createElement('div');
    actions.className = 'dialog-actions';
    actions.append(
      makeButton(
        'Abbrechen',
        'btn btn-secondary',
        callbacks.onClose,
        'btn-cancel-delete-profile',
      ),
      makeButton(
        'Profil löschen',
        'btn btn-danger',
        callbacks.onConfirmDeleteProfile,
        'btn-confirm-delete-profile',
      ),
    );

    card.append(title, desc, actions);
  };

  const renderStuck = (card: HTMLElement, model: DialogViewModel): void => {
    const title = document.createElement('h2');
    title.id = 'dialog-title';
    title.textContent = 'Kein Zug mehr möglich';

    const desc = document.createElement('p');
    desc.className = 'dialog-message';
    desc.textContent =
      'Es gibt kein freies passendes Paar mehr. Du kannst eine verfügbare Hilfe nutzen oder aufgeben.';

    const actions = document.createElement('div');
    actions.className = 'dialog-actions dialog-actions-stack';

    if (model.canShuffle) {
      actions.appendChild(
        makeButton(
          `Mischen (${model.shufflesLeft})`,
          'btn btn-primary',
          callbacks.onStuckShuffle,
          'btn-stuck-shuffle',
        ),
      );
    }
    if (model.canUndo) {
      actions.appendChild(
        makeButton(
          `Zurück (${model.undosLeft})`,
          model.canShuffle ? 'btn btn-secondary' : 'btn btn-primary',
          callbacks.onStuckUndo,
          'btn-stuck-undo',
        ),
      );
    }
    actions.appendChild(
      makeButton('Aufgeben', 'btn btn-danger', callbacks.onStuckGiveUp, 'btn-stuck-give-up'),
    );

    card.append(title, desc, actions);
  };

  const renderWon = (card: HTMLElement, model: DialogViewModel): void => {
    const isFinal = model.level >= MAX_LEVEL;
    const title = document.createElement('h2');
    title.id = 'dialog-title';
    title.textContent = isFinal
      ? 'Herzlichen Glückwunsch!'
      : `Stufe ${model.level} gewonnen!`;

    const desc = document.createElement('p');
    desc.className = 'dialog-message';
    const timeStr = formatTime(model.elapsedMs);
    desc.textContent = isFinal
      ? `Du hast den ${model.levelName} (Stufe 8) in ${timeStr} gemeistert und alle Stufen abgeschlossen!`
      : `Stufe ${model.level} (${model.levelName}) in ${timeStr} abgeschlossen.${model.isNewBestTime ? ' Neue Bestzeit!' : ''}`;

    const actions = document.createElement('div');
    actions.className = 'dialog-actions dialog-actions-stack';

    if (!isFinal) {
      actions.appendChild(
        makeButton(
          `Weiter zu Stufe ${model.level + 1}`,
          'btn btn-primary',
          callbacks.onNextLevel,
          'btn-next-level',
        ),
      );
      actions.appendChild(
        makeButton(
          `Stufe ${model.level} nochmal`,
          'btn btn-secondary',
          callbacks.onRetryLevel,
          'btn-retry-level',
        ),
      );
    } else {
      actions.appendChild(
        makeButton(
          'Stufe 8 nochmal',
          'btn btn-primary',
          callbacks.onRetryLevel,
          'btn-retry-level',
        ),
      );
    }

    card.append(title, desc, actions);
  };

  const renderLost = (card: HTMLElement, model: DialogViewModel): void => {
    const title = document.createElement('h2');
    title.id = 'dialog-title';
    title.textContent = `Stufe ${model.level} nicht geschafft`;

    const desc = document.createElement('p');
    desc.className = 'dialog-message';
    desc.textContent = `Auf Stufe ${model.level} (${model.levelName}) war kein Sieg mehr möglich. Ein neues Brett wartet auf dich.`;

    const actions = document.createElement('div');
    actions.className = 'dialog-actions dialog-actions-stack';

    actions.appendChild(
      makeButton(
        `Stufe ${model.level} nochmal`,
        'btn btn-primary',
        callbacks.onRetryLevel,
        'btn-retry-level',
      ),
    );

    if (model.level > 1) {
      actions.appendChild(
        makeButton(
          'Eine Stufe runter',
          'btn btn-secondary',
          callbacks.onPreviousLevel,
          'btn-previous-level',
        ),
      );
    }

    card.append(title, desc, actions);
  };

  const render = (model: DialogViewModel): void => {
    const prevKind = currentKind;
    currentKind = model.kind;

    if (model.kind === 'none') {
      backdrop.hidden = true;
      backdrop.replaceChildren();
      return;
    }

    backdrop.hidden = false;
    backdrop.replaceChildren();

    const card = document.createElement('div');
    card.className = `dialog-card dialog-${model.kind}`;
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'dialog-title');
    card.dataset.testid = `dialog-${model.kind}`;

    switch (model.kind) {
      case 'menu':
        renderMenu(card, model);
        break;
      case 'confirm-give-up':
        renderConfirmGiveUp(card, model);
        break;
      case 'confirm-delete-profile':
        renderConfirmDeleteProfile(card);
        break;
      case 'stuck':
        renderStuck(card, model);
        break;
      case 'won':
        renderWon(card, model);
        break;
      case 'lost':
        renderLost(card, model);
        break;
    }

    backdrop.appendChild(card);

    if (prevKind !== model.kind) {
      const focusTarget =
        card.querySelector<HTMLElement>('.btn-primary:not(:disabled)') ??
        card.querySelector<HTMLElement>('button:not(:disabled)');
      focusTarget?.focus();
    }
  };

  return { render, isClosable };
}
