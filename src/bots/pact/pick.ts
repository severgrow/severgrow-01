// PACT bots (docs/PACT.md section 12): which of the three pacts a bot takes at the start of its own
// turn 3, and whether it bluffs. It weighs what each would be worth to it - how often it makes that
// pact going for it, times the plate's points, less the base points going for it costs - plus how far
// along the board already is and a little of its own character, then draws its pick from those worths
// (the best is likeliest, never certain), so a bot is not the same three plates every match. Pure and
// deterministic: the same seed, the same pick.
import { mulberry32 } from '../../engine/index.js';
import type { Player, State } from '../../engine/index.js';
import { pactById } from '../../pact/index.js';
import type { SeatLedger } from '../../pact/index.js';
import { shapeOf } from './play.js';

/** Per pact: how often the bot makes it going for it, and the base points that cost. */
export type PactOdds = { p: number; cost: number };

/**
 * The bots' characters (src/bots/levels.ts): the rivals lean to pacts that suit how they play.
 *   10 Ironwood       fortress: its home, the centre, strong tiles; dislikes leaving the gold (the centre is gold)
 *   11 Strangler Fig  siege: taking, cutting off, their home; dislikes promises not to attack
 *   12 Night Bloom    patient: holds its Blooms and big cards, slow to strike, keeps to its side;
 *                     dislikes giving up its Bombs
 * Level 9 has no leaning: it weighs worth alone.
 */
export const LEANINGS: Record<number, { likes: readonly string[]; dislikes: readonly string[] }> = {
  10: { likes: ['hearth', 'hardwood', 'crown'], dislikes: ['invader', 'modest'] },
  11: { likes: ['invader', 'topple', 'doorstep'], dislikes: ['homebody', 'pacifist'] },
  12: { likes: ['hardwood', 'homebody', 'modest'], dislikes: ['pacifist', 'topple'] },
};

/** How often each bot opens playing like another pact: Strangler Fig is open, Night Bloom sly. */
export const BLUFFS: Record<number, number> = { 9: 0.15, 10: 0.1, 11: 0.05, 12: 0.3 };

/** Points a leaning is worth. */
export const LEANING = 1;
/** Points a goal or an end pact already done on the board is worth at the pick (half done, half of it). */
export const HEAD_START = 1.5;
/**
 * How varied the pick is: a pact SPREAD points worth less than the best is taken half as often as
 * the best (one 2 SPREAD points less, a quarter as often).
 */
export const SPREAD = 1.25;
/** A bluff lasts up to the bot's own turn 4 or 5 (when a reader starts to call). */
export const BLUFF_TURNS: readonly [number, number] = [4, 5];

/** What a plate is worth to the bot, in points per match. */
export const worthOf = (pact: string, o: PactOdds): number => pactById(pact).value * o.p - o.cost;

/** 2^(-q/4), exact on every machine (no Math.pow on fractions). */
const QUARTER = [1, 0.8408964152537145, 0.7071067811865476, 0.5946035575013605];
const halving = (q: number): number => QUARTER[q % 4]! / 2 ** Math.floor(q / 4);

/** Where the match stands at the pick, for the head start: the seat's own ledger and the board. */
export type PickSeen = { me: SeatLedger; s: State; seat: Player };

/**
 * The bot's pick from the three on the table. `odds` are its own measured odds (a pact it has none
 * for counts as made one time in three, at no cost); `seed` varies the choice between matches.
 */
export const choosePact = (level: number, offer: readonly string[], seed: number, odds: Record<string, PactOdds>, at?: PickSeen): string => {
  const rng = mulberry32(seed ^ 0x7ac7b0a7);
  const lean = LEANINGS[level];
  const worth = offer.map((pact) => {
    const o = odds[pact] ?? { p: 1 / 3, cost: 0 };
    const leaning = lean?.likes.includes(pact) ? LEANING : lean?.dislikes.includes(pact) ? -LEANING : 0;
    const start = at && pactById(pact).kind !== 'vow' ? HEAD_START * shapeOf(pact, at.me, at.s, at.seat) : 0;
    return worthOf(pact, o) + leaning + start;
  });
  const top = Math.max(...worth);
  // weights in quarter-halvings below the best (capped: a hopeless pact is still possible, just rare)
  const w = worth.map((x) => halving(Math.min(64, Math.round((4 * (top - x)) / SPREAD))));
  let x = rng() * w.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < offer.length - 1 && x >= w[i]!) x -= w[i++]!;
  return offer[i]!;
};

/** The bot's bluff for a match: a decoy from the other pacts on the table and the own turn it ends, or none. */
export type Bluff = { decoy: string; until: number };

/** Whether the bot opens with a bluff (seeded) and what it fakes: one of the other two pacts on the table. */
export const chooseBluff = (level: number, offer: readonly string[], pick: string, seed: number): Bluff | null => {
  const rng = mulberry32(seed ^ 0x0b1ff5ed);
  if (rng() >= (BLUFFS[level] ?? BLUFFS[9]!)) return null;
  const decoys = offer.filter((id) => id !== pick);
  if (!decoys.length) return null;
  const decoy = decoys[Math.floor(rng() * decoys.length)]!;
  return { decoy, until: rng() < 0.5 ? BLUFF_TURNS[0] : BLUFF_TURNS[1] };
};
