/**
 * EACH SET'S INK: the one colour a set is remembered by where a picture is too small for its art
 * (the finish card's FINAL BOARD, logic/harvest.ts). Garden and Volcano are exactly the board's own
 * `--c-you` / `--c-bot`, so a Garden-against-Volcano game (and the live address, where skins are off)
 * looks as it always has. The others are their art's brightest mid-tone, light enough to read on the
 * dark plate; the final board still mixes each into its own dark ground and keeps the engraved edge
 * on the opponent's side, so the two never read apart by colour alone.
 */
import type { TerritoryId } from './forestAsh.js';

export const SKIN_INK: Readonly<Record<TerritoryId, string>> = Object.freeze({
  forest: '#7fcf8d',
  ash: '#ff6b4a',
  water: '#4fa3d6',
  toxic: '#a6d23c',
  cap: '#4fc9bb',
  dune: '#e8a24f',
  sakura: '#f08aae',
  void: '#a873f0',
});

/** The two CSS colours for a finish board: [yours, the opponent's]. */
export const finishInks = (sides: readonly [TerritoryId, TerritoryId]): { you: string; bot: string } =>
  ({ you: SKIN_INK[sides[0]], bot: SKIN_INK[sides[1]] });
