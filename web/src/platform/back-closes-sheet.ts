// THE PHONE'S BACK CLOSES THE OPEN SHEET (owner, 2026-12-04: "yeah"). Before, the Back gesture on a
// phone (Android's Back, Safari's edge swipe) left the game even while a sheet was open on top of
// it. Now, while a sheet that can be closed is open, the page holds ONE extra history entry (a
// "guard", same address). Back lands on the entry below it, and the sheet closes exactly as the
// Escape key closes it. With nothing open there is no guard: Back leaves as it always did.
//
// Which sheets: only the ones marked `data-back-closes` (opt-in, so a dialog that must be answered,
// such as a new account's name, or the finish card itself, keeps today's Back). A sheet the Escape
// key does not close (it refused) is not asked again, and is not guarded again until it closes:
// Back is never trapped.
//
// A sheet that opened by itself (a link to #privacy, at load) is guarded from the player's first
// touch: before it, a browser would skip the guard and Back would jump past the game (Chrome's
// rule for history entries added without a tap), so until then Back keeps today's behaviour.
//
// THE MODULE NEVER MOVES HISTORY BY ITSELF (release gate, 2026-12-04). It first stepped back to drop
// its guard when a sheet closed by its own key; a page load starting in that moment (a link out, a
// test's next page) was cancelled, and after a reload on the guard the step loaded the page again.
// Now a guard left behind simply stays: the next sheet reuses it, and a Back on it finishes the
// player's Back (one press still leaves, from the address the player last saw, so a #hash sheet does
// not re-open). The only history moves are the guard's push after a tap and that finishing step,
// both answers to the player.
//
// Cost: nothing runs at rest or during play. Two one-shot timers after a tap, a key or a focus
// move, and one query of the marked sheets when they fire.

/** The opt-in marker. Present on a sheet that Back may close. */
export const BACK_CLOSES = 'data-back-closes';
/** The key the guard entry carries in `history.state`, beside whatever the entry below held. */
export const BACK_STATE_KEY = 'futasakuBack';
/** A tap's sheet may still be arriving (150ms) or leaving (100ms): look again after this. */
export const BACK_SETTLE_MS = 350;

export type PopKind = 'guard' | 'other';

export interface BackEnv {
  readonly history: {
    readonly state: unknown;
    pushState(state: unknown, unused: string, url?: string | null): void;
    replaceState(state: unknown, unused: string, url?: string | null): void;
    back(): void;
  };
  readonly location: { readonly href: string };
  /** Listen on the window (`popstate`, `pageshow`) or the document (input and focus, capturing). */
  on(where: 'window' | 'document', type: string, listener: (event: Event) => void): void;
  later(fn: () => void, ms: number): void;
  /** The open sheets Back may close, in page order (a later one sits on top). */
  sheets(): Element[];
  /** The element that holds the keyboard focus. */
  focused(): Element | null;
  /** Ask a sheet to close the way the Escape key asks it. */
  escape(target: Element): void;
  /** The player has just tapped or typed. Browsers skip (Chrome) a history entry a page adds
   *  without that, and then Back jumps past the game itself, so the guard waits for a touch. */
  touched(): boolean;
}

export interface BackClosesSheet {
  /** Look now: guard an open sheet, or drop the guard when the last one closed. */
  sync(): void;
  /** Whether a `popstate` was this module's own (Back leaving its guard: closing a sheet, or a guard
   *  left behind). Anything else that reacts to Back (the tutorial) must ignore those. */
  ownsPop(event: Event): boolean;
}

const isGuard = (state: unknown): boolean =>
  !!state && typeof state === 'object' && (state as Record<string, unknown>)[BACK_STATE_KEY] === true;

const guardState = (below: unknown): Record<string, unknown> =>
  below && typeof below === 'object' ? { ...(below as Record<string, unknown>), [BACK_STATE_KEY]: true } : { [BACK_STATE_KEY]: true };

/** Visible on screen: connected, no hidden or inert ancestor, and laid out. */
export const shownOnScreen = (el: Element): boolean =>
  el.isConnected && !el.closest('[hidden],[inert]') && el.getClientRects().length > 0;

const browserEnv = (): BackEnv => ({
  history: window.history,
  location: window.location,
  on: (where, type, listener) => (where === 'window' ? window : document).addEventListener(type, listener, where === 'document'),
  later: (fn, ms) => { window.setTimeout(fn, ms); },
  sheets: () => [...document.querySelectorAll(`[${BACK_CLOSES}]`)].filter(shownOnScreen),
  focused: () => document.activeElement,
  escape: (target) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true, composed: true }));
  },
  touched: () => {
    const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
    return !activation || activation.isActive;
  },
});

export const mountBackClosesSheet = (env: BackEnv = browserEnv()): BackClosesSheet => {
  /** Our guard is the current history entry (as far as we last saw). */
  let guarded = false;
  /** The address the guard entry last had (a sheet may change it as it closes, e.g. clearing #privacy). */
  let guardAt: string | null = null;
  /** Sheets Back already asked to close: leaving, or refused. Not guarded again until they close. */
  const asked = new Set<Element>();
  const kinds = new WeakMap<Event, PopKind>();

  const classify = (event: Event): PopKind => {
    let kind = kinds.get(event);
    if (!kind) {
      kind = guarded ? 'guard' : 'other';
      kinds.set(event, kind);
    }
    return kind;
  };

  const sync = (): void => {
    const open = env.sheets();
    for (const sheet of [...asked]) if (!open.includes(sheet)) asked.delete(sheet);
    const wanted = open.some((sheet) => !asked.has(sheet));
    // Something else pushed an entry over our guard (the tutorial does): it is not current any more.
    guarded = guarded && isGuard(env.history.state);
    try {
      if (wanted && !guarded && env.touched()) {
        env.history.pushState(guardState(env.history.state), '', env.location.href);
        guarded = true;
      }
    } catch { /* history refused (a sandboxed frame): Back simply keeps today's behaviour */ }
    // A guard with nothing open stays where it is (see the top of this file).
    if (guarded) guardAt = env.location.href;
  };

  let soon = false;
  let settling = false;
  const schedule = (): void => {
    if (!soon) {
      soon = true;
      env.later(() => { soon = false; sync(); }, 0);
    }
    if (!settling) {
      settling = true;
      env.later(() => { settling = false; sync(); }, BACK_SETTLE_MS);
    }
  };

  const topOf = (open: Element[]): Element | null => {
    const focus = env.focused();
    return open.find((sheet) => !!focus && sheet.contains(focus)) ?? open.at(-1) ?? null;
  };

  env.on('window', 'popstate', (event) => {
    const kind = classify(event);
    const left = guardAt;
    guarded = isGuard(env.history.state);
    if (kind === 'guard') {
      const top = topOf(env.sheets().filter((sheet) => !asked.has(sheet)));
      if (top) {
        asked.add(top);
        const focus = env.focused();
        env.escape(focus && top.contains(focus) ? focus : top);
      } else {
        // A guard left behind (its sheet closed by its own key): finish the player's Back. Keep the
        // address they last saw, so a #hash the sheet cleared does not open it again on the way.
        try {
          if (left && env.location.href !== left) env.history.replaceState(env.history.state, '', left);
          env.history.back();
        } catch { /* nothing more to do */ }
        return;
      }
    }
    schedule();
  });
  // A reload or the back/forward cache: the page may start on a guard it left; look again.
  env.on('window', 'pageshow', () => { guarded = isGuard(env.history.state); schedule(); });
  for (const type of ['click', 'keydown', 'focusin', 'focusout']) env.on('document', type, schedule);

  return { sync, ownsPop: (event) => classify(event) !== 'other' };
};
