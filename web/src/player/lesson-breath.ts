// THE LESSON'S BREATH — the lit thing keeps breathing until the player acts.
//
// A lesson beat lights one thing and then waits for the player. The light must not stop while it
// waits: a still highlight reads as a finished step, and the player looks away. The board's own
// tiles breathe with the rank glow, and the display carries its own baked bloom, but a CARD, a
// PILE or a CONTROL KEY had nothing — `.tutorial-target-card` even killed the hand's breath.
//
// One Web Animation per lit element, so it can be:
//   - stopped the moment the beat moves on (no CSS rule left running on a stale selector),
//   - paused with the page (hidden tab, pause, sheet — the same hold the hand's breath uses),
//   - skipped entirely under reduce motion (a static lit state, no infinite animation).
// It animates `scale` only. Never a filter, a shadow, a background or anything that lays out.
import type { FocusShape } from './glass-surface.js';

/** The animation's id, so a fast-forward sweep can tell the lesson's endless breath from a one-off. */
export const LESSON_BREATH_ID = 'lesson-beat-breath';

export const LESSON_BREATH = Object.freeze({
  /** One full breath: slow enough to read as breathing, fast enough to notice. */
  ms: 1800,
  /** 3% of the target's own size — the drawn pile's own breathe is 3.5%. */
  scale: 1.03,
});

/** The breath as plain steps along a sine, so the size at any moment is a sum and not a guess at the browser's curve. */
const STEPS = 24;
const sizeAt = (share: number): number => 1 + ((LESSON_BREATH.scale - 1) * (1 - Math.cos(share * 2 * Math.PI))) / 2;
/** How much bigger the breath makes a thing `ms` into it. */
export const breathAt = (ms: number): number => {
  const at = (((ms % LESSON_BREATH.ms) + LESSON_BREATH.ms) % LESSON_BREATH.ms) / LESSON_BREATH.ms * STEPS, i = Math.floor(at);
  return sizeAt(i / STEPS) + (sizeAt((i + 1) / STEPS) - sizeAt(i / STEPS)) * (at - i);
};
/** When in a breath a thing is at `size`, on its way up or back down: another breath is carried on from there. */
export const breathFrom = (size: number, rising: boolean): number => {
  const share = Math.acos(1 - 2 * Math.min(1, Math.max(0, (size - 1) / (LESSON_BREATH.scale - 1)))) / (2 * Math.PI);
  return LESSON_BREATH.ms * (rising || share === 0 ? share : 1 - share);
};
const FRAMES = Array.from({ length: STEPS + 1 }, (_, i) => ({ scale: sizeAt(i / STEPS).toFixed(5) }));
/** The same for its light: a drawing only breathes on the graphics chip by `transform`; by `scale` the page drew it, 20 times a second. */
const LIGHT_FRAMES = Array.from({ length: STEPS + 1 }, (_, i) => ({ transform: `scale(${sizeAt(i / STEPS).toFixed(5)})` }));

/**
 * THE LIGHT BREATHES WITH THE THING (2027-01-01). The card grows by 3% and back; a light that stands still is then off it, and
 * one that measures it on every frame keeps the whole page busy. So the one lit thing's breath is given to its light as
 * well: the same steps, the same moment, about the same point of the screen. The light is measured once, as the thing is
 * without its breath, and both are left to the compositor. (Two things lit at once: the light follows them by measuring.)
 */
let only: { el: Element; breath: Animation; /** The size it stands at without its breath. */ base: number } | null = null;
let lit: { el: Element; breath: Animation } | null = null;
/**
 * The lit thing that breathes and holds `el`, and how big its breath makes it right now: as DRAWN. A breath left to the graphics
 * chip is a step behind its own clock on the page (a slow machine: 40 ms and more), so the clock only answers while the thing
 * itself is changing size (a card being lifted).
 */
export const breathOf = (el: Element): { el: HTMLElement; size: number } | null => {
  if (!only || !only.el.contains(el)) return null;
  const clock = breathAt(Number(only.breath.currentTime ?? 0)), drawn = parseFloat(getComputedStyle(only.el).scale) / only.base;
  return { el: only.el as HTMLElement, size: Math.abs(drawn / clock - 1) < DRAWN_BEHIND ? drawn : clock };
};
/** How far behind the clock a drawn breath may be: a fifth of a second of it. */
const DRAWN_BEHIND = 0.01;
/** The size a thing stands at, or is on its way to. */
const standsAt = (el: Element): number => {
  const way = el.getAnimations().find((a) => (a as CSSTransition).transitionProperty === 'scale')?.effect as KeyframeEffect | null | undefined;
  return parseFloat(String(way?.getKeyframes().at(-1)?.scale ?? getComputedStyle(el).scale)) || 1;
};
/** When the lit thing's breath began, on the page's own clock; null while nothing breathes alone. */
export const lessonBreathFrom = (): number | null => {
  const from = only?.breath.startTime;
  return typeof from === 'number' ? from : null;
};
/** Gives the light `light` the breath of the one lit thing, about `at`; or takes it away. */
export const breatheLight = (light: SVGElement | HTMLElement, at: { x: number; y: number } | null): void => {
  if (!at || !only) { lit?.breath.cancel(); lit = null; return; }
  const origin = `${at.x.toFixed(2)}px ${at.y.toFixed(2)}px`;
  if (light.style.transformOrigin !== origin) light.style.transformOrigin = origin;
  if (lit?.el === light && lit.breath.playState === only.breath.playState) return;
  lit?.breath.cancel();
  const breath = light.animate(LIGHT_FRAMES, { duration: LESSON_BREATH.ms, iterations: Infinity });
  breath.id = LESSON_BREATH_ID;
  lit = { el: light, breath };
  keepTime();
};
/** The light's breath at the very moment of the thing's. */
const keepTime = (): void => {
  if (!only || !lit) return;
  if (only.breath.playState === 'paused') { lit.breath.pause(); lit.breath.currentTime = only.breath.currentTime; }
  else if (only.breath.startTime !== null) lit.breath.startTime = only.breath.startTime;
  else lit.breath.currentTime = only.breath.currentTime;
};

/**
 * Which lit shapes breathe with the lesson. A hex already breathes on the board (the rank glow's
 * own breath), and the display lights itself, so neither is doubled here.
 */
export const breathesWithLesson = (shape: FocusShape): boolean => shape === 'card' || shape === 'pill';

/** The display is the light source itself; it is never scaled or dimmed by the lesson. */
const LIGHTS_ITSELF = /#smart-led\b/;

/**
 * A surface with its own dedicated breathe: the Draw pile in the Draw step (information.ts) and its
 * glow (smart-cockpit.ts). Two pulses out of step read as one doubled, uneven breath, so they are HELD where they are while
 * the lesson's breath is the only pulse — and released, still in phase, when the beat moves on.
 * If the pile's own rule is not running at all, the lesson's breath fills in and the pile is never
 * left still.
 */
const OWN_SIZE = 'futa04-draw-pile-breathe';
const OWN_BREATH = new Set([OWN_SIZE, 'futa04-draw-pile-glow']);
const ownBreathOf = (el: Element): Animation[] => {
  if (typeof el.getAnimations !== 'function') return [];
  // The pile's glow breathes on its card's ::after (smart-cockpit.ts), so look inside the pile too.
  return el.getAnimations({ subtree: true }).filter((animation) => animation.playState === 'running'
    && OWN_BREATH.has((animation as Animation & { animationName?: string }).animationName ?? ''));
};

export type LessonBreath = {
  /** Point the breath at the beat's lit targets. `on` false (reduce motion, not my turn) stops it. */
  sync: (selectors: readonly string[], shape: FocusShape, on: boolean) => void;
  /** Hold it where it is (hidden tab, pause, a sheet, a finger on the board). */
  hold: (on: boolean) => void;
  /** No beat on screen any more. */
  clear: () => void;
};

export const mountLessonBreath = (): LessonBreath => {
  let nodes: Element[] = [];
  let animations: Animation[] = [];
  /** A surface's own pulses, held while the lesson's breath is the one pulse. `at`: where a breath that was taken over was. */
  let ownHeld: { own: Animation; el: Element; at: number | null }[] = [];
  let still = false;

  const releaseOwn = () => {
    for (const { own, at, el } of ownHeld) {
      if (at !== null) {
        // (a beat that is over may have taken the rule with it: a breath nobody asks for any more stays away)
        if (!getComputedStyle(el).animationName.includes((own as CSSAnimation).animationName)) continue;
        own.currentTime = at;
      }
      own.play();
    }
    ownHeld = [];
  };

  const stop = () => {
    for (const animation of animations) animation.cancel();
    animations = [];
    nodes = [];
    only = null;
    lit?.breath.cancel();
    lit = null;
    releaseOwn();
  };

  const applyStill = () => {
    for (const animation of animations) {
      if (still) animation.pause();
      else animation.play();
    }
    if (still) keepTime();
    else if (lit) { lit.breath.play(); void only?.breath.ready.then(keepTime, () => undefined); }
  };

  const sync = (selectors: readonly string[], shape: FocusShape, on: boolean) => {
    const targets = on && breathesWithLesson(shape)
      ? [...new Set(selectors
        .filter((selector) => !LIGHTS_ITSELF.test(selector))
        .map((selector) => document.querySelector(selector))
        .filter((el): el is Element => !!el))]
      : [];
    // The same targets keep the same breath across renders (no restart, no phase jump); a target
    // the last render replaced is a new node, so the breath moves with it.
    if (targets.length === nodes.length && targets.every((el, i) => el === nodes[i])) return;
    stop();
    nodes = targets;
    let stands = 0;
    for (const el of targets) {
      if (typeof el.animate !== 'function') continue;
      // A surface that breathes by itself (the Draw pile) is taken over where it is: its own breath goes away and the
      // lesson's goes on from the size it had. (It first STOOD on that size: a pile caught at the top of its breath was 3.5% too
      // big for the whole step.) Two animations of one thing's size, or one that adds to another, are drawn by the page on
      // every step; one alone is left to the graphics chip (2027-01-01: 47 style passes a second while a new player read).
      let from: number | null = null;
      for (const own of ownBreathOf(el)) {
        const takes = (own as CSSAnimation).animationName === OWN_SIZE;
        ownHeld.push({ own, el, at: takes ? Number(own.currentTime ?? 0) : null });
        own.pause();
        if (!takes) continue;
        from = breathFrom(parseFloat(getComputedStyle(el).scale) || 1, (own.effect?.getComputedTiming().progress ?? 0) < 0.5);
        own.cancel();
      }
      // `composite: 'add'` makes the breath ADD to whatever scale the element already has (a
      // `scale` addition multiplies), so the lifted card keeps its 1.055, the Draw pile keeps its
      // own size, and the lesson only adds the 3% breath on top. A replace animation would shrink
      // the lifted card back to 1 at the bottom of its breath.
      stands = from === null ? standsAt(el) : 1;
      const animation = el.animate(FRAMES, { duration: LESSON_BREATH.ms, iterations: Infinity, composite: from === null ? 'add' : 'replace' });
      if (from) animation.currentTime = from;
      animation.id = LESSON_BREATH_ID;
      animations.push(animation);
    }
    only = targets.length === 1 && animations.length === 1 ? { el: targets[0]!, breath: animations[0]!, base: stands } : null;
    applyStill();
  };

  const hold = (on: boolean) => {
    if (on === still) return;
    still = on;
    applyStill();
  };

  return { sync, hold, clear: stop };
};
