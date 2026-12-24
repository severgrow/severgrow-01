// THE ANDROID BACK BUTTON INSIDE THE APP (owner, 2026-12-15: "do all" to "Back closes windows first
// and only leaves the game from the main menu").
//
// On the website the phone's Back is the browser's: it walks the page history, and
// back-closes-sheet.ts keeps one history entry under an open window so Back closes it. Inside the
// Android app there is no browser: the button reaches the page through Capacitor's App plugin
// (`backButton`), and once the page listens the app no longer acts on it by itself. So the page
// decides, in this order:
//   1. An open window or a lesson with its page-history step: step back, exactly as a browser's Back
//      would, so the website's own rules apply unchanged. A step whose window or lesson is gone (it was
//      left by its own key) is dead: following it looked like a Back that did nothing (2026-12-24).
//   2. An open window that Back may close (`data-back-closes`), with no entry under it: close it
//      the way Escape closes it.
//   3. The screen's own back key, when the player could tap it (on screen, not covered).
//   4. In a match: open the in-game menu. Back never throws a match away.
//   5. Nothing else (the main menu): leave, to the background, like any Android app at its root.
//
// Only the Android app mounts this. The iPhone has no Back button, and the website has no plugin.
// Cost: one listener; nothing runs until the button is pressed.
import { BACK_CLOSES, shownOnScreen } from './back-closes-sheet.js';
import { platformKind } from './platform.js';

export type AppBackAction = 'history' | 'sheet' | 'back-key' | 'match-menu' | 'leave';

export const appBackAction = (state: { canGoBack: boolean; openSheet: boolean; lesson: boolean; backKey: boolean; matchMenu: boolean }): AppBackAction =>
  state.canGoBack && (state.openSheet || state.lesson) ? 'history'
    : state.openSheet ? 'sheet'
      : state.backKey ? 'back-key'
        : state.matchMenu ? 'match-menu'
          : 'leave';

export interface AppBackEnv {
  /** Listen to the Back button. False when there is nothing to listen to (no App plugin). */
  listen(fn: (event: { canGoBack: boolean }) => void): boolean;
  historyBack(): void;
  /** The open window Back may close, topmost, or null. */
  openSheet(): Element | null;
  closeSheet(sheet: Element): void;
  /** A lesson is on screen: Back ends it. */
  lesson(): boolean;
  /** The screen's own back key the player could tap now, or null. */
  backKey(): HTMLElement | null;
  /** The in-game menu key, when a match is on screen and the key can be tapped, or null. */
  matchMenu(): HTMLElement | null;
  press(key: HTMLElement): void;
  leave(): void;
}

export const mountAppBack = (env: AppBackEnv | null = androidEnv()): boolean =>
  !!env && env.listen(({ canGoBack }) => {
    const sheet = env.openSheet();
    const lesson = env.lesson();
    const key = sheet ? null : env.backKey();
    const menu = sheet || key ? null : env.matchMenu();
    switch (appBackAction({ canGoBack, openSheet: !!sheet, lesson, backKey: !!key, matchMenu: !!menu })) {
      case 'history': return env.historyBack();
      case 'sheet': return env.closeSheet(sheet!);
      case 'back-key': return env.press(key!);
      case 'match-menu': return env.press(menu!);
      case 'leave': return env.leave();
    }
  });

type AppPlugin = {
  addListener?: (event: 'backButton', fn: (event: { canGoBack: boolean }) => void) => unknown;
  minimizeApp?: () => Promise<void>;
  exitApp?: () => Promise<void>;
};

/** The player could tap it: on screen, and the topmost thing at its middle. */
const tappable = (el: Element): boolean => {
  if (!shownOnScreen(el)) return false;
  const box = el.getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return !!hit && (hit === el || el.contains(hit));
};

/** The screen's back keys: an icon key showing the back arrow, or the finish card's Back to menu. */
const BACK_KEYS = 'button:has(> [data-icon="back"]), #go-menu';

/** The screen's own back key the player could tap now, topmost, or null. One rule for Back: the
 *  Android button and the desktop's Esc (app/desk-keys.ts) both press this key. */
export const screenBackKey = (): HTMLElement | null => [...document.querySelectorAll<HTMLElement>(BACK_KEYS)].filter(tappable).at(-1) ?? null;

const androidEnv = (scope: typeof globalThis = globalThis): AppBackEnv | null => {
  if (platformKind(scope) !== 'android') return null;
  const app = (scope as { Capacitor?: { Plugins?: { App?: AppPlugin } } }).Capacitor?.Plugins?.App;
  if (!app?.addListener) return null;
  return {
    listen: (fn) => { app.addListener!('backButton', fn); return true; },
    historyBack: () => history.back(),
    openSheet: () => [...document.querySelectorAll(`[${BACK_CLOSES}]`)].filter(shownOnScreen).at(-1) ?? null,
    closeSheet: (sheet) => {
      const focus = document.activeElement;
      (focus && sheet.contains(focus) ? focus : sheet).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true, composed: true }));
    },
    lesson: () => document.documentElement.classList.contains('futa04-tutorial') && !document.getElementById('game')?.hidden,
    backKey: screenBackKey,
    matchMenu: () => {
      const key = document.getElementById('hud-menu');
      return key && !document.getElementById('game')?.hidden && tappable(key) ? key : null;
    },
    press: (key) => key.click(),
    leave: () => { void (app.minimizeApp ?? app.exitApp)?.call(app); },
  };
};
