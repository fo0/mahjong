export interface ToastController {
  show(message: string, durationMs?: number): void;
  hide(): void;
}

export function createToast(parent: HTMLElement): ToastController {
  const container = document.createElement('div');
  container.className = 'toast-container';
  container.setAttribute('role', 'status');
  container.setAttribute('aria-live', 'polite');
  container.setAttribute('aria-atomic', 'true');
  container.hidden = true;

  const textEl = document.createElement('span');
  textEl.className = 'toast-text';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Hinweis schließen');
  closeBtn.textContent = '×';

  container.append(textEl, closeBtn);
  parent.appendChild(container);

  let timerId: number | null = null;

  const hide = (): void => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    container.hidden = true;
    textEl.textContent = '';
  };

  closeBtn.addEventListener('click', hide);

  const show = (message: string, durationMs = 5500): void => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    textEl.textContent = message;
    container.hidden = false;
    if (durationMs > 0) {
      timerId = window.setTimeout(hide, durationMs);
    }
  };

  return { show, hide };
}
