// PACT bots (docs/PACT.md section 12): which of the three pacts a bot takes, and whether it goes
// gold. It weighs what each would be worth to it - how often it makes that pact going for it, times
// the plate's points, less the base points going for it costs - plus a little of its own character
// and a small seeded nudge so it does not always take the same one. Pure and deterministic.
import { mulberry32 } from '../../engine/index.js';
import { pactById } from '../../pact/index.js';
import type { PactPick } from '../../pact/index.js';

/** Per pact: made going for it (normal, gold) and the base points that cost (normal, gold). */
export type PactOdds = { p: number; gold: number; cost: number; goldCost: number };

/**
 * The bots' characters (src/bots/levels.ts): the rivals lean to pacts that suit how they play.
 *   10 Ironwood       fortress: its home, compact and strong
 *   11 Strangler Fig  siege: taking and their side; dislikes promises not to attack
 *   12 Night Bloom    patient: holds its Blooms and big cards, slow to strike; dislikes giving up its Bombs
 * Level 9 has no leaning: it takes what is worth most.
 */
export const LEANINGS: Record<number, { likes: readonly string[]; dislikes: readonly string[] }> = {
  10: { likes: ['hearth', 'stronghold', 'tight-knot', 'bastion', 'harden', 'hardwood'], dislikes: ['onslaught', 'invader'] },
  11: { likes: ['onslaught', 'invader'], dislikes: ['truce', 'gentle', 'mercy', 'pacifist'] },
  12: { likes: ['patience', 'truce', 'hardwood', 'high-hand'], dislikes: ['pacifist', 'onslaught'] },
};

/** Points a leaning is worth, the seeded nudge's size, and how much more gold must be worth than normal. */
export const LEANING = 1.5;
export const NUDGE = 1;
export const GOLD_MARGIN = 1;

/** What a plate is worth to the bot, in points per match. */
export const worthOf = (pact: string, gold: boolean, o: PactOdds): number => {
  const v = pactById(pact).value;
  return gold ? 2 * v * o.gold - v * (1 - o.gold) - o.goldCost : v * o.p - o.cost;
};

/**
 * The bot's pick from the three on the table. `odds` are its own measured odds (a pact it has none
 * for counts as made one time in three, at no cost); `seed` varies the choice between matches.
 */
export const choosePact = (level: number, offer: readonly string[], seed: number, odds: Record<string, PactOdds>): PactPick => {
  const rng = mulberry32(seed ^ 0x7ac7b0a7);
  const lean = LEANINGS[level];
  let best: PactPick = { pact: offer[0]!, gold: false };
  let bestWorth = -Infinity;
  for (const pact of offer) {
    const o = odds[pact] ?? { p: 1 / 3, gold: 1 / 3, cost: 0, goldCost: 0 };
    const leaning = lean?.likes.includes(pact) ? LEANING : lean?.dislikes.includes(pact) ? -LEANING : 0;
    const nudge = (rng() * 2 - 1) * NUDGE;
    const normal = worthOf(pact, false, o);
    const gold = pactById(pact).kind !== 'vow' && worthOf(pact, true, o) >= normal + GOLD_MARGIN;
    const worth = (gold ? worthOf(pact, true, o) : normal) + leaning + nudge;
    if (worth > bestWorth) {
      bestWorth = worth;
      best = { pact, gold };
    }
  }
  return best;
};
