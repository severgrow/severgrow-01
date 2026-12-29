// THE DESKTOP KEYBOARD (Steam pass D3, 2026-12-16; docs/look/DESKTOP-STEAM.md). A match already plays
// from the keys (match-keys.ts, play-keys.ts). Everywhere else, until now, only Tab moved:
//   - Esc is Back on every screen. It closes the open window first (each window's own Esc), and
//     with none open it presses the screen's own back key: the same key the Android app's Back
//     button presses (platform/app-back.ts screenBackKey), so there is one rule for Back.
//   - The arrow keys move between the keys on screen by where they sit (left, right, up, down), in
//     the open window if there is one, else on the screen. Enter and Space press, as always.
//   - F toggles full screen (the same as the full-screen key, logic/app-window.ts).
// A field, a fader, a two-way selector and the planet keep their own arrows and letters. In a
// match the arrows stay the board's and Esc stays match-keys'. Tab stays inside an open window
// (tabWrap). Cost: three listeners; nothing runs until a key is pressed.
// Where focus lands when a key press changes the screen is `screen-focus.ts`.
import { canFullscreen, toggleFullscreen } from '../logic/app-window.js';
import { screenBackKey } from '../platform/app-back.js';
import { BACK_CLOSES, shownOnScreen } from '../platform/back-closes-sheet.js';

export type Dir = 'left' | 'right' | 'up' | 'down';
type Box = { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
type KeyLike = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean };

const ARROWS: Readonly<Record<string, Dir>> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

/** The direction an arrow key asks for, or null. Chords (Shift, Ctrl, Cmd, Alt) stay the browser's. */
export const arrowDir = (e: KeyLike & { shiftKey: boolean }): Dir | null =>
  e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ? null : ARROWS[e.key] ?? null;

/**
 * The key an arrow points at: the nearest box ahead in that direction, where a box in line (sharing
 * some of the same rows or columns) beats one off to the side. Returns its index, or -1 when there
 * is nothing further that way (no wrapping: the edge of a menu feels like an edge).
 */
export const nextInDirection = (from: Box, boxes: readonly Box[], dir: Dir): number => {
  const across = dir === 'left' || dir === 'right';
  const sign = dir === 'right' || dir === 'down' ? 1 : -1;
  let best = -1;
  let bestScore = Infinity;
  boxes.forEach((b, i) => {
    if (b === from || (b.left === from.left && b.top === from.top && b.right === from.right && b.bottom === from.bottom)) return;
    const ahead = across ? sign * (b.left + b.right - from.left - from.right) : sign * (b.top + b.bottom - from.top - from.bottom);
    if (ahead <= 1) return;
    const gap = across ? (sign > 0 ? b.left - from.right : from.left - b.right) : (sign > 0 ? b.top - from.bottom : from.top - b.bottom);
    const overlap = across ? Math.min(from.bottom, b.bottom) - Math.max(from.top, b.top) : Math.min(from.right, b.right) - Math.max(from.left, b.left);
    const score = Math.max(0, gap) + (overlap > 0 ? -overlap / 2 : -overlap * 3);
    if (score < bestScore) { bestScore = score; best = i; }
  });
  return best;
};

/** What the focused element is, enough to know whether it keeps the keys for itself. */
export type FocusDesc = { tagName: string; type: string; role: string | null; inGroup: boolean; editable: boolean };

const OWN_INPUTS = new Set(['checkbox', 'button', 'submit', 'reset', 'image']);
const OWN_ROLES = new Set(['slider', 'spinbutton', 'textbox', 'combobox', 'searchbox']);

/** A field, a fader, a selector's choice, a canvas (the planet) or editable text: its keys are its own. */
export const typingTarget = (t: FocusDesc): boolean =>
  t.editable || t.inGroup || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.tagName === 'CANVAS'
  || (t.tagName === 'INPUT' && !OWN_INPUTS.has(t.type)) || (t.role !== null && OWN_ROLES.has(t.role));

/** Esc presses the screen's back key only outside a match, with no window open when it was pressed,
 *  when no other listener took it, and not while typing. */
export const deskEscapeGoesBack = (s: { inMatch: boolean; layerOpen: boolean; handled: boolean; typing: boolean }): boolean =>
  !s.inMatch && !s.layerOpen && !s.handled && !s.typing;

/** What a window, a card or a list answering Esc changes: WHICH parts are hidden, open or expanded,
 *  and which windows and screens are shown. Taken when Esc is pressed and again once every listener
 *  has had it. (Not a page-wide watcher: two readings, only on Esc. Decoration that reacts to every
 *  key, such as the board's idle tip changing its class, changes none of these.)
 *  The parts themselves, not their count (found 2026-12-16): closing the Planet's challenge window
 *  hides it and shows the tile bar at once, so the count stays put while the page plainly answered. */
export type Scene = { readonly marks: readonly (readonly unknown[])[]; readonly shown: readonly unknown[] };

const sameParts = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((el, i) => el === b[i]);

/** Something on the page answered the key: another part is hidden, open or expanded, or another
 *  window or screen is up. */
export const sceneChanged = (a: Scene, b: Scene): boolean =>
  a.marks.length !== b.marks.length || a.marks.some((parts, i) => !sameParts(parts, b.marks[i] ?? []))
  || !sameParts(a.shown, b.shown);

/**
 * Tab inside an open modal window (D6 audit, 2026-12-16: with Settings open, Tab walked out onto the
 * home menu's keys behind it). Where focus goes when it would leave the window: past the last key back
 * to the first, before the first round to the last, and from outside the window (or from no key) in at
 * the first (the last with Shift). Null when the browser's own order inside the window is right.
 */
export const tabWrap = <T>(stops: readonly T[], active: T | null, inside: boolean, back: boolean): T | null => {
  if (!stops.length) return null;
  const first = stops[0]!;
  const last = stops[stops.length - 1]!;
  const at = active === null ? -1 : stops.indexOf(active);
  if (!inside || at < 0) return back ? last : first;
  if (back && at === 0) return last;
  if (!back && at === stops.length - 1) return first;
  return null;
};

export type DeskKeyAction = 'fullscreen';

/** The single-letter desktop keys (none collides with a match key, play-keys.ts). */
export const deskKeyAction = (e: KeyLike): DeskKeyAction | null =>
  e.ctrlKey || e.metaKey || e.altKey ? null : e.key === 'f' || e.key === 'F' ? 'fullscreen' : null;

const GROUPS = '[role="radiogroup"], [role="tablist"], [role="listbox"], [role="menu"], [role="grid"], [role="slider"]';
const describe = (el: Element): FocusDesc => ({
  tagName: el.tagName,
  type: (el as HTMLInputElement).type ?? '',
  role: el.getAttribute('role'),
  inGroup: !!el.parentElement?.closest(GROUPS),
  editable: (el as HTMLElement).isContentEditable === true,
});

/** The player is typing into a field (or playing a fader, a selector, the planet): its keys are its own. */
export const typingNow = (): boolean => {
  const focused = document.activeElement;
  return !!focused && focused !== document.body && typingTarget(describe(focused));
};

const LAYERS = `[${BACK_CLOSES}], [role="dialog"][aria-modal="true"]`;
const MODAL = '[role="dialog"][aria-modal="true"]';
const TABBABLE = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [tabindex], [contenteditable="true"]';

/** The keys Tab visits in a window, in the browser's order: shown, enabled, not taken out of the order. */
const tabStops = (root: Element): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) =>
  el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && !el.closest('[hidden], [inert]')
  && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
const KEYS = 'button, a[href], [role="button"], [role="switch"], input[type="checkbox"], summary, [tabindex="0"]';

const openLayer = (): Element | null => [...document.querySelectorAll(LAYERS)].filter(shownOnScreen).at(-1) ?? null;
const surface = (): Element | null => openLayer() ?? [...document.querySelectorAll('section.screen')].filter(shownOnScreen).at(-1) ?? null;

/** A key the player could press now: shown, enabled, and the topmost thing at its middle. */
export const pressable = (el: HTMLElement): boolean => {
  if ((el as HTMLButtonElement).disabled || el.closest('[hidden], [inert], [aria-hidden="true"]') || !el.getClientRects().length) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return false;
  const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
  return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
};

/** The keys on a surface the player could press now. */
export const keysOn = (root: Element): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(KEYS)].filter(pressable);
/** The key a surface offers first: its primary one, else the first the player could press. */
export const mainKey = (keys: readonly HTMLElement[]): HTMLElement | undefined => keys.find((k) => k.classList.contains('primary')) ?? keys[0];

const moveFocus = (dir: Dir): boolean => {
  const root = surface();
  if (!root) return false;
  const keys = keysOn(root);
  if (!keys.length) return false;
  const active = document.activeElement as HTMLElement | null;
  const at = active ? keys.indexOf(active) : -1;
  let next: HTMLElement | undefined;
  if (at < 0) next = mainKey(keys);
  else {
    const boxes = keys.map((k) => k.getBoundingClientRect());
    const i = nextInDirection(boxes[at]!, boxes, dir);
    next = i >= 0 ? keys[i] : undefined;
  }
  if (!next) return false;
  next.focus();
  return true;
};

export type DeskKeysHooks = {
  /** A match (or its result) is on screen: match-keys.ts owns Esc and the arrows there. */
  inMatch(): boolean;
};

// Parts inside decoration (aria-hidden) never count: they may show or hide with any key.
const MARKS = ['[hidden]', '[open]', '[aria-expanded="true"]']
  .map((m) => `${m}:not([aria-hidden="true"]):not([aria-hidden="true"] *)`);
const scene = (): Scene => ({
  marks: MARKS.map((m) => [...document.querySelectorAll(m)]),
  shown: [...document.querySelectorAll(`${LAYERS}, section.screen`)].filter(shownOnScreen),
});

export const mountDeskKeys = (hooks: DeskKeysHooks): void => {
  // Esc: what was open when it was pressed, and whether anything on the page answered it, decide.
  // Noted in the capture phase, before any window's own Esc can close itself.
  let layerAtKey = false;
  let before: Scene | null = null;
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.isComposing) return;
    layerAtKey = !!openLayer();
    before = scene();
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    const typing = typingNow();
    if (e.key === 'Escape') {
      // Decided once every listener has had the key (a window that closes on this Esc has answered it).
      setTimeout(() => {
        const answered = !before || sceneChanged(before, scene());
        before = null;
        if (!deskEscapeGoesBack({ inMatch: hooks.inMatch(), layerOpen: layerAtKey || !!openLayer(), handled: e.defaultPrevented || answered, typing })) return;
        screenBackKey()?.click();
      }, 0);
      return;
    }
    if (e.defaultPrevented || typing) return;
    const dir = arrowDir(e);
    if (dir) {
      if (!hooks.inMatch() && moveFocus(dir)) e.preventDefault();
      return;
    }
    if (deskKeyAction(e) === 'fullscreen' && canFullscreen()) {
      e.preventDefault();
      toggleFullscreen();
    }
  });

  // Tab stays inside the open modal window (tabWrap). On the window, after the document's listeners,
  // so a window that keeps its own ring (the Planet's challenge card) has already answered.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.defaultPrevented) return;
    const layer = [...document.querySelectorAll(MODAL)].filter(shownOnScreen).at(-1);
    if (!layer) return;
    const active = document.activeElement as HTMLElement | null;
    const target = tabWrap(tabStops(layer), active, !!active && layer.contains(active), e.shiftKey);
    if (!target) return;
    e.preventDefault();
    target.focus();
  });
};
