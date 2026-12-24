// A SURFACE GROWS OUT OF THE KEY THAT OPENED IT (2026-12-20; the PLAY doorway's rule, `screen-grow.ts`,
// carried to the other doorways: Settings and every sheet, the Profile, the sign-in and report sheets,
// Online).
//
// One rule for the whole game: a surface opened from a key the player can see starts at SCREEN_GROW
// of its size, anchored on that key's centre, and comes up on the shared open beat; closing, it folds
// back into the same point. A surface opened from nowhere visible (the Escape key, a deep link, the
// game itself) keeps the arrival it always had, so nothing ever grows out of a key that was not
// pressed.
//
// WHICH KEY: the one under the press. `document.activeElement` cannot answer that on an iPhone,
// where a tapped button never takes focus, so the page remembers where the last pressed key was: three
// passive listeners for the whole page, four numbers, no timer, no element kept alive, nothing at
// rest.
//
// THE PLANET IS NOT ON THIS LIST, on purpose: its tiles never move (owner rule), its map is fixed to
// the viewport and its scissor reads the screen's box every frame, so the screen itself is never
// scaled. Its own arrival (the colour coming up over a second) is its doorway.
//
// The same primitives as every other surface (`enterSurface` / `exitSurface`): one transform +
// opacity animation on the compositor, the live surface under the finger from its first frame, Reduce
// motion honoured by the primitive, and nothing left on the element once it has closed.
import { enterSurface, exitSurface, interfaceMotionAllowed, resetSurface } from './interface-motion.js';
import type { SurfaceOptions } from './interface-motion.js';
import { SCREEN_GROW, growOrigin, growsFrom, restShift } from './screen-grow.js';

/** How long a press stays "the key that opened this": the press and what it opens are one gesture. */
export const PRESS_FRESH_MS = 600;

/** What counts as a key: a control the player presses, never the bare page or a text field. */
export const KEY_SELECTOR = 'button, a[href], summary, [role="button"], [role="tab"]';

/** A key's box on screen, as `getBoundingClientRect` reports it. */
export type KeyBox = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
export type Press = { readonly box: KeyBox; readonly at: number };

/** The key of a press, if that press is recent enough to be the cause of what opens now. */
export const freshKey = (press: Press | null, now: number): KeyBox | null =>
  press && now - press.at >= 0 && now - press.at <= PRESS_FRESH_MS && growsFrom(press.box) ? press.box : null;

/** Whether a pointer's click came down on `box`: arithmetic on numbers already held, no layout read. */
export const landsOn = (box: KeyBox, at: { readonly detail: number; readonly clientX: number; readonly clientY: number }): boolean =>
  at.detail > 0 && at.clientX >= box.left && at.clientX <= box.left + box.width &&
  at.clientY >= box.top && at.clientY <= box.top + box.height;

let pressed: Press | null = null;
let mounted = false;

/**
 * Remember the key under each press, and where it was. Call once at boot. `pointerdown` covers the
 * keys that act on the way down and `click` the rest (a keyboard Enter or Space on a key arrives as
 * a click too, with no pointer behind it). Any other key on the keyboard (Escape, a shortcut) forgets
 * the press: what it opens was not opened by a key on screen.
 *
 * The box is read HERE, at the press, before any handler has written anything: the page is laid out
 * (the player has just seen it), so the read forces nothing, and the answer stays true even when the
 * press goes on to hide the very screen its key sits on (PLAY ONLINE closes the PLAY doorway).
 */
export function mountPressedKey(doc: Document = document): void {
  if (mounted) return;
  mounted = true;
  const note = (e: Event): void => {
    // A click the game makes for the player (`key.click()` from a shortcut, a held tap, one key
    // standing in for another) is not a press: the press that caused it, if any, stays the key.
    if (!e.isTrusted) return;
    // A tap's click follows its own pointerdown, and the key was measured then: keep the press fresh
    // (a long press still opens out of its key) and read nothing in the middle of the tap. A click
    // that did not land on that key (Enter or Space, which carry no point; a switch or a screen
    // reader's activation, which may send no pointer at all) is measured here instead, so an old
    // press can never lend its key to a new one.
    if (e.type === 'click' && pressed && landsOn(pressed.box, e as MouseEvent)) {
      pressed = { box: pressed.box, at: performance.now() };
      return;
    }
    const key = e.target instanceof Element ? e.target.closest(KEY_SELECTOR) : null;
    if (!key) {
      pressed = null;
      return;
    }
    const r = key.getBoundingClientRect();
    pressed = { box: { left: r.left, top: r.top, width: r.width, height: r.height }, at: performance.now() };
  };
  doc.addEventListener('pointerdown', note, { capture: true, passive: true });
  doc.addEventListener('click', note, { capture: true, passive: true });
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') pressed = null;
  }, { capture: true, passive: true });
}

/** Where the key the player has just pressed is, or null when no key on screen opened what opens now. */
export const pressedKey = (): KeyBox | null => freshKey(pressed, performance.now());

/**
 * Grow `el` out of the key at `key`. Call it AFTER `hidden = false` (like `enterSurface`). Returns
 * false, having started nothing, when there is no key or motion is off; the caller then runs the
 * arrival it always had.
 */
export function growFromKey(el: HTMLElement, key: KeyBox | null | undefined, duration?: number): boolean {
  return startGrow(el, key, duration) !== null;
}

/** The grow itself; null when nothing started. */
function startGrow(el: HTMLElement, key: KeyBox | null | undefined, duration?: number): Animation | null {
  forget(el);
  if (!key || !growsFrom(key) || !interfaceMotionAllowed()) return null;
  // A surface caught mid-close is measured at rest, never at the size its exit had reached.
  resetSurface(el);
  // A sheet centred with its own transform is drawn away from its laid-out box, and the origin is
  // counted from the laid-out one (`restShift`). One that is turned or scaled keeps its old arrival.
  const box = el.getBoundingClientRect();
  const shift = restShift(getComputedStyle(el).transform);
  if (!shift) return null;
  el.style.transformOrigin = growOrigin(key, { left: box.left - shift.x, top: box.top - shift.y });
  el.dataset.grow = '1';
  return enterSurface(el, duration === undefined ? { travel: 0, scale: SCREEN_GROW } : { travel: 0, scale: SCREEN_GROW, duration });
}

/** The arrival a part that grows once is waiting on (so an older one, cut short, clears nothing). */
const arriving = new WeakMap<HTMLElement, Animation>();

/**
 * Grow a part that never folds back (a screen's furniture, not a sheet). Once it has arrived nothing
 * of the grow stays on it: a far-away origin left behind would send the part's own press or pulse
 * turning about the key that opened the screen. Returns what `growFromKey` returns.
 */
export function growOnceFromKey(el: HTMLElement, key: KeyBox | null | undefined): boolean {
  const arrival = startGrow(el, key);
  if (!arrival) return false;
  arriving.set(el, arrival);
  // Arrived OR cut short: an entrance the browser never started is let go (`interface-motion.ts`), and that is an end too.
  const over = (): void => {
    if (arriving.get(el) !== arrival) return;
    arriving.delete(el);
    forget(el);
  };
  arrival.finished.then(over, over);
  return true;
}

/**
 * Close `el`: a surface that grew out of a key folds back into the same point; any other leaves the
 * way `rise` says (the caller's own exit). Returns what `exitSurface` returns, so a null still
 * means "motion is off, `onDone` has already run".
 */
export function leaveToKey(el: HTMLElement, rise: SurfaceOptions = {}): Animation | null {
  if (el.dataset.grow !== '1') return exitSurface(el, rise);
  return exitSurface(el, {
    travel: 0,
    scale: SCREEN_GROW,
    // Only a close that really finished gets here (a reopen interrupts the exit and keeps its marks).
    onDone: () => {
      forget(el);
      rise.onDone?.();
    },
  });
}

/** Take the grow's two marks off a surface (it is hidden, or is about to arrive some other way). */
export function forget(el: HTMLElement): void {
  delete el.dataset.grow;
  el.style.removeProperty('transform-origin');
}
