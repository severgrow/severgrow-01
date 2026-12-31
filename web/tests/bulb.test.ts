// The bulb (web/src/logic/bulb.ts, docs/game/BULB.md): judged over whole simulated games. Every answer is a legal move or
// a true danger, every line is short and names a card or a tile, and nothing hidden is read.
import { describe, expect, it } from 'vitest';
import { apply, coordKey, legalActions, newMatch, viewFor } from '../../src/engine/index.js';
import type { Action, View } from '../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../src/bots/levels.js';
import { cutLoss, simulate } from '../../src/bots/evaluate.js';
import { bulbGlow, bulbIdeas, dangers, explain, ruleOf } from '../src/logic/bulb.js';
import type { Idea } from '../src/logic/bulb.js';
import { bulbMoves } from '../src/logic/bulb-moves.js';

type Seen = { v: View; legal: Action[]; moves: ReturnType<typeof bulbMoves>; ideas: Idea[]; seed: number };
/** Whole games: seat 0 does what the bulb says, seat 1 is the level 5 opponent (or the other way round). */
const play = (games: number, from = 500) => {
  const seen: Seen[] = [];
  let won = 0;
  for (let g = 0; g < games; g++) {
    const seat = g % 2;
    let s = newMatch(from + (g >> 1));
    while (s.phase !== 'GAME_OVER') {
      const v = viewFor(s, s.actor), seed = botSeed(s.seed, 8, s.turnNumber, s.history?.length ?? 0);
      if (s.actor !== seat) { s = apply(s, chooseLevelAction(v, 5, botSeed(s.seed, 5, s.turnNumber, s.history?.length ?? 0))); continue; }
      const legal = legalActions(v), moves = bulbMoves(v, seed);
      seen.push({ v, legal, moves, ideas: bulbIdeas({ view: v, legal, moves, mode: 'moves', card: null }), seed });
      s = apply(s, moves.best!);
    }
    if (s.result!.winner === seat) won++;
  }
  return { seen, won };
};
const { seen, won } = play(28);
const text = (i: Idea) => i.line;

describe('the bulb answers', () => {
  it('always, with one or two ideas, over thousands of steps', () => {
    expect(seen.length).toBeGreaterThan(1200);
    for (const { ideas } of seen) { expect(ideas.length).toBeGreaterThanOrEqual(1); expect(ideas.length).toBeLessThanOrEqual(2); }
  });

  it('is never worse than the level 5 opponent: a player who only does what it says beats it', () => {
    expect(won).toBeGreaterThanOrEqual(17); // of 28
  });

  it('only names moves that are legal now, and shows their own tiles', () => {
    for (const { ideas, legal } of seen) for (const i of ideas) if (i.move) {
      expect(legal.some((a) => JSON.stringify(a) === JSON.stringify(i.move))).toBe(true);
      const to = i.move.t === 'Sprout' ? [coordKey(i.move.coord)] : i.move.t === 'Bloom' ? i.move.hexes.map(coordKey)
        : i.move.t === 'PlayFruit' || i.move.t === 'MegaBomb' ? [coordKey(i.move.target)] : [];
      expect(i.to).toEqual(to);
    }
  });

  it('what it says falls, falls', () => {
    let cuts = 0;
    for (const { ideas, v } of seen) for (const i of ideas) {
      if (i.move && i.kind !== 'blast' && i.falls.length) {
        const sim = simulate(v, i.move)!;
        expect(i.falls).toHaveLength(sim.botCut);
        cuts++;
      }
      if (i.kind === 'weak' && i.lit.t === 'hex') expect(i.falls.length + 1).toBe(cutLoss(v, i.lit.key).length);
    }
    expect(cuts).toBeGreaterThan(20);
  });

  it('lights something in every answer', () => {
    for (const { ideas } of seen) for (const i of ideas) expect(i.lit.t).not.toBe('none');
  });

  it('a win stands alone, and a danger nobody answers comes first', () => {
    for (const { ideas } of seen) {
      if (ideas.some((i) => i.kind === 'win')) expect(ideas).toHaveLength(1);
      else if (ideas.some((i) => i.tone === 'danger')) expect(ideas[0]!.tone).toBe('danger');
    }
  });

  it('two ideas are two different things', () => {
    for (const { ideas } of seen) if (ideas.length === 2) expect(text(ideas[0]!)).not.toBe(text(ideas[1]!));
  });
});

describe('its words', () => {
  const lines = [...new Set(seen.flatMap(({ ideas, v, legal }) => [...ideas.map(text), ...[ruleOf(v, legal, null)?.line ?? 'Their turn now']]))];
  it('are short: read in a second, on one or two lines', () => {
    for (const l of lines) { expect(l.length, l).toBeLessThanOrEqual(42); expect(l.split(' ').length, l).toBeLessThanOrEqual(9); }
  });
  it('are plain: no jargon, no colour, no mark at the end', () => {
    for (const l of lines) {
      expect(l).not.toMatch(/sprout|sever|meld|suit|rank|exposure|overgrow|strangle|red|green|blue|purple|opponent|set\b|run\b/i);
      expect(l).not.toMatch(/[.!…]$|undefined|NaN| 0\b/);
    }
  });
  it('name a card, a tile, a pile or a home, every one', () => {
    for (const l of lines) expect(l, l).toMatch(/\d|here|tile|home|gold|card|side|Bomb|turn/);
  });
  it('are many: the same sentence is not the answer to everything', () => {
    expect(lines.length).toBeGreaterThan(80);
  });
});

describe('the glow says that there is something, not what', () => {
  it('is dark most of the time, warm rarely', () => {
    const n = { dark: 0, soft: 0, warm: 0 };
    for (const { ideas } of seen) n[bulbGlow(ideas)]++;
    expect(n.dark / seen.length).toBeGreaterThan(0.4);
    expect(n.warm / seen.length).toBeLessThan(0.25);
    expect(n.soft).toBeGreaterThan(50);
  });
  it('is not lit for what this player already uses alone, but always for a win and a danger', () => {
    const bloom = seen.find(({ ideas }) => ideas.length === 1 && ideas[0]!.kind === 'bloom')!.ideas;
    expect(bulbGlow(bloom)).toBe('soft');
    expect(bulbGlow(bloom, new Set(['bloom']))).toBe('dark');
    const win = seen.find(({ ideas }) => ideas[0]!.kind === 'win')!.ideas;
    expect(bulbGlow(win, new Set(['win']))).toBe('soft');
  });
});

describe('online and Face Down', () => {
  it('it warns and says the rule, and never names a move', () => {
    for (const { v, legal, moves } of seen) {
      const ideas = bulbIdeas({ view: v, legal, moves, mode: 'rules', card: null });
      expect(ideas.length).toBeGreaterThanOrEqual(1);
      for (const i of ideas) { expect(i.move).toBeNull(); expect(['home', 'weak', 'rule']).toContain(i.kind); }
    }
  });
});

describe('a card in the fingers', () => {
  it('the answer is where that card goes', () => {
    let n = 0;
    for (const { v, legal, seed } of seen.filter((s) => s.v.phase === 'ACT').slice(0, 150)) {
      const a = legal.find((x): x is Extract<Action, { t: 'Sprout' }> => x.t === 'Sprout');
      if (!a) continue;
      const moves = bulbMoves(v, seed, a.card);
      const [first] = bulbIdeas({ view: v, legal, moves, mode: 'moves', card: a.card });
      expect(first!.move && 'card' in first!.move ? first!.move.card : null).toBe(a.card);
      n++;
    }
    expect(n).toBeGreaterThan(50);
  });
});

describe('it reads only what the player sees', () => {
  it('a view has no hidden hand and no deck order, and the answer is a pure function of it', () => {
    for (const { v, legal, moves, ideas } of seen.slice(0, 200)) {
      const copy = JSON.parse(JSON.stringify(v)) as View;
      expect(bulbIdeas({ view: copy, legal, moves, mode: 'moves', card: null })).toEqual(ideas);
      expect(dangers(copy)).toEqual(dangers(v));
      if (moves.best) expect(explain(copy, moves.best)).toEqual(explain(v, moves.best));
    }
  });
});
