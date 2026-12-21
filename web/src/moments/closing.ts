/**
 * THE SECONDS BEFORE A SURROUND FINISH (owner, 2026-12-21). A home is surrounded and the game is
 * over, but the Surround's four beats (closing, hold, smother, bloom: about two seconds) showed
 * almost nothing on the picture homes: the board sat still until the result card.
 *
 * Now the board holds its breath. Everything but the surrounded home and the six tiles around it
 * dims (one veil, opacity only); on the smother beat the WINNER's land pours into the home from
 * those tiles, each piece the set's own material, drawn in slowly and then fast; the home keeps a
 * glow in the winner's ink while its own light goes out (moments.css). The veil has lifted when
 * the beats end, so the finish wave (break.ts) rises on a bright board. No beat is longer than it
 * was.
 *
 * This file only PLANS: pure, fixed, no clock. A set is read only through the feel its landings
 * already have (ui/skin-feel.ts), so a new tile set needs nothing here. moments/mount.ts draws it.
 */
import { S } from '../ui/geom.js';
import type { TerritoryId } from '../ui/forestAsh.js';
import { feelGradientId, feelShapePath, SKIN_FEEL } from '../ui/skin-feel.js';
import type { FeelParticle } from '../ui/skin-feel.js';
import { BREAK_SIZE } from './break.js';
import type { Direction } from './break.js';

/** The most pieces the pour makes: two from each of the six tiles around the home. */
export const CLOSING_PIECES = 12;
/** The deepest the rest of the board dims. A dimmed board, never a black one. */
export const CLOSING_DARK = 0.5;

/** The Surround's beats in ms, already at the game's speed (logic/landmark.ts `strangleFinish`). */
export type ClosingBeats = { pulse: number; hold: number; smother: number; bloom: number };

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r5 = (v: number) => Math.round(v * 100000) / 100000;

/**
 * The veil's life: down over the closing beat, held through the hold and the smother, lifted over
 * the bloom. With one short beat (Reduce motion) it still fades in and out over a third each.
 */
export const closingVeil = (b: ClosingBeats): { frames: Keyframe[]; ms: number } => {
  const ms = b.pulse + b.hold + b.smother + b.bloom;
  const down = b.pulse > 0 ? b.pulse : ms * 0.3;
  const up = b.bloom > 0 ? b.bloom : ms * 0.3;
  return {
    ms,
    frames: [
      { offset: 0, opacity: 0 },
      { offset: r5(down / Math.max(1, ms)), opacity: 1 },
      { offset: r5((ms - up) / Math.max(1, ms)), opacity: 1 },
      { offset: 1, opacity: 0 },
    ],
  };
};

export type VeilStop = { offset: number; opacity: number };
/**
 * The veil's light, from the surrounded home outward (`step`: one hex step on this board): clear
 * over the home and the tiles around it, then down to `CLOSING_DARK`, out to `reach`, which covers
 * a board whose far side is six steps away.
 */
export const veilStops = (step: number): VeilStop[] & { reach: number } => {
  const reach = step * 7;
  const stops: VeilStop[] = [
    { offset: 0, opacity: 0 },
    { offset: r3((step * 1.62) / reach), opacity: 0 },
    { offset: r3((step * 2.3) / reach), opacity: r2(CLOSING_DARK * 0.86) },
    { offset: 1, opacity: CLOSING_DARK },
  ];
  return Object.assign(stops, { reach });
};
/** The veil's colour: the board's own dark, not a pure black. */
export const VEIL_INK = '#05070a';

/** ONE path of the board's own cells (each a ring of corner points), so nothing outside the board dims. */
export const veilPath = (cells: readonly (readonly (readonly [number, number])[])[]): string =>
  cells.map((pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)},${r1(y)}`).join('') + 'Z').join('');

const STEPS = [0, 0.16, 0.4, 0.62, 0.82, 1] as const;
/** How far the pour's first breath lifts a piece AWAY from the home before it is drawn in. */
const BREATH = 0.07;

const inward = (set: TerritoryId, x: number, y: number, toHome: Direction, i: number, second: boolean, ms: number, delay: number): FeelParticle => {
  const s = SKIN_FEEL[set];
  const side = (i + (second ? 1 : 0)) % 2 ? -1 : 1;
  // bigger than a break's pieces: there are few of them and they are what the eye is on
  const z = second ? 1.05 : 1.35;
  const big = Math.max(s.grow[0], s.grow[1]);
  const len = Math.hypot(toHome.x, toHome.y) || 1;
  // across the way in: the pieces curl a little, never straight lines
  const nx = -toHome.y / len, ny = toHome.x / len;
  const all = second ? 0.8 : 0.93;
  const frames: Keyframe[] = STEPS.map((t) => {
    // drawn in: slow to leave, fast to arrive
    const pull = t ** 2.4;
    const breath = t <= 0.16 ? Math.sin((t / 0.16) * (Math.PI / 2)) : Math.max(0, 1 - (t - 0.16) / 0.3);
    const carry = all * pull - BREATH * breath * (1 - pull);
    const curl = side * S * 0.3 * Math.sin(t * Math.PI) * (1 - t);
    const size = big * (1 - 0.55 * t) * z * BREAK_SIZE;
    const flat = s.flips ? Math.max(0.18, Math.abs(Math.cos(t * Math.PI * s.flips + i))) : 1;
    const opacity = t === 0 || t === 1 ? 0 : t >= 0.82 ? 0.5 : 0.86;
    return {
      offset: t,
      transform: `translate(${r1(toHome.x * carry + nx * curl)}px,${r1(toHome.y * carry + ny * curl)}px) rotate(${r1(s.spin * side * t)}deg) scale(${r2(size * flat)},${r2(size)})`,
      opacity,
    };
  });
  return { d: feelShapePath(set, x, y), fill: `url(#${feelGradientId(set, (i + (second ? 1 : 0)) % s.colours.length)})`, frames, ms, delay, easing: 'linear' };
};

/**
 * The two pieces ONE tile beside the surrounded home gives it: `set` is the winner's, (x, y) the
 * tile's centre, `toHome` the way from it to the home's centre, `beatMs` the smother beat they must
 * fit in (already at the game's speed), `i` the tile's place around the ring (they go one after
 * another, clockwise, like the closing taps).
 */
export const closingPieces = (set: TerritoryId, x: number, y: number, toHome: Direction, beatMs: number, i: number): FeelParticle[] => {
  const ms = Math.round(beatMs * 0.6);
  const wait = Math.max(0, Math.min(i, 5)) * beatMs * 0.06;
  return [
    inward(set, x, y, toHome, i, false, ms, Math.round(wait)),
    inward(set, x, y, toHome, i, true, ms, Math.round(wait + beatMs * 0.08)),
  ];
};
