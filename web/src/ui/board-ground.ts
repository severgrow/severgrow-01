// WHICH OF THE TEN BOARDS A MATCH IS PLAYED ON (owner, 2026-12-31: "board skins - remove selection --- tweak some of them
// to have 10 in total and assign them accordingly to each 10 levels in campaign -- in the rest of the games - practice and
// online - maybe choose randomly"). Nobody picks one: every ten levels have their own, and every other match gets one by
// chance. The chance is the match itself (its seed, or the online match's id), so a resumed game, a second look and both
// players of a duel see the same board, and nothing is stored. Pure: no storage, no clock, no page.
import { BACKGROUND_NAMES } from './forestAshData.js';

export type BoardGround = (typeof BACKGROUND_NAMES)[number];
/** The first ten levels' board, and the one on the table when no match says otherwise (the lessons, a replay). */
export const FIRST_GROUND: BoardGround = BACKGROUND_NAMES[0];

/** Levels 1-10 the first, 11-20 the second, up to 91-100 the tenth. */
export const groundForLevel = (level: number): BoardGround =>
  BACKGROUND_NAMES[Math.min(BACKGROUND_NAMES.length - 1, Math.max(0, Math.floor((level - 1) / 10)))] ?? FIRST_GROUND;

/** A match outside the campaign: any of the ten, all equally often, always the same for the same match. */
export const groundForMatch = (match: number | string): BoardGround => {
  let h = 0x811c9dc5;
  for (const c of String(match)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return BACKGROUND_NAMES[(h >>> 0) % BACKGROUND_NAMES.length] ?? FIRST_GROUND;
};
