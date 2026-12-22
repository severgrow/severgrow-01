/**
 * THE HOMES HAVE A CHARACTER (owner, 2026-12-22: "The tree leans towards danger, and the volcano
 * smoulders when it's losing. Supercell games live on characters, and ours barely react.").
 *
 * A home does two things, and between them it is perfectly still:
 *   IT HOLDS A POSE that says how its side is doing. It leans toward the enemy land that stands close
 *   to it, stands taller while its side leads, and sinks a little while it trails. The pose changes
 *   when the board changes and is then held: no loop.
 *   IT REACTS, once. It starts when an enemy tile lands beside it or its land is cut, throws its
 *   shoulders back when its side takes the lead, and sighs as its turn comes round while it trails:
 *   the volcano smoulders, a tree lets a leaf go.
 *
 * WHAT A HOME IS decides how it does all that: a plant bends, a mountain rumbles, water turns, a
 * machine drops on its springs, a storm whips round, the hole in space draws in. Its nature is read off
 * its set's own voice (ui/skin-accent.ts), so a new set gets a character without a line here.
 *
 * Pure: this file plans, homes/mount.ts plays. Everything comes from what both players can see.
 */
import { hexDistance, parseKey } from '../../../src/engine/index.js';
import type { Player, Tile } from '../../../src/engine/index.js';
import type { AccentKind } from '../ui/skin-accent.js';

export type Nature = 'plant' | 'mountain' | 'water' | 'machine' | 'storm' | 'hole';
const NATURES: Readonly<Record<AccentKind, Nature>> = {
  rustle: 'plant', pluck: 'plant', puff: 'plant', crackle: 'mountain', drip: 'water', blip: 'machine', hiss: 'storm', chime: 'hole',
};
export const natureOfVoice = (voice: AccentKind): Nature => NATURES[voice];

/** How a home's side is doing. */
export type Spirit = 'proud' | 'calm' | 'low';
/** Ahead or behind by this many points is a lead a player can see on the board. */
export const CLEAR_LEAD = 4;
/** This share of a home's open sides in enemy hands, and it is worried whatever the score. */
export const HEMMED = 0.6;
export const spiritOf = (mine: number, theirs: number, taken: number, openSides: number): Spirit =>
  openSides > 0 && taken / openSides >= HEMMED ? 'low' : mine - theirs >= CLEAR_LEAD ? 'proud' : theirs - mine >= CLEAR_LEAD ? 'low' : 'calm';

/** How much enemy land leans on a home from the side: -1 (all on its left) to 1 (all on its right). */
export const pressure = (
  board: Readonly<Record<string, Pick<Tile, 'owner'> | null | undefined>>, home: string, owner: Player, centre: (key: string) => { x: number; y: number },
): number => {
  const h = parseKey(home), at = centre(home);
  let sum = 0;
  for (const [key, tile] of Object.entries(board)) {
    if (!tile || tile.owner === owner) continue;
    const far = hexDistance(parseKey(key), h);
    if (far < 1 || far > 2) continue;
    const c = centre(key), dx = c.x - at.x;
    sum += (dx / (Math.hypot(dx, c.y - at.y) || 1)) * (far === 1 ? 0.7 : 0.35);
  }
  return Math.max(-1, Math.min(1, sum));
};

/** The held pose: `lean` in degrees (+ is to the right), `wide` and `tall` as scales about its foot. */
export type Pose = { lean: number; wide: number; tall: number };
const LEAN: Readonly<Record<Nature, number>> = { plant: 6, storm: 7, machine: 1.5, mountain: 0, water: 0, hole: 0 };
/** Homes that lie in the ground draw in or open out; the ones that stand grow or sink. */
export const liesFlat = (nature: Nature): boolean => nature === 'water' || nature === 'hole';
export const poseOf = (nature: Nature, spirit: Spirit, side: number): Pose => {
  const lean = r2(LEAN[nature] * side);
  const n = spirit === 'proud' ? 1 : spirit === 'low' ? -1 : 0;
  if (liesFlat(nature)) return { lean, wide: r2(1 + 0.03 * n), tall: r2(1 + 0.03 * n) };
  const give = nature === 'mountain' || nature === 'machine' ? 0.025 : 0.05;
  return { lean, wide: r2(1 - give * 0.5 * n), tall: r2(1 + give * n) };
};
const r2 = (v: number) => Math.round(v * 100) / 100 || 0;
/** In the page's y-down space a skew of +a carries what is above the foot to the LEFT. */
export const poseTransform = (p: Pose): string => `skewX(${r2(-p.lean)}deg) scale(${p.wide}, ${p.tall})`;

export type Beat = { ms: number; frames: Keyframe[] };
type Step = readonly [offset: number, lean: number, wide: number, tall: number, turn?: number, x?: number];
const beat = (ms: number, k: number, steps: readonly Step[]): Beat => ({
  ms,
  frames: steps.map(([offset, lean, wide, tall, turn = 0, x = 0]) => ({
    offset,
    transform: `translateX(${r2(x * k)}px) rotate(${r2(turn * k)}deg) skewX(${r2(-lean * k)}deg) scale(${r2(1 + (wide - 1) * k)}, ${r2(1 + (tall - 1) * k)})`,
    easing: 'cubic-bezier(0.3, 0, 0.25, 1)',
  })),
});

/** It starts back from what just landed or tore. `away`: +1 back to the right, -1 to the left. `k`: how hard. */
export const startle = (nature: Nature, away: number, k = 1): Beat => {
  const a = away || 1;
  switch (nature) {
    case 'mountain': return beat(520, k, [[0, 0, 1, 1], [0.12, 0, 1.02, 0.96, 0, 1.3], [0.28, 0, 1, 1.03, 0, -1.2], [0.44, 0, 1.01, 0.98, 0, 0.9], [0.62, 0, 1, 1.01, 0, -0.5], [0.8, 0, 1, 1, 0, 0.2], [1, 0, 1, 1]]);
    case 'water': return beat(620, k, [[0, 0, 1, 1], [0.24, 0, 0.92, 0.92, 9 * a], [0.62, 0, 1.03, 1.03, -3 * a], [1, 0, 1, 1]]);
    case 'machine': return beat(460, k, [[0, 0, 1, 1], [0.2, 0, 1.04, 0.9], [0.5, 0, 0.99, 1.03], [0.76, 0, 1, 0.99], [1, 0, 1, 1]]);
    case 'storm': return beat(560, k, [[0, 0, 1, 1], [0.18, 9 * a, 0.95, 1.03], [0.44, -6 * a, 1.04, 0.98], [0.72, 2.5 * a, 1, 1.01], [1, 0, 1, 1]]);
    case 'hole': return beat(620, k, [[0, 0, 1, 1], [0.26, 0, 0.89, 0.89, -7 * a], [0.62, 0, 1.04, 1.04, 2 * a], [1, 0, 1, 1]]);
    default: return beat(560, k, [[0, 0, 1, 1], [0.2, 7 * a, 1.03, 0.94], [0.5, -3 * a, 0.99, 1.03], [0.76, 1 * a, 1, 1], [1, 0, 1, 1]]);
  }
};
/** Its side has just taken a clear lead: it gathers itself, stands up, and settles. */
export const proud = (nature: Nature): Beat =>
  liesFlat(nature)
    ? beat(760, 1, [[0, 0, 1, 1], [0.2, 0, 0.95, 0.95, -4], [0.52, 0, 1.07, 1.07, 7], [1, 0, 1, 1]])
    : beat(720, nature === 'mountain' || nature === 'machine' ? 0.6 : 1, [[0, 0, 1, 1], [0.2, 0, 1.06, 0.92], [0.5, 0, 0.95, 1.1], [0.76, 0, 1.01, 0.985], [1, 0, 1, 1]]);
/** Its turn comes round and it trails: one slow breath out. */
export const sigh = (nature: Nature): Beat =>
  liesFlat(nature)
    ? beat(1500, 1, [[0, 0, 1, 1], [0.45, 0, 0.965, 0.965, -3], [1, 0, 1, 1]])
    : beat(1500, 1, [[0, 0, 1, 1], [0.24, 0, 0.99, 1.02], [0.6, 0, 1.02, 0.955], [1, 0, 1, 1]]);

/** The volcano's smoke: soft puffs that leave the crater one after the other, rise, swell and thin out. */
export type Puff = { x: number; r: number; delay: number; ms: number; frames: Keyframe[] };
export const PUFFS = 4;
export const smoulder = (f: number): Puff[] => Array.from({ length: PUFFS }, (_, i) => {
  const side = i % 2 ? -1 : 1, rise = 26 + i * 3;
  return {
    x: side * (1 + i * 0.5), r: 5 + (i % 3), delay: i * 230 * f, ms: 1700 * f,
    frames: [
      { offset: 0, opacity: 0, transform: 'translate(0px, 3px) scale(0.45)' },
      { offset: 0.22, opacity: 0.85, transform: `translate(${r2(side * 0.8)}px, ${r2(-rise * 0.28)}px) scale(0.8)` },
      { offset: 0.6, opacity: 0.5, transform: `translate(${r2(3 + side * 1.6)}px, ${r2(-rise * 0.68)}px) scale(1.35)` },
      { offset: 1, opacity: 0, transform: `translate(${r2(8 + side * 2)}px, ${-rise}px) scale(1.9)` },
    ],
  };
});
