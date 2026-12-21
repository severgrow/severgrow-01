/**
 * A REAL WINNING MOMENT ON THE RESULT CARD (owner, 2026-12-21). A won game's card was a lost game's
 * card with a warmer title. Now the land that won takes the card too:
 *
 *  - the card's one glow is the set's ink (moments.css reads `--go-ink`);
 *  - my land on the final-board stamp lights up from my home outward, ring by ring: the board's own
 *    finish wave (break.ts), carried onto the card;
 *  - one burst of the set's material leaves the title, thrown wide and low, then does what that
 *    material does (petals fall, embers rise, the Void takes its stars back).
 *
 * A loss and a draw get nothing new. This file only PLANS: pure, fixed, no clock. A set is read
 * through the break it already has, so a new tile set needs nothing here. mount.ts draws it.
 */
import type { TerritoryId } from '../ui/forestAsh.js';
import type { FeelParticle } from '../ui/skin-feel.js';
import { breakPieces } from './break.js';
import type { Direction } from './break.js';

/** The pieces the title's burst makes: one Bomb's break, the game's own full measure. */
export const CARD_PIECES = 12;
/** The whole wave on the stamp is over by here at Normal speed, however big the land. */
export const CARD_WAVE_MS = 900;
/** The burst leaves the title this long after the card appears (the title has arrived by then). */
export const CARD_BURST_AT_MS = 320;

/** The card's own fade-in (0.4 s) is most of the way up before the first tile lights. */
const LEAD_MS = 300;
const LIT_MS = 260;
const RING_MS = 60;

export type CardCell = { q: number; r: number; owner: number; joined: boolean; home: boolean };
/**
 * The stamp's wave: one beat for each of MY joined tiles (display seat 0), in the order the stamp
 * draws them (logic/harvest.ts `harvestSvg`, the `hv-you` group). A tile waits dim, then comes up
 * to the stamp's own look; my home first, then each ring. Opacity only.
 */
export const cardWave = (cells: readonly CardCell[], f: number): { delays: number[]; frames: Keyframe[]; ms: number } => {
  const mine = cells.filter((c) => c.owner === 0 && c.joined);
  const home = mine.find((c) => c.home) ?? mine[0];
  const rings = mine.map((c) => {
    const dq = c.q - home!.q, dr = c.r - home!.r;
    return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
  });
  const far = Math.max(1, ...rings);
  const step = Math.min(RING_MS, (CARD_WAVE_MS - LEAD_MS - LIT_MS) / far);
  return {
    delays: rings.map((r) => Math.round((LEAD_MS + r * step) * f)),
    frames: [{ offset: 0, opacity: 0.22 }, { offset: 1, opacity: 1 }],
    ms: LIT_MS * f,
  };
};

/** Where the title throws its pieces, px on the card: wide and low, three to each side. */
const REACH = 64;
const CARD_DIRECTIONS: readonly Direction[] = [
  [1, -0.22], [-1, -0.22], [0.62, -0.5], [-0.62, -0.5], [0.8, 0.12], [-0.8, 0.12],
].map(([x, y]) => ({ x: x! * REACH, y: y! * REACH }));

/** The title's burst: `set`'s material from (x, y) on the card, `f` the game's time scale. */
export const cardBurst = (set: TerritoryId, x: number, y: number, f: number): FeelParticle[] =>
  breakPieces(set, x, y, f, CARD_PIECES, CARD_DIRECTIONS);
