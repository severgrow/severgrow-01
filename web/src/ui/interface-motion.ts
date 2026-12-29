// INTERFACE MOTION (owner direction, 2026-10-22).
//
// The game's own choreography lives in `web/src/logic/motion.ts` (two tempo tokens, pinned beats,
// the board's juice budget). This file is the other, quieter half: the motion of the *interface*
// surfaces around the game — sheets, the pause face, the finish plate, confirmations, overlays.
//
// The rule is one sentence: an element simply BECOMES PRESENT, with a little physical movement.
// Owner direction (2026-10-23): "make opening the menus and closing a bit alive and organic". So a
// surface rises 4px from 99.6% scale over 150ms, eases a hair past rest (100.05%) and settles, the
// way a sheet of glass set down on a table settles; it leaves in 100ms, sinking a little as it
// fades. Still no bounce and no big slides: one breath, then stillness. Presses answer in 90ms.
//
// This layer is deliberately small and dependency-free: two surface durations, the living map's
// colour pair, two easings, one travel distance and two primitives. FUTURE AGENTS ADOPT IT BY MARKUP:
//
//   <div class="sheet" data-ix-surface>…</div>          // CSS settles it if JS never runs
//   <button class="btn" data-ix-press>…</button>        // CSS press on pointerdown/up
//
// and by calling `enterSurface` / `exitSurface` from the one place that hides or shows the
// surface. See `docs/look/INTERFACE-MOTION.md` for the principles and the adoption recipe.

/** The whole vocabulary. The CSS custom properties of the same names are kept in sync by a test. */
export const INTERFACE_MOTION = Object.freeze({
  /** A surface arrives: 150ms, long enough to read as one breath, short enough to never wait on. */
  open: 150,
  /** A surface leaves: 100ms, deliberately quicker than its arrival. */
  close: 100,
  /** A press or a hover-sized acknowledgement: 90ms (70–130ms). */
  press: 90,
  /** How far a surface travels while it arrives: 4px. */
  travel: 4,
  /** The scale it grows from: 99.6%. */
  scale: 0.996,
  /** The hair past rest it eases through before it settles (one breath, never a bounce). */
  settle: 1.0005,
  /** Decelerate into rest. */
  easeOpen: 'cubic-bezier(0.22, 1, 0.36, 1)',
  /** Accelerate away. The exact reverse feeling, not a new personality. */
  easeClose: 'cubic-bezier(0.4, 0, 1, 1)',
  /**
   * How far a WHOLE SCREEN travels while it arrives: 10px (owner, 2026-11-02: "if we have existing
   * ones make them more visible" — at 6px a full-screen change read as a hard cut on a phone).
   * A sheet keeps `travel`; a screen spends more so the arrival is unmistakable.
   */
  screen: 10,
  /**
   * The beat between a screen's body and its own head (the title row): 50ms. Long enough to read as
   * one part landing after another, short enough that nothing waits on it.
   */
  stagger: 50,
  /**
   * THE LIVING MAP'S COLOUR — NOT A SURFACE'S ARRIVAL (owner, 2026-11-02, the same evening as the
   * "tiles must not move" brief): "for territory transition, make it the color of tiles fade in in
   * like 1 second or so, and 0.3s when going back to main menu — so it's truly smooth and organic
   * how you change screens". The tiles do not reappear and never move: they come UP to their
   * saturated colours on arrival (a full second — the living map SETTLING, not a surface appearing)
   * and go back DOWN on the retreat (300ms — a way out is quicker than an arrival).
   *
   * Deliberately their own tokens. `open`/`close` time every surface's arrival, exit and press and
   * are shared by every screen; stretching them for one map would slow the whole interface down.
   * Only the living map's single opacity track (the one layer that multiplies every tile's fill)
   * reads these — see `web/src/online/living-territory.ts`.
   */
  colourIn: 1000,
  colourOut: 300,
});

export type SurfaceMotion = Readonly<typeof INTERFACE_MOTION>;

/** Per-call overrides. Surfaces may travel less on a phone; they may not invent new tokens. */
export type SurfaceOptions = {
  /** Default `INTERFACE_MOTION.open` / `.close`. */
  duration?: number;
  /** Default `INTERFACE_MOTION.travel`. A NEGATIVE travel arrives from above (a back move). */
  travel?: number;
  /** Default `INTERFACE_MOTION.scale`. */
  scale?: number;
  /** Hold the surface at its first frame this long before it starts (a stagger). */
  delay?: number;
  /** Called once the surface has finished leaving (never after an interruption). */
  onDone?: () => void;
};

type SurfaceState = 'opening' | 'open' | 'closing' | 'closed';
const running = new WeakMap<HTMLElement, Animation>();
const closingTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
const clearClosingTimer = (el: HTMLElement) => {
 const timer=closingTimers.get(el);if(timer!==undefined)clearTimeout(timer);closingTimers.delete(el);
};
const stateOf = new WeakMap<HTMLElement, SurfaceState>();
/**
 * AN ENTRANCE ALWAYS ENDS WITH THE SURFACE SEEN. Now and then a browser accepts an animation and never starts it: "running"
 * for good at time 0, which here is opacity 0 (the main menu, 2026-12-24). Looked at once its time is up; one whose clock
 * has moved since the last look is only late and is left to play, one that stands still is let go.
 */
const boundEntrance = (el: HTMLElement, a: Animation, wait: number, seen: unknown): void => {
  closingTimers.set(el, setTimeout(() => {
    if (running.get(el) !== a) return;
    closingTimers.delete(el);
    const now = a.currentTime;
    if (now === seen) { letGo(el); settle(el, 'open'); } else boundEntrance(el, a, 250, now);
  }, wait));
};

/**
 * True when motion is allowed: neither the OS preference nor the game's own Reduce motion setting.
 * Speed Off (the game's time scale) is deliberately NOT read here — that setting is about the
 * board's choreography, not about a menu opening.
 */
export const interfaceMotionAllowed = (): boolean => {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  if (root.classList.contains('reduce-motion')) return false;
  return typeof matchMedia === 'function' ? !matchMedia('(prefers-reduced-motion: reduce)').matches : true;
};

const settle = (el: HTMLElement, state: SurfaceState): void => {
  stateOf.set(el, state);
  el.dataset.ixState = state;
  // The final resting state is the element's own CSS (opacity 1, no translate, scale 1). Removing
  // the animation after it finishes means nothing lingers if the surface is later hidden or moved.
  el.style.removeProperty('opacity');
  el.style.removeProperty('translate');
  el.style.removeProperty('scale');
};

/**
 * Take the surface out of whatever it was doing. CANCEL, never `finish()`: both motions hold their last frame
 * (`fill: 'both'`), and a goodbye jumped to its end holds opacity 0. Forgotten there, it kept a reopened surface
 * invisible for good (the main menu after a quick PLANET and Back, 2026-12-24).
 */
const letGo = (el: HTMLElement): void => {
  const previous = running.get(el);
  running.delete(el);
  try {
    previous?.cancel();
  } catch {
    /* already gone */
  }
};

/**
 * The same promise for the small arrivals that are not surfaces (a dealt key, the result card's picture): `ms` is when the
 * last of them should be over. Each one still running then is asked again 250 ms later; a clock that stood still is let go.
 */
export const neverStranded = (animations: readonly Animation[], ms: number): void => {
  const look = (left: { a: Animation; seen: unknown }[]): void => {
    const again: { a: Animation; seen: unknown }[] = [];
    for (const { a, seen } of left) {
      if (a.playState !== 'running') continue;
      if (a.currentTime === seen) a.cancel(); else again.push({ a, seen: a.currentTime });
    }
    if (again.length) setTimeout(look, 250, again);
  };
  if (animations.length) setTimeout(look, ms + 250, animations.map((a) => ({ a, seen: null })));
};

/**
 * And for an entrance written in CSS: the board's rise as a match opens. On a phone too busy to draw, the board stood at
 * the first frame of it, unseen, for seven seconds and more (Android, 2026-12-24). Nothing is read until its time is up.
 */
export const seenAfter = (el: HTMLElement | null, ms: number): void => {
  if (el) setTimeout(() => neverStranded(el.getAnimations(), 0), ms);
};

const isElement = (el: HTMLElement | null | undefined): el is HTMLElement => !!el && el.nodeType === 1;

type EnterListener = (surface: HTMLElement, delay: number) => void;
const enterListeners: EnterListener[] = [];
/**
 * Be told when a surface starts to ARRIVE WITH MOTION (never under reduce motion): the surface and
 * the delay it was given. For the small, finite accents that belong to an arrival and nowhere else:
 * the keys dealt onto a sheet (`ui/dealt-keys.ts`) and the film grain's next frame
 * (`player/atmosphere.ts`). A listener must not start a loop or touch the surface's own animation.
 */
export const onSurfaceEnter = (listener: EnterListener): void => {
  enterListeners.push(listener);
};

/**
 * Show a surface. Call it AFTER `hidden = false`; it never changes `hidden` itself (the caller owns
 * visibility, focus and state). Returns the running Animation, or null when motion is off.
 *
 * A tap during an open jumps the animation to its end (the WAAPI `finish()`), so a fast player is
 * never made to wait for the interface.
 */
export function enterSurface(el: HTMLElement | null | undefined, options: SurfaceOptions = {}): Animation | null {
  if (!isElement(el)) return null;
  clearClosingTimer(el);
  letGo(el);
  el.removeAttribute('inert');
  el.classList.remove('ix-closing');
  const duration = options.duration ?? INTERFACE_MOTION.open;
  if (!interfaceMotionAllowed() || duration <= 0) {
    settle(el, 'open');
    return null;
  }
  const travel = options.travel ?? INTERFACE_MOTION.travel;
  const scale = options.scale ?? INTERFACE_MOTION.scale;
  const delay = options.delay ?? 0;
  // A surface that does not grow (a backdrop: travel 0, scale 1) does not settle either.
  const settleScale = scale === 1 ? 1 : INTERFACE_MOTION.settle;
  // The hair past rest goes the way the surface came from: from below it eases up, from above down.
  const settleLift = travel === 0 ? 0 : -Math.sign(travel);
  const a = el.animate(
    [
      { opacity: 0, translate: `0 ${travel}px`, scale: String(scale) },
      { opacity: 1, translate: `0 ${settleLift}px`, scale: String(settleScale), offset: 0.7 },
      { opacity: 1, translate: '0 0', scale: '1' },
    ],
    { duration, delay, easing: INTERFACE_MOTION.easeOpen, fill: 'both' },
  );
  running.set(el, a);
  stateOf.set(el, 'opening');
  el.dataset.ixState = 'opening';
  for (const listener of enterListeners) listener(el, delay);
  boundEntrance(el, a, delay + duration + 250, null);
  a.finished
    .then(() => {
      if (running.get(el) !== a) return;
      clearClosingTimer(el);
      running.delete(el);
      a.cancel();
      settle(el, 'open');
    })
    .catch(() => undefined);
  return a;
}

/**
 * Hide a surface. The caller may keep the node in the DOM; `onDone` is where it sets `hidden`,
 * removes itself, or returns focus. The callback is NOT called if the exit is interrupted (for
 * example a rapid re-open), so a late timeout can never hide a panel the player has just reopened.
 *
 * The closing surface is made `inert` and `pointer-events: none` (CSS) so it cannot swallow a tap
 * or a Tab while it fades. Input is never locked globally.
 */
export function exitSurface(el: HTMLElement | null | undefined, options: SurfaceOptions = {}): Animation | null {
  if (!isElement(el)) return null;
  clearClosingTimer(el);
  letGo(el);
  const duration = options.duration ?? INTERFACE_MOTION.close;
  const finish = (): void => {
    settle(el, 'closed');
    options.onDone?.();
  };
  if (!interfaceMotionAllowed() || duration <= 0) {
    finish();
    return null;
  }
  const travel = options.travel ?? Math.round(INTERFACE_MOTION.travel * 0.6);
  const scale = options.scale ?? 0.998;
  el.classList.add('ix-closing');
  el.setAttribute('inert', '');
  const a = el.animate(
    [
      { opacity: 1, translate: '0 0', scale: '1' },
      { opacity: 0, translate: `0 ${travel}px`, scale: String(scale) },
    ],
    { duration, easing: INTERFACE_MOTION.easeClose, fill: 'both' },
  );
  running.set(el, a);
  stateOf.set(el, 'closing');
  el.dataset.ixState = 'closing';
  const complete = () => {
    if (running.get(el) !== a) return;
    clearClosingTimer(el);running.delete(el);a.cancel();
    el.removeAttribute('inert');el.classList.remove('ix-closing');finish();
  };
  // Some compositors can strand Animation.finished after interruption or suspension.
  // Bound the exit without changing its normal beat or allowing stale closes after reopening.
  closingTimers.set(el,setTimeout(complete,duration+250));
  a.finished.then(complete).catch(() => undefined);
  return a;
}

/**
 * Stop whatever a surface is doing and forget it. Used when a surface is hidden by a screen
 * change rather than by its own close path (never leaves a ghost animation behind).
 */
export function resetSurface(el: HTMLElement | null | undefined): void {
  if (!isElement(el)) return;
  clearClosingTimer(el);
  letGo(el);
  el.removeAttribute('inert');
  el.classList.remove('ix-closing');
  el.style.removeProperty('opacity');
  el.style.removeProperty('translate');
  el.style.removeProperty('scale');
  stateOf.set(el, 'closed');
  el.dataset.ixState = 'closed';
}

/**
 * A short, physical press for controls that cannot use `:active` (a canvas button, a custom
 * control) or that need the answer to a keyboard activation. Where `:active` works, CSS with the
 * same tokens is preferable — this is not a second button system.
 */
export function press(el: HTMLElement | null | undefined, options: SurfaceOptions = {}): Animation | null {
  if (!isElement(el)) return null;
  const duration = options.duration ?? INTERFACE_MOTION.press;
  if (!interfaceMotionAllowed() || duration <= 0) return null;
  const compress = 1 - (1 - INTERFACE_MOTION.scale) * 0.6;
  return el.animate(
    [
      { scale: '1' },
      { scale: String(compress), offset: 0.45 },
      { scale: '1' },
    ],
    { duration, easing: INTERFACE_MOTION.easeOpen },
  );
}

/** Exposed for tests and for future surfaces that need to know where a surface is in its life. */
export const surfaceState = (el: HTMLElement): SurfaceState => stateOf.get(el) ?? 'closed';
