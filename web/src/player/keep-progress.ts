// Quiet optional "Keep your progress" for guests (owner, 2026-11-08).
//
// At most once: after a campaign level clear or a first claim. Dismissible. Never over a Blitz
// decision or the victory / Seeds card. Not a modal — a small dark-glass line with Sign in / Not now.
import type { KeyValue } from '../../../server/src/client.js';
import { ACCOUNT } from '../../../src/strings.js';
import { enterSurface, interfaceMotionAllowed } from '../ui/interface-motion.js';
import css from './keep-progress.css?inline';
import { BACK_CLOSES } from '../platform/back-closes-sheet.js';

export const KEEP_PROGRESS_KEY = 'severgrow.account.keep-progress.v1';

export type KeepProgressMemory = {
  dismissed: boolean;
  /** Already shown once on this device (even if not dismissed). */
  offered: boolean;
};

export type KeepProgressReason = 'level-clear' | 'first-claim';

/**
 * NOT OVER A FIRST WIN. The offer used to come with the very first level cleared, about half a minute
 * after a new player arrived: a dark sign-in window over the first thing they had ever won, with
 * nothing yet worth keeping (the new player's walk, 2026-12-22). The ten lessons now belong to the
 * game, and lesson 10's card to the Planet it introduces; the offer waits for the first level after.
 */
export const clearWorthKeeping = (level: number): boolean => level > 10;

export const parseKeepProgressMemory = (raw: string | null): KeepProgressMemory => {
  try {
    const parsed = raw ? JSON.parse(raw) as Partial<KeepProgressMemory> : null;
    if (!parsed || typeof parsed !== 'object') return { dismissed: false, offered: false };
    return {
      dismissed: parsed.dismissed === true,
      offered: parsed.offered === true,
    };
  } catch {
    return { dismissed: false, offered: false };
  }
};

export const keepProgressDecision = (input: {
  kind: 'guest' | 'account' | null;
  memory: KeepProgressMemory;
  reason: KeepProgressReason;
  covered: boolean;
}): { offer: boolean; memory: KeepProgressMemory } => {
  if (input.kind !== 'guest') return { offer: false, memory: input.memory };
  if (input.memory.dismissed || input.memory.offered) return { offer: false, memory: input.memory };
  if (input.covered) return { offer: false, memory: input.memory };
  if (input.reason !== 'level-clear' && input.reason !== 'first-claim') {
    return { offer: false, memory: input.memory };
  }
  return { offer: true, memory: { dismissed: false, offered: true } };
};

export const KEEP_PROGRESS_CSS = css;

export type KeepProgressHooks = {
  storage: () => KeyValue | null;
  /** guest / account / signed-out */
  kind: () => 'guest' | 'account' | null;
  /** Blitz decision or victory / Seeds card is up. */
  covered: () => boolean;
  /** Open the existing sign-in flow (Google or email). */
  onSignIn: () => void;
  reduceMotion?: () => boolean;
  /** False when this build has no sign-in key (then nothing is offered). Omitted: assume it has. */
  canSignIn?: () => boolean;
};

export type KeepProgressController = {
  /** A level clear or first claim just happened. */
  note(reason: KeepProgressReason): void;
  /** Victory / Blitz cover went away — retry a held offer. */
  release(): void;
  dispose(): void;
};

const writeMemory = (storage: KeyValue | null, memory: KeepProgressMemory): void => {
  if (!storage) return;
  try {
    storage.set(KEEP_PROGRESS_KEY, JSON.stringify(memory));
  } catch {
    /* full / blocked store: offer rules still apply in-session */
  }
};

/**
 * Mount the quiet keep-progress line. Own root; CSS scoped under `#keep-progress`.
 */
export const mountKeepProgress = (hooks: KeepProgressHooks): KeepProgressController => {
  if (typeof document === 'undefined') {
    return { note() {}, release() {}, dispose() {} };
  }
  let style = document.getElementById('keep-progress-css') as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = 'keep-progress-css';
    style.textContent = KEEP_PROGRESS_CSS;
    document.head.append(style);
  }

  const root = document.createElement('div');
  root.id = 'keep-progress';
  root.hidden = true;
  // A dialog over the finished game (owner, 2026-11-08), named by its title.
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', ACCOUNT.keepProgressTitle);
  root.setAttribute(BACK_CLOSES, ''); // the phone's Back answers "not now", like Escape
  const title = document.createElement('strong');
  title.className = 'keep-progress-title';
  title.textContent = ACCOUNT.keepProgressTitle;
  const body = document.createElement('span');
  body.className = 'keep-progress-body';
  body.textContent = ACCOUNT.keepProgressBody;
  const actions = document.createElement('div');
  actions.className = 'keep-progress-actions';
  const yes = document.createElement('button');
  yes.type = 'button';
  yes.className = 'btn primary';
  yes.textContent = ACCOUNT.keepProgressYes;
  const no = document.createElement('button');
  no.type = 'button';
  no.className = 'btn';
  no.textContent = ACCOUNT.keepProgressDismiss;
  actions.append(yes, no);
  const card = document.createElement('div');
  card.className = 'keep-progress-card';
  card.append(title, body, actions);
  root.append(card);
  document.body.append(root);

  let held: KeepProgressReason | null = null;
  let disposed = false;

  const motionStill = (): boolean => {
    if (hooks.reduceMotion) return hooks.reduceMotion();
    return !interfaceMotionAllowed();
  };

  const hide = (): void => {
    root.hidden = true;
  };

  const show = (): void => {
    root.dataset.motion = motionStill() ? 'still' : 'motion';
    root.hidden = false;
    // The same soft arrival as every other sheet (nothing under reduced motion).
    enterSurface(card);
    yes.focus();
  };

  const readMem = (): KeepProgressMemory => parseKeepProgressMemory(hooks.storage()?.get(KEEP_PROGRESS_KEY) ?? null);

  const consider = (reason: KeepProgressReason): void => {
    if (disposed) return;
    // A build with no sign-in key has nothing to offer: never show a Sign in that does nothing.
    if (hooks.canSignIn && !hooks.canSignIn()) return;
    if (hooks.covered()) {
      held = reason;
      return;
    }
    const decision = keepProgressDecision({
      kind: hooks.kind(),
      memory: readMem(),
      reason,
      covered: false,
    });
    writeMemory(hooks.storage(), decision.memory);
    if (decision.offer) show();
    held = null;
  };

  yes.addEventListener('click', () => {
    const memory = { ...readMem(), dismissed: true, offered: true };
    writeMemory(hooks.storage(), memory);
    hide();
    hooks.onSignIn();
  });
  no.addEventListener('click', () => {
    writeMemory(hooks.storage(), { dismissed: true, offered: true });
    hide();
  });
  // Escape puts it away like Not now.
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault(); // handled here: the match's Esc does not also open its menu
      no.click();
    }
  });

  return {
    note(reason) { consider(reason); },
    release() {
      if (held) consider(held);
    },
    dispose() {
      disposed = true;
      hide();
      root.remove();
    },
  };
};
