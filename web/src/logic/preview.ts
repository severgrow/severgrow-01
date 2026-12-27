// What a move would do, before it is played: ghost tiles in the exact places they
// grow, a short result chip, and a warning when it opens a big cut for the bot.
// Read-only: uses the engine's public planning functions and never changes the view.
import { coordKey, planBloom, planSprout } from '../../../src/engine/index.js';
import type { Action, Player, View } from '../../../src/engine/index.js';
import { simulate, threats } from '../../../src/bots/evaluate.js';
import { OPP } from '../../../src/strings.js';

export type Ghost = { key: string; strength: number; replaces: boolean };
export type Preview = {
  ghosts: Ghost[];
  placed: number;
  replaced: number;
  cuts: number;
  /** Bot tiles this move would cut off (not counting the ones it replaces). */
  cutKeys: string[];
  wins: boolean;
  points: number;
  chip: string;
  warning: string | null;
  /** v0.5: a short line under the chip (Strengthen: what it does and does not do). */
  note?: string;
};

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const chipText = (p: { placed: number; replaced: number; cuts: number; wins: boolean; points?: number }): string => {
  const parts = [`+${plural(p.placed, 'tile')}`];
  if (p.replaced > 0) parts.push(`overgrows ${p.replaced}`);
  if (p.cuts > 0) parts.push(`cuts ${p.cuts}`);
  if (p.wins) parts.push('wins the game');
  const text = parts.join(', ');
  return p.points === undefined || p.wins ? text : `${text} · ${p.points >= 0 ? '+' : '−'}${plural(Math.abs(p.points), 'point')}`;
};

export const previewMove = (v: View, a: Action): Preview | null => {
  if (a.t !== 'Bloom' && a.t !== 'Sprout') return null;
  const p = v.player;
  const opp: Player = p === 0 ? 1 : 0;
  const plan = a.t === 'Bloom' ? planBloom(v, p, v.hand, a.cards, a.hexes) : planSprout(v, p, v.hand, a.card, a.coord);
  const sim = simulate(v, a)!;
  if (plan.strengthen) {
    const t = plan.tiles[0]!;
    return {
      ghosts: [{ key: coordKey(t.coord), strength: t.strength, replaces: false }],
      placed: 0,
      replaced: 0,
      cuts: 0,
      cutKeys: [],
      wins: false,
      points: 0,
      chip: `Strengthen ${plan.strengthen.from} → ${t.strength}`,
      warning: null,
      note: 'No points; harder to overgrow (not to cut)',
    };
  }
  const ghosts = plan.tiles.map((t) => {
    const key = coordKey(t.coord);
    return { key, strength: t.strength, replaces: v.board[key]?.owner === opp };
  });
  // Face Down: an enemy tile with no number to see is a fight, so nothing past it is promised.
  const fights = ghosts.filter((g) => g.replaces && v.board[g.key]!.strength === 0).length;
  const before = threats(v, p)[0]?.loss ?? 0;
  const after = threats({ config: v.config, terrain: v.terrain, board: sim.board }, p)[0]?.loss ?? 0;
  const core = { placed: sim.placed, replaced: sim.taken, cuts: fights ? 0 : sim.botCut, wins: !fights && sim.wins };
  const grown = new Set(ghosts.map((g) => g.key));
  const cutKeys = fights ? [] : Object.keys(v.board).filter((k) => v.board[k]?.owner === opp && !grown.has(k) && !sim.board[k]);
  return {
    ghosts,
    ...core,
    cutKeys,
    points: fights ? 0 : sim.points,
    chip: fights ? `${fights === 1 ? 'Attack' : `${fights} attacks`}: the higher number wins` : chipText({ ...core, points: sim.points }),
    warning: !fights && after > before && !sim.wins ? `${OPP.The} could cut ${after} of your tiles.` : null,
  };
};
