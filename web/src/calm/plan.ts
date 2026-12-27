// THE TABLE IS ALIVE, AND CALM (owner, 2026-12-22: "make the whole screen look organic natural alive but
// calm ... find 5 other ways to cheaply achieve it"). What moves, how far and for how long. Pure.
//
//   1. the light comes back to the hand card by card when my turn begins;
//   2. now and then the shadow of a cloud crosses the land;
//   3. the dust in the air is pushed away by a Bomb, a Blast or a big Cut, and drifts back;
//   4. the land lets go of one small thing at the start of a turn (a leaf, a petal, an ember);
//   (5, thrown cards lying as they fell, is gone: the owner found the pile messy, 2026-12-27.)
//
// Every one of them is a finite animation of transform and opacity on a layer of its own: nothing is
// asked of the page per frame, and at rest nothing runs.
import { SKIN_FEEL } from '../ui/skin-feel.js';
import type { TerritoryId } from '../ui/forestAsh.js';

export const CALM = Object.freeze({
  /** 1: from one card to the next, and how long each takes to come up. */
  lightStepMs: 46, lightMs: 420,
  /** 2: a cloud on every n-th turn of the match, and how long it takes to cross. */
  cloudEvery: 5, cloudMs: 12_000,
  /** 3: how far the nearest dust is pushed (px), and how long until it is back. */
  gustPx: 46, gustMs: 3_200,
  /** 4: the wait after a turn begins (the turn's own light comes first), and the flight. */
  breathAfterMs: 1_100, breathMs: 3_600,
});

/** A number that looks picked at random and is always the same for the same turn: 0 to n - 1. */
export const pick = (seed: number, n: number): number => {
  let h = (seed | 0) * 0x9e3779b1;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return n > 0 ? ((h ^ (h >>> 13)) >>> 0) % n : 0;
};

/** Does a cloud cross on this turn? Never on the first ones: the match is still opening. */
export const cloudOn = (turn: number): boolean => turn >= CALM.cloudEvery && turn % CALM.cloudEvery === 0;

/** The cloud's way over a board `w` by `h`: in from one side, a little downward, out at the other. */
export const cloudPath = (w: number, h: number, turn: number): Keyframe[] => {
  const dir = pick(turn, 2) ? 1 : -1, y = h * (0.3 + 0.1 * pick(turn + 7, 4));
  const at = (t: number, opacity: number): Keyframe => ({ offset: t, opacity, transform: `translate(${Math.round(w / 2 + dir * w * 1.05 * (t - 0.5) * 2)}px, ${Math.round(y + h * 0.12 * (t - 0.5))}px)` });
  return [at(0, 0), at(0.25, 1), at(0.75, 1), at(1, 0)];
};

/** Dust at (dx, dy) px from the blow: pushed straight away from it, less the further off it is. */
export const gustFrames = (dx: number, dy: number, strength: number): Keyframe[] | null => {
  const far = Math.hypot(dx, dy) || 1, push = CALM.gustPx * strength / (1 + far / 260);
  if (push < 2) return null;
  const to = `${(dx / far * push).toFixed(1)}px ${(dy / far * push).toFixed(1)}px`;
  return [
    { translate: '0 0', easing: 'cubic-bezier(.1,.7,.3,1)' },
    { translate: to, offset: 0.16, easing: 'cubic-bezier(.45,0,.3,1)' },
    { translate: '0 0' },
  ];
};

/** How each material leaves the ground: sideways, up, and back down, in px. */
const LEAVES: Readonly<Record<string, readonly [aside: number, up: number, down: number, turns: number]>> = {
  leaf: [30, 20, 30, 3], petal: [34, 24, 34, 3], sand: [54, 6, 0, 0], drop: [6, 13, 9, 0],
  ember: [10, 52, 0, 0], bubble: [8, 44, 0, 0], spore: [16, 46, 0, 0], star: [12, 40, 0, 0],
};
/** One small thing let go by `set`: seen for a moment, carried off, gone. */
export const breathFrames = (set: TerritoryId, seed: number): Keyframe[] => {
  const [aside, up, down, turns] = LEAVES[SKIN_FEEL[set].shape]!;
  const side = pick(seed, 2) ? 1 : -1;
  return [0, 0.12, 0.3, 0.5, 0.7, 0.86, 1].map((t) => {
    const x = side * aside * t + side * aside * 0.18 * Math.sin(t * Math.PI * 2);
    const y = -up * Math.sin(Math.min(1, t * (down ? 1.6 : 1)) * Math.PI / 2) + down * t * t;
    const flat = turns ? Math.max(0.24, Math.abs(Math.cos(t * Math.PI * turns / 2 + 0.4))) : 1;
    return {
      offset: t,
      opacity: t === 0 || t === 1 ? 0 : t > 0.8 ? 0.45 : 0.85,
      transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${Math.round(side * turns * 40 * t)}deg) scale(${(flat).toFixed(2)}, 1)`,
    };
  });
};
