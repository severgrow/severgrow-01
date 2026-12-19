import helpCss from './help.css?inline';
import { BACK_CLOSES } from '../platform/back-closes-sheet.js';

/** Futa04 teaching lives behind one readable disclosure, never over playable hexes.
 * Move the original nodes so their game-owned content, dismissal and coach actions stay intact.
 */
export const HELP_SHEET_ID = 'sheet-futa04-help';

type HelpKind = 'tip' | 'coach';
type HelpHooks = { sheet: (id: string | null) => void; onBulb?: () => void };

/**
 * A match mode may borrow this key for its match (PACT, owner 2026-12-19: "Exchange bulb with pact
 * logo"): its own face in the bulb's place, its own spoken name and its own press. The key keeps its
 * seat, size, frame, focus and keyboard key; `lend(null)` gives the bulb back.
 */
export type KeyLoan = {
  readonly face: HTMLElement;
  readonly label: () => string;
  readonly press: () => void;
  /** The id of what the key opens (aria-controls). */
  readonly controls: string;
};

export const mountHelp = (hooks: HelpHooks) => {
  const slot = document.getElementById('futa04-help-slot');
  const coach = document.getElementById('coach');
  const firstTip = document.getElementById('first-tip');
  if (!slot || !coach || !firstTip) throw new Error('Futa04 help requires its rail and original teaching panels');

  const style = document.createElement('style');
  style.id = 'futa04-help-style';
  style.textContent = helpCss;
  document.head.append(style);

  const trigger = document.createElement('button');
  trigger.id = 'futa04-help-button';
  trigger.className = 'hand-slot futa04-help-button';
  trigger.type = 'button';
  trigger.hidden = true;
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', HELP_SHEET_ID);
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-label', 'Tips');
  trigger.title = 'Tips';
  // Keep the existing controls and handlers; only their Futa04 presentation moves.
  const actions = document.createElement('div');
  actions.id = 'futa04-actions';
  actions.setAttribute('role', 'group');
  actions.setAttribute('aria-label', 'Undo, hint and arrange cards');
  const undo = document.getElementById('tool-undo');
  const sort = document.getElementById('hand-sort');
  const table = document.querySelector('.dock > .table-row');
  if (!undo || !sort || !table) throw new Error('Futa04 hint requires the existing card controls');
  trigger.innerHTML = '<span class="i"><svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 2H9s0-1-1-2Z"/></svg></span>';
  actions.append(undo, trigger, sort);
  table.append(actions);
  const bulb = trigger.querySelector<HTMLElement>('.i')!;

  const dialog = document.createElement('section');
  dialog.id = HELP_SHEET_ID;
  dialog.className = 'sheet futa04-help-sheet';
  dialog.hidden = true;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'futa04-help-title');
  dialog.setAttribute(BACK_CLOSES, ''); // the phone's Back closes it like Escape
  const header = document.createElement('header');
  header.className = 'sheet-head';
  const title = document.createElement('h2');
  title.id = 'futa04-help-title';
  title.textContent = 'Game help';
  const close = document.createElement('button');
  close.className = 'icon-only';
  close.type = 'button';
  close.dataset.close = '';
  close.setAttribute('aria-label', 'Close help');
  close.textContent = '×';
  header.append(title, close);
  const body = document.createElement('div');
  body.className = 'sheet-body futa04-help-body';
  const tipPanel = document.createElement('div');
  tipPanel.className = 'futa04-help-panel futa04-help-tip';
  const coachPanel = document.createElement('div');
  coachPanel.className = 'futa04-help-panel futa04-help-coach';
  // The in-play tip lives in this sheet, as it always has. Keeping it in the dock made the
  // smart-cockpit layout suite fail in a way that was never explained, so it stays here: the
  // campaign's guided levels teach Fruit and Bloom in the top window instead (player/onboarding).
  tipPanel.append(firstTip);
  coachPanel.append(coach);
  body.append(tipPanel, coachPanel);
  dialog.append(header, body);
  document.body.append(dialog);

  // Discard only the previous overlay's presentation; retain the actual game-owned nodes.
  for (const panel of [coach, firstTip]) {
    panel.classList.remove('teaching-compact');
    for (const property of ['position', 'left', 'width', 'top', 'bottom']) panel.style.removeProperty(property);
  }
  coach.classList.add('futa04-help-content');
  firstTip.classList.add('futa04-help-content');

  let kind: HelpKind = 'coach';
  let blocked = true;
  let returnFocus: HTMLElement | null = null;
  let wasOpen = false;

  const available = (requested: HelpKind) => requested === 'tip' ? !firstTip.hidden : !coach.hidden;
  const showKind = () => {
    tipPanel.hidden = kind !== 'tip';
    coachPanel.hidden = kind !== 'coach';
    title.textContent = kind === 'tip' ? 'Learn to play' : 'Your hint';
    dialog.dataset.help = kind;
  };
  const restoreFocus = () => {
    if (document.querySelector('.sheet:not([hidden])')) {
      returnFocus = null;
      return;
    }
    if (returnFocus?.isConnected && returnFocus.getClientRects().length) returnFocus.focus();
    else if (!trigger.hidden && !trigger.disabled) trigger.focus();
    else document.getElementById('board')?.focus();
    returnFocus = null;
  };
  const closeHelp = () => {
    if (dialog.hidden) return;
    hooks.sheet(null);
    trigger.setAttribute('aria-expanded', 'false');
    wasOpen = false;
    restoreFocus();
  };
  const open = (requested: HelpKind = kind) => {
    if (!available(requested)) return;
    kind = requested;
    showKind();
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : trigger;
    hooks.sheet(HELP_SHEET_ID);
    trigger.setAttribute('aria-expanded', 'true');
    wasOpen = true;
  };
  let loan: KeyLoan | null = null;
  trigger.addEventListener('click', () => { if (!blocked) { if (loan) loan.press(); else if (hooks.onBulb) hooks.onBulb(); else open(); } });
  close.addEventListener('click', closeHelp);

  // Closing first lets the existing "Show me where" handler place its arrow on the board.
  // Acknowledgements still run the original persistence and coach-state handlers afterwards.
  for (const id of ['coach-show', 'coach-summary-ok', 'first-tip-ok']) {
    document.getElementById(id)?.addEventListener('click', closeHelp, { capture: true });
  }

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeHelp();
      return;
    }
    if (event.key !== 'Tab') return;
    const controls = [...dialog.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')]
      .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && !!element.getClientRects().length);
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !dialog.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  });

  // The existing scrim and keyboard sheet hooks also close this sheet. Observe only visibility,
  // so text updates never open it or steal focus from a move.
  const observer = new MutationObserver(() => {
    trigger.setAttribute('aria-expanded', String(!dialog.hidden));
    if (wasOpen && dialog.hidden) {
      wasOpen = false;
      restoreFocus();
    }
  });
  observer.observe(dialog, { attributes: true, attributeFilter: ['hidden'] });

  /** Lend the key to a match mode, or (`null`) take it back; returns the key itself. */
  const lend = (next: KeyLoan | null): HTMLButtonElement => {
    if (next === loan) return trigger;
    loan?.face.remove();
    loan = next;
    bulb.hidden = !!loan;
    if (loan) {
      trigger.append(loan.face);
      trigger.setAttribute('aria-controls', loan.controls);
      trigger.title = 'PACT';
      trigger.setAttribute('aria-label', loan.label());
    } else {
      trigger.setAttribute('aria-controls', HELP_SHEET_ID);
      if (hooks.onBulb) {
        trigger.title = 'Match Intel';
        trigger.setAttribute('aria-label', 'Match Intel: what went on the Throw pile, and match facts');
      }
    }
    trigger.setAttribute('aria-expanded', 'false');
    return trigger;
  };

  return {
    open,
    lend,
    update({ blocked: nextBlocked }: { blocked: boolean }) {
      blocked = nextBlocked;
      const hasTip = !firstTip.hidden;
      const hasCoach = !coach.hidden;
      // Smart cockpit keeps this physical control in place even when help is unavailable.
      trigger.hidden = false;
      trigger.disabled = blocked || (!loan && !hooks.onBulb && !hasTip && !hasCoach);
      slot.closest<HTMLElement>('#futa04-information-rail')?.setAttribute('data-help', trigger.hidden ? 'off' : 'on');
      if (dialog.hidden) kind = hasCoach ? 'coach' : 'tip';
      const tipTitle = document.getElementById('first-tip-title')?.textContent?.trim() || 'Game help';
      const progress = document.getElementById('coach-step');
      const step = progress?.textContent?.trim().replace(/^Tip\s+/i, '') || '';
      if (step && progress) progress.textContent = `Tip ${step}`;
      if (loan) {
        trigger.title = 'PACT';
        trigger.setAttribute('aria-label', loan.label());
      } else if (hooks.onBulb) {
        trigger.title = 'Match Intel';
        trigger.setAttribute('aria-label','Match Intel: what went on the Throw pile, and match facts');
      } else if (hasTip && !hasCoach) {
        const topic = /bloom/i.test(tipTitle) ? 'Bloom' : tipTitle;
        trigger.title = `Learn: ${topic}`;
        trigger.setAttribute('aria-label', `Learn: ${tipTitle}. Open the full explanation.`);
      } else {
        trigger.title = 'Hint';
        trigger.setAttribute('aria-label', step ? `Hint. Tip ${step}. Open the suggestion and explanation.` : 'Hint. Open your coach summary.');
      }
      if (!dialog.hidden) {
        // An opponent action or game ending may invalidate advice while a sheet is open.
        // Never retain a stale move as an actionable hint.
        if (!available(kind)) closeHelp();
        else showKind();
      }
    },
  };
};
