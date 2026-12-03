/**
 * THE PRACTICE OPPONENT'S SKIN (owner, 2026-12-03: "have the practice give opponent a random skin
 * (except for void - that's a special one)").
 *
 * A practice game's computer opponent wears one of the sets at random: never Void, and never the
 * player's own set (so the contrast rule never has to step in). The game's seed decides, so the same
 * game always shows the same opponent: a resumed game keeps it, and nothing here reads a clock or a
 * random source. Campaign, tutorials and every other match keep the rival rule (ui/skinChoice.ts).
 */
import { SKIN_IDS, type SkinId } from './skin-ids.js';

/** The sets a practice opponent can wear: all but Void, the special one. */
export const PRACTICE_SKIN_POOL: readonly SkinId[] = SKIN_IDS.filter((id) => id !== 'void');

/** A well-mixed 32-bit hash of the seed, so neighbouring seeds pick unrelated sets. */
const mix = (seed: number): number => {
  let h = (Math.floor(seed) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};

/** The practice opponent's set for the game with this seed, when the player wears `mine`. */
export const practiceOpponentSkin = (mine: SkinId, seed: number): SkinId => {
  const pool = PRACTICE_SKIN_POOL.filter((id) => id !== mine);
  return pool[mix(seed) % pool.length]!;
};
