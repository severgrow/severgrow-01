// FOCUS FOLLOWS THE PLAYER FROM SCREEN TO SCREEN (keyboard pass, 2026-12-20; the desktop keyboard is
// `desk-keys.ts`). Found by walking the game with the keyboard alone: Enter on PLAY opened PLAY and
// left focus on the page body, so a second Enter did nothing, and Esc came back to the menu with
// focus on nothing at all.
//   - A screen opened with Enter or Space hands focus to its main key, so Enter, Enter, Enter walks
//     straight into a game.
//   - Going back (Esc, or Enter on a back key) returns focus to the key that opened the screen just
//     left.
//   - A mouse or a finger is never given a ring it did not ask for; a screen that places focus
//     itself (the Planet) keeps it; a match keeps the keyboard for the match.
// What is watched is each screen's own `hidden` mark and nothing else: the callback runs when a
// screen comes up, never during play. Screens added to the page later join at the next key press.
// Cost: two listeners and that one observer; no timer, no frame.
import { shownOnScreen } from '../platform/back-closes-sheet.js';
import { keysOn, mainKey, pressable, typingNow } from './desk-keys.js';

type KeyLike = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean };

/** How long a key press stays the cause of a screen change (a hub that waits for the network). */
export const KEY_INTENT_MS = 2000;

/** A key press that can change the screen: Enter or Space on a key, and Esc. Enter and Space typed
 *  into a field are text, not a press. */
export const keyIntent = (e: KeyLike, typing: boolean): boolean =>
  !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'Escape' || (!typing && (e.key === 'Enter' || e.key === ' ')));

/**
 * Where focus goes when another screen has come up.
 *   - `byKey`: a key press caused it (a mouse or a finger is never given a ring it did not ask for);
 *   - `inMatch`: a match is on screen (its keys are played from the page, focus on nothing);
 *   - `lost`: focus is on nothing the player can see (a screen that placed focus itself keeps it);
 *   - `back`: the key that opened the screen just left is on screen again.
 */
export const focusAfterScreen = (s: { byKey: boolean; inMatch: boolean; lost: boolean; back: boolean }): 'opener' | 'main' | null =>
  !s.byKey || s.inMatch || !s.lost ? null : s.back ? 'opener' : 'main';

/**
 * Which screen has come up, from one batch of `hidden` changes. Usually it is the screen whose mark
 * was lifted. A screen re-opened while it was still folding away never had its mark set, so nothing
 * lifts (Esc, then Enter a tenth of a second later): then it is the screen left on show, which is
 * the same one as before whenever the batch was only a finished fold.
 */
export const arrivedScreen = <T>(lifted: readonly T[], onShow: readonly T[]): T | null => lifted.at(-1) ?? onShow.at(-1) ?? null;

export type ScreenFocusHooks = {
  /** A match (or its result) is on screen. */
  inMatch(): boolean;
};

export const mountScreenFocus = (hooks: ScreenFocusHooks): void => {
  let intent: number | null = null;
  let screenNow: Element | null = [...document.querySelectorAll('section.screen')].filter(shownOnScreen).at(-1) ?? null;
  const openers = new WeakMap<Element, HTMLElement>();
  const arrivals = new MutationObserver((records) => {
    const lifted = records.map((r) => r.target as HTMLElement).filter((el) => !el.hidden);
    // A screen on its way out is inert (`exitSurface`), so `shownOnScreen` leaves it out.
    const arrived = arrivedScreen(lifted, lifted.length ? [] : [...document.querySelectorAll<HTMLElement>('section.screen')].filter(shownOnScreen));
    if (!arrived || arrived === screenNow) return;
    const left = screenNow;
    screenNow = arrived;
    const byKey = intent !== null && performance.now() - intent <= KEY_INTENT_MS;
    intent = null;
    // The browser has not yet taken focus off the key that was pressed: it is still the opener.
    const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    const known = left ? openers.get(left) : undefined;
    const back = byKey && !!known && pressable(known);
    if (left) openers.delete(left);
    if (!back && active && left?.contains(active)) openers.set(arrived, active);
    const move = focusAfterScreen({ byKey, inMatch: hooks.inMatch(), lost: !active || !shownOnScreen(active), back });
    if (move === 'opener') known!.focus();
    else if (move === 'main') mainKey(keysOn(arrived))?.focus();
  });
  const watchScreens = (): void => {
    for (const s of document.querySelectorAll('section.screen')) arrivals.observe(s, { attributes: true, attributeFilter: ['hidden'] });
  };
  watchScreens();
  window.addEventListener('keydown', (e) => {
    intent = !e.isComposing && keyIntent(e, typingNow()) ? performance.now() : null;
    if (intent !== null) watchScreens();
  }, true);
  window.addEventListener('pointerdown', () => { intent = null; }, { capture: true, passive: true });
};
