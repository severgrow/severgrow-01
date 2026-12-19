// PACT bots (docs/PACT.md section 12): which of the three pacts a bot takes, whether it goes gold and
// whether it bluffs. It weighs what each would be worth to it - how often it makes that pact going for
// it, times the plate's points, less the base points going for it costs - plus a little of its own
// character, then draws its pick from those worths (the best is likeliest, never certain), so a bot
// is not the same four plates every match. Pure and deterministic: the same seed, the same pick.
import { mulberry32 } from '../../engine/index.js';
import { pactById } from '../../pact/index.js';
import type { PactPick } from '../../pact/index.js';

/** Per pact: made going for it (normal, gold) and the base points that cost (normal, gold). */
export type PactOdds = { p: number; gold: number; cost: number; goldCost: number };

/**
 * The bots' characters (src/bots/levels.ts): the rivals lean to pacts that suit how they play.
 *   10 Ironwood       fortress: its home, the centre, strong tiles; dislikes leaving the gold (the centre is gold)
 *   11 Strangler Fig  siege: taking, cutting off, their home; dislikes promises not to attack
 *   12 Night Bloom    patient: holds its Blooms and big cards, slow to strike, keeps to its side;
 *                     dislikes giving up its Bombs
 * Level 9 has no leaning: it weighs worth alone.
 */
export const LEANINGS: Record<number, { likes: readonly string[]; dislikes: readonly string[] }> = {
  10: { likes: ['hearth', 'bastion', 'harden', 'hardwood', 'crown'], dislikes: ['onslaught', 'breach', 'modest'] },
  11: { likes: ['onslaught', 'invader', 'topple', 'breach', 'doorstep'], dislikes: ['truce', 'homebody', 'pacifist'] },
  12: { likes: ['patience', 'truce', 'hardwood', 'homebody'], dislikes: ['pacifist', 'onslaught'] },
};

/**
 * Each bot's temper at the table (owner, 2026-12-18: "gold about 40%, varied picks, an occasional
 * bluff"). `gold`: how readily it stakes gold on a goal or an end pact (more on a pact it makes
 * often, less on one it rarely makes); `bluff`: how often it opens playing like another pact.
 * Strangler Fig is bold and open, Night Bloom careful and sly, Ironwood steady.
 */
export const TEMPER: Record<number, { gold: number; bluff: number }> = {
  9: { gold: 0.4, bluff: 0.15 },
  10: { gold: 0.35, bluff: 0.1 },
  11: { gold: 0.5, bluff: 0.05 },
  12: { gold: 0.3, bluff: 0.3 },
};
const temperOf = (level: number) => TEMPER[level] ?? TEMPER[9]!;

/**
 * Points a leaning is worth. Owner, 2026-12-19: pacts pay 3-6 (they paid 6-9 in pact-0.8), so a
 * pact's worth to the bot is about 0.6 of what it was; LEANING and SPREAD shrank with it (from 1.5
 * and 2), so a bot picks as purposefully and as varied as it did.
 */
export const LEANING = 1;
/**
 * How varied the pick is: a pact SPREAD points worth less than the best is taken half as often as
 * the best (one 2 SPREAD points less, a quarter as often).
 */
export const SPREAD = 1.25;
/**
 * How much more readily the bot goes gold for each point gold is worth over a normal plate. Kept
 * small: the pacts where gold pays most (HARDEN, BASTION, HEARTH) are also the ones the bots pick
 * most, so at 0.05 the bots went gold on 49% of goal and end picks (Night Bloom 59%, against its
 * careful 30%). At 0.01, on real deals with the shipped odds: 42 / 35 / 51 / 36% (bots 9-12).
 */
export const GOLD_LEAN = 0.01;
/** The bot's gold chance always stays inside these. */
export const GOLD_RANGE: readonly [number, number] = [0.1, 0.8];
/** A bluff lasts up to the bot's own turn 3 or 4 (when a reader starts to call). */
export const BLUFF_TURNS: readonly [number, number] = [3, 4];

/** What a plate is worth to the bot, in points per match. */
export const worthOf = (pact: string, gold: boolean, o: PactOdds): number => {
  const v = pactById(pact).value;
  return gold ? 2 * v * o.gold - v * (1 - o.gold) - o.goldCost : v * o.p - o.cost;
};

/** How likely the bot is to go gold on this pact: its temper, leaning to gold where gold pays more. */
export const goldChance = (level: number, pact: string, o: PactOdds): number => {
  if (pactById(pact).kind === 'vow') return 0;
  const lean = temperOf(level).gold + GOLD_LEAN * (worthOf(pact, true, o) - worthOf(pact, false, o));
  return Math.min(GOLD_RANGE[1], Math.max(GOLD_RANGE[0], lean));
};

/** 2^(-q/4), exact on every machine (no Math.pow on fractions). */
const QUARTER = [1, 0.8408964152537145, 0.7071067811865476, 0.5946035575013605];
const halving = (q: number): number => QUARTER[q % 4]! / 2 ** Math.floor(q / 4);

/**
 * The bot's pick from the three on the table. `odds` are its own measured odds (a pact it has none
 * for counts as made one time in three, at no cost); `seed` varies the choice between matches.
 */
export const choosePact = (level: number, offer: readonly string[], seed: number, odds: Record<string, PactOdds>): PactPick => {
  const rng = mulberry32(seed ^ 0x7ac7b0a7);
  const lean = LEANINGS[level];
  const rows = offer.map((pact) => {
    const o = odds[pact] ?? { p: 1 / 3, gold: 1 / 3, cost: 0, goldCost: 0 };
    const g = goldChance(level, pact, o);
    const leaning = lean?.likes.includes(pact) ? LEANING : lean?.dislikes.includes(pact) ? -LEANING : 0;
    return { pact, g, worth: g * worthOf(pact, true, o) + (1 - g) * worthOf(pact, false, o) + leaning };
  });
  const top = Math.max(...rows.map((r) => r.worth));
  // weights in quarter-halvings below the best (capped: a hopeless pact is still possible, just rare)
  const w = rows.map((r) => halving(Math.min(64, Math.round((4 * (top - r.worth)) / SPREAD))));
  let x = rng() * w.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < rows.length - 1 && x >= w[i]!) x -= w[i++]!;
  const row = rows[i]!;
  return { pact: row.pact, gold: rng() < row.g };
};

/** The bot's bluff for a match: a decoy from the other pacts on the table and the own turn it ends, or none. */
export type Bluff = { decoy: string; until: number };

/**
 * Whether the bot opens with a bluff (by its temper, seeded) and what it fakes: one of the other
 * two pacts on the table. A gold plate is never a vow, so a gold bot fakes only a goal or an end pact.
 */
export const chooseBluff = (level: number, offer: readonly string[], pick: PactPick, seed: number): Bluff | null => {
  const rng = mulberry32(seed ^ 0x0b1ff5ed);
  if (rng() >= temperOf(level).bluff) return null;
  const decoys = offer.filter((id) => id !== pick.pact && !(pick.gold && pactById(id).kind === 'vow'));
  if (!decoys.length) return null;
  const decoy = decoys[Math.floor(rng() * decoys.length)]!;
  return { decoy, until: rng() < 0.5 ? BLUFF_TURNS[0] : BLUFF_TURNS[1] };
};
