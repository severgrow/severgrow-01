/**
 * EACH SET'S INK: the one colour a set is remembered by where a picture is too small for its art
 * (the finish card's FINAL BOARD, logic/harvest.ts). Garden and Volcano are exactly the board's own
 * `--c-you` / `--c-bot`, so a Garden-against-Volcano game (and a guest's, who has no skins)
 * looks as it always has. The others are their art's brightest mid-tone, light enough to read on the
 * dark plate; the final board still mixes each into its own dark ground and keeps the engraved edge
 * on the opponent's side, so the two never read apart by colour alone.
 */
import type { TerritoryId } from './forestAsh.js';
import { CVD_KINDS, deltaE, simulate } from '../logic/colorcheck.js';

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

/**
 * How much of the opponent's ink its FINAL BOARD tiles carry, in percent (the rest is near-black).
 * 58 is the signed-off look (owner, 2026-11-16). Some pairs of sets meet as near-twins for a
 * colour-blind player (Ocean against Sakura under protanopia was 1.6 apart), so the opponent's tiles
 * step darker, 2% at a time, until both sides stay 12 apart (CIE76) under all three kinds
 * (2026-12-16). Darker, never another colour: the set still reads as itself.
 */
export const finishThemInk = (you: string, bot: string): number => {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a: string, pa: number, b: string) =>
    '#' + rgb(a).map((v, i) => Math.round(v * pa + rgb(b)[i]! * (1 - pa)).toString(16).padStart(2, '0')).join('');
  const mine = mix(you, 0.46, '#28351a');
  const apart = (pct: number) => {
    const theirs = mix(bot, pct / 100, '#0e0f10');
    return Math.min(...CVD_KINDS.map((k) => deltaE(simulate(mine, k), simulate(theirs, k))));
  };
  let pct = 58;
  while (pct > 24 && apart(pct) < 12) pct -= 2;
  return pct;
};
