// Poker duel bots (docs/game/POKER.md, Bots): legal, deterministic, blind to the player's cards, and
// Hard beats Easy most of the time.
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/engine/prng.js';
import { BOT_LEVELS, apply, bestHand, botAction, duelResult, legalActions, newDuel, playDuel, viewFor } from '../../src/poker/index.js';
import type { BotLevel, DuelState, PAction } from '../../src/poker/index.js';

const isLegal = (s: DuelState, a: PAction): boolean => {
  try {
    apply(s, a, s.toAct);
    return true;
  } catch {
    return false;
  }
};

describe('poker bots', () => {
  it.each(BOT_LEVELS.flatMap((a) => BOT_LEVELS.map((b) => [a, b] as [BotLevel, BotLevel])))('%s vs %s: every move legal, the duel ends', (a, b) => {
    for (let seed = 1; seed <= 15; seed++) {
      const levels = [a, b] as const;
      const rngs = [mulberry32(seed * 2), mulberry32(seed * 2 + 1)];
      let s = newDuel(seed);
      let steps = 0;
      while (s.phase !== 'OVER') {
        const p = s.toAct;
        const act = botAction(viewFor(s, p), levels[p], rngs[p]!);
        expect(isLegal(s, act), JSON.stringify(act)).toBe(true);
        s = apply(s, act, p);
        expect(++steps).toBeLessThan(200);
      }
      expect(s.history).toHaveLength(3);
    }
  });

  it('a whole bot duel is deterministic', () => {
    expect(JSON.stringify(playDuel(31, ['hard', 'medium']))).toBe(JSON.stringify(playDuel(31, ['hard', 'medium'])));
  });

  it('the bot decides from its own view only (the player cards do not matter)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = newDuel(seed);
      const other = s.toAct === 0 ? 1 : 0;
      const swapped: DuelState = { ...s, hands: other === 0 ? [s.deck.slice(0, 2), s.hands[1]] : [s.hands[0], s.deck.slice(0, 2)] };
      for (const lv of BOT_LEVELS) {
        const a1 = botAction(viewFor(s, s.toAct), lv, mulberry32(seed));
        const a2 = botAction(viewFor(swapped, s.toAct), lv, mulberry32(seed));
        expect(a2).toEqual(a1);
      }
    }
  });

  it('Easy stakes only with a pair or better, and never folds when it could check', () => {
    let stakes = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const rng = mulberry32(seed);
      let s = newDuel(seed);
      while (s.phase !== 'OVER') {
        const v = viewFor(s, s.toAct);
        const act = botAction(v, 'easy', rng);
        if (act.t === 'Stake') {
          stakes++;
          expect(bestHand([...v.hand, ...v.community]).category).not.toBe('highCard');
        }
        if (act.t === 'Fold') expect(legalActions(s).some((x) => x.t === 'Check')).toBe(false);
        s = apply(s, act, s.toAct);
      }
    }
    expect(stakes).toBeGreaterThan(0);
  });

  it('Hard beats Easy most of the time', () => {
    let hard = 0;
    const N = 400;
    for (let i = 0; i < N; i++) {
      const hardSeat = i % 2;
      const levels: [BotLevel, BotLevel] = hardSeat === 0 ? ['hard', 'easy'] : ['easy', 'hard'];
      const end = playDuel(1000 + i, levels);
      if (duelResult(end.board).winner === hardSeat) hard++;
    }
    expect(hard / N).toBeGreaterThan(0.5);
  });
});
