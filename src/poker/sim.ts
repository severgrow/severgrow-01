// Poker duel: a whole bot-vs-bot duel, for tests and tuning. Pure.
import { deriveSeed, mulberry32 } from '../engine/prng.js';
import { botAction } from './bots.js';
import type { BotLevel } from './bots.js';
import { apply, newDuel, viewFor } from './duel.js';
import type { DuelState } from './types.js';

const BOT_STREAM = 1000;

export const playDuel = (seed: number, levels: readonly [BotLevel, BotLevel]): DuelState => {
  const rngs = [mulberry32(deriveSeed(seed, BOT_STREAM)), mulberry32(deriveSeed(seed, BOT_STREAM + 1))] as const;
  let s = newDuel(seed);
  for (let steps = 0; s.phase !== 'OVER'; steps++) {
    if (steps > 500) throw new Error('playDuel: too many moves');
    const p = s.toAct;
    s = apply(s, botAction(viewFor(s, p), levels[p], rngs[p]), p);
  }
  return s;
};
