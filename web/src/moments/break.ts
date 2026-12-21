/**
 * A BOMB BREAKS A TILE INTO WHAT IT IS MADE OF (owner, 2026-12-20: the big moments "special and
 * unique to Futasaku"). Until now a Bomb threw the same 18 star sparks in every set. Here the struck
 * tile's own material flies: Garden leaves, Volcano embers, Ocean droplets, Toxic bubbles, Cap
 * spores, Dune sand, Sakura petals, Void stars: thrown hard toward the six neighbouring hexes, then
 * left to do what that material does (leaves flutter down, embers rise and die, the Void takes its
 * stars back).
 *
 * This file only PLANS: pure, fixed, no clock. The shapes, colours and light are the ones a set's
 * landings already use (ui/skin-feel.ts), so a set has one material, seen small when a tile lands
 * and seen whole when one breaks. moments/mount.ts draws the plan.
 */
import { S, SQ3 } from '../ui/geom.js';
import type { TerritoryId } from '../ui/forestAsh.js';
import { SKIN_INK } from '../ui/skin-ink.js';
import { feelGradientId, feelShapePath, SKIN_FEEL } from '../ui/skin-feel.js';
import type { FeelParticle, SkinFeel } from '../ui/skin-feel.js';

/** The most pieces one break makes: two to each neighbouring hex. Fewer than the sparks they replace. */
export const BREAK_PIECES = 12;
/** A piece's size against its drawing (a landing's particles are 0.75: a break is the bigger moment). */
export const BREAK_SIZE = 0.9;

export type Direction = { x: number; y: number };
/** From a hex to its six neighbours on the upright board, in board units. */
export const POINTY_DIRECTIONS: readonly Direction[] = [0, 1, 2, 3, 4, 5].map((i) => {
  const a = (i * Math.PI) / 3;
  return { x: Math.cos(a) * S * SQ3, y: Math.sin(a) * S * SQ3 };
});

/**
 * What each material does once the Bomb has thrown it. `reach` is how far the throw carries (1 = to
 * the neighbouring hex's centre), `flat` squashes the throw toward the ground (sand), `drift` is px
 * of rise (+) or fall (-) afterwards, `pull` draws the piece back to where the tile was (the Void).
 */
export type BreakNature = {
  how: string; reach: number; flat: number; drift: number; pull: number; ms: number;
  /** The piece's size against a landing's drawing of it (sand breaks into grains). Default 1. */
  size?: number;
  /** Start and end size, where a break differs from a landing (the Void's stars shrink going back in). */
  grow?: readonly [number, number];
};
/**
 * The eight breaks tuned by eye. OPTIONAL: a set with no entry here breaks by its own landing feel
 * (`natureFromFeel`), so a new tile set needs nothing from this file (owner, 2026-12-21: "i want to
 * be able to easily add new skins"). Add an entry only to polish a set's break.
 */
export const BREAK_NATURE: Readonly<Partial<{ [K in TerritoryId]: BreakNature }>> = {
  forest: { how: 'leaves burst out and flutter down', reach: 1, flat: 1, drift: -24, pull: 0, ms: 1000 },
  ash: { how: 'embers spit out, rise and die', reach: 0.72, flat: 1, drift: 44, pull: 0, ms: 940 },
  water: { how: 'a splash: droplets jump out and fall', reach: 0.95, flat: 1, drift: -30, pull: 0, ms: 760 },
  toxic: { how: 'bubbles wobble up, swelling', reach: 0.66, flat: 1, drift: 36, pull: 0, ms: 900 },
  cap: { how: 'a cloud of spores drifts off', reach: 0.9, flat: 1, drift: 16, pull: 0, ms: 1040 },
  dune: { how: 'sand is blown low and wide', reach: 1.25, flat: 0.42, drift: -5, pull: 0, ms: 720, size: 0.72 },
  sakura: { how: 'petals scatter and tumble down', reach: 1, flat: 1, drift: -28, pull: 0, ms: 1040 },
  void: { how: 'stars fly out and fall back into the hole', reach: 1.05, flat: 1, drift: 0, pull: 0.85, ms: 860, grow: [1, 0.25] },
};

/**
 * A break for a set nobody has tuned, read off how its tiles LAND (ui/skin-feel.ts): what rises on
 * landing rises (embers, bubbles), what falls falls a little further (leaves, droplets), and it
 * lasts a little longer than a landing, never longer than the longest tuned break.
 */
export const natureFromFeel = (feel: Pick<SkinFeel, 'look' | 'lift' | 'ms'>): BreakNature => ({
  how: `${feel.look} break away`,
  reach: feel.lift > 30 ? 0.7 : 1,
  flat: 1,
  drift: Math.round(feel.lift >= 0 ? feel.lift * 0.85 : feel.lift * 1.5),
  pull: 0,
  ms: Math.min(1040, Math.max(600, Math.round((feel.ms * 1.12) / 10) * 10)),
});
/** The set's break: its tuned one, or the one its landing feel gives it. */
export const natureOf = (set: TerritoryId, tuned: Readonly<Partial<{ [K in TerritoryId]: BreakNature }>> = BREAK_NATURE): BreakNature =>
  tuned[set] ?? natureFromFeel(SKIN_FEEL[set]);

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
/** The throw is over by here; the rest of a piece's life is its material's own. */
const THROWN = 0.24;
const STEPS = [0, 0.08, THROWN, 0.42, 0.6, 0.8, 1] as const;

const turned = (d: Direction, by: number): Direction =>
  ({ x: d.x * Math.cos(by) - d.y * Math.sin(by), y: d.x * Math.sin(by) + d.y * Math.cos(by) });

/** One piece of `set`, thrown from (x, y) along `to` (board units to a neighbouring hex's centre). */
const piece = (set: TerritoryId, x: number, y: number, to: Direction, i: number, near: boolean, ms: number, delay: number, big = 1): FeelParticle => {
  const s = SKIN_FEEL[set];
  const nature = natureOf(set);
  const z = near ? 0.8 : 1.12;
  const reach = nature.reach * (near ? 0.56 : 0.96) * (0.9 + 0.1 * ((i * 7) % 5) / 4);
  const side = i % 2 ? -1 : 1;
  const peak = near ? 0.72 : 0.88;
  const [g0, g1] = nature.grow ?? s.grow;
  const frames: Keyframe[] = STEPS.map((t) => {
    // thrown: nearly all the way out in the first tenth of its life
    const thrown = 1 - (1 - Math.min(t / THROWN, 1)) ** 3;
    // then its own nature, slow to start
    const after = t <= THROWN ? 0 : ((t - THROWN) / (1 - THROWN)) ** 1.6;
    const carry = reach * thrown * (1 + 0.1 * after) * (1 - nature.pull * after);
    const px = to.x * carry + side * s.sway * Math.sin(after * Math.PI * 1.5);
    const py = to.y * carry * nature.flat - nature.drift * z * after;
    const size = (g0 + (g1 - g0) * t) * z * BREAK_SIZE * (nature.size ?? 1) * big;
    const flat = s.flips ? Math.max(0.18, Math.abs(Math.cos(t * Math.PI * s.flips + i))) : 1;
    const opacity = t === 0 || t === 1 ? 0 : t >= 0.8 ? r2(peak * 0.55) : peak;
    return {
      offset: t,
      transform: `translate(${r1(px)}px,${r1(py)}px) rotate(${r1(s.spin * side * t)}deg) scale(${r2(size * flat)},${r2(size)})`,
      opacity,
    };
  });
  return {
    d: feelShapePath(set, x, y),
    fill: `url(#${feelGradientId(set, i % s.colours.length)})`,
    frames,
    ms,
    delay,
    // the keyframes carry the curve: a hard throw, then the drift
    easing: 'linear',
  };
};

/**
 * The pieces of a `set` tile broken by a Bomb at (x, y): at most `n`, `f` the game's time scale
 * (2 = half speed), `directions` the way to the six neighbours on this board. The first six go one
 * to each neighbour and far; the next six go nearer and a little off the line, so twelve never read
 * as six doubled. Far pieces come first in the list, so near ones draw over them.
 */
export const breakPieces = (
  set: TerritoryId, x: number, y: number, f: number, n: number = BREAK_PIECES, directions: readonly Direction[] = POINTY_DIRECTIONS,
): FeelParticle[] => {
  const count = Math.max(0, Math.min(Math.round(n), BREAK_PIECES));
  const out: FeelParticle[] = [];
  for (let i = 0; i < count; i++) {
    const near = i >= 6;
    out.push(piece(set, x, y, turned(directions[i % 6]!, near ? 0.36 : 0), i, near, natureOf(set).ms * f, (near ? 28 : 0) * f + (i % 6) * 5 * f));
  }
  return out;
};

/** The most pieces one Blast throws in all, and the most emptied hexes that keep a glow. */
export const BLAST_PIECES = 18;
export const BLAST_GLOWS = 6;
/**
 * The pieces of ONE `set` tile destroyed by a Blast: one or two, thrown AWAY from the Blast (`away`:
 * from the Blast's centre toward this tile, the length of one hex step), the first far and a little
 * to one side, the second nearer and to the other. The land is thrown outward, each tile as what it
 * is. Far first.
 */
export const blastPieces = (set: TerritoryId, x: number, y: number, away: Direction, f: number, n = 2, big = 1): FeelParticle[] => {
  const ms = natureOf(set).ms * f;
  const out = [piece(set, x, y, turned(away, -0.2), 0, false, ms, 0, big)];
  if (n >= 2) out.push(piece(set, x, y, turned(away, 0.32), 1, true, ms, 24 * f, big));
  return n >= 1 ? out : [];
};

/**
 * The most pieces one Cut throws in all, and for a cut of MY tiles. Ten, not more: the Cut is the
 * costliest moment, and these take the place of its grey motes (one a tile on a Big or Huge cut)
 * about one for one. Fourteen measured +5% work on a Huge cut (motion-cost, 2026-12-21).
 */
export const CUT_PIECES = 10;
/** A cut-off tile's piece lives this share of a Bomb's: about as long as the mote it replaces. */
export const CUT_LIFE = 0.7;
export const CUT_PIECES_MINE = 6;
/** From this many tiles a cut is a big one: the same few pieces are drawn larger (no more of them, so
 *  no more work), and the cut speaks twice (mount.ts). */
export const CUT_BIG = 5;
export const CUT_BIG_SIZE = 1.35;
/**
 * THE CUT: each cut-off `set` tile lets go of its own material as it falls, thrown AWAY from the cut
 * (`away`: from the cut toward this tile, one hex step long), `delay` ms after the cut starts. Two
 * pieces a tile while `cap` allows it, one for a wide cut, and only the tiles that fall first once
 * even that is too many: the rest keep their plain fold.
 */
export const cutPieces = (
  set: TerritoryId, tiles: readonly { x: number; y: number; away: Direction; delay: number }[], f: number, cap: number = CUT_PIECES,
): FeelParticle[] => {
  const first = [...tiles].sort((a, b) => a.delay - b.delay).slice(0, cap);
  const per = first.length * 2 <= cap ? 2 : 1;
  const big = tiles.length >= CUT_BIG ? CUT_BIG_SIZE : 1;
  return first.flatMap((t) => blastPieces(set, t.x, t.y, t.away, f * CUT_LIFE, per, big).map((p) => ({ ...p, delay: t.delay + p.delay })));
};

/**
 * THE WINNING FINISH: the winner's land takes the board. From the winner's home outward, ring by
 * ring, each of their tiles lifts one piece of its own material (thrown away from the home), after
 * the home itself has burst to its six neighbours. At most this many pieces in all: fewer than the
 * 36 sparks the old flourish spent at the home.
 */
export const FINISH_PIECES = 24;

export type BreakGlow = { colour: string; frames: Keyframe[]; ms: number };
/**
 * What the emptied hex keeps for a second: a soft light in the set's own ink (ui/skin-ink.ts), so
 * the board remembers WHAT stood there. Opacity only: this is also the whole moment for a player who
 * asked for no motion.
 */
export const breakGlow = (set: TerritoryId, f: number): BreakGlow => ({
  colour: SKIN_INK[set],
  frames: [{ offset: 0, opacity: 0 }, { offset: 0.14, opacity: 0.56 }, { offset: 0.5, opacity: 0.22 }, { offset: 1, opacity: 0 }],
  ms: 1100 * f,
});
export const breakGlowId = (set: TerritoryId) => `moment-glow-${set}`;

/** The room light's tint for this break: the set's ink at the house light's own strength (a bloom
 *  ink is `rgba(r,g,b,.30)` in player/light.ts). */
export const breakTint = (set: TerritoryId): string => {
  const c = SKIN_INK[set];
  return `rgba(${[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(',')},.30)`;
};
