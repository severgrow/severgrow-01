// Spores auto-player, for tests and tuning (not shown to the player). Pure.
import { DIRECTIONS } from '../engine/constants.js';
import { addCoord, coordKey, parseKey } from '../engine/board.js';
import { HAND_TABLE, handType, scoreHand } from './scoring.js';
import { applyRun, growable, network, newRun } from './run.js';
import type { RunAction, RunState, SCard } from './types.js';

const subsets = <T>(items: readonly T[], max: number): T[][] => {
  const out: T[][] = [];
  const walk = (from: number, cur: T[]) => {
    if (cur.length > 0) out.push([...cur]);
    if (cur.length === max) return;
    for (let i = from; i < items.length; i++) walk(i + 1, [...cur, items[i]!]);
  };
  walk(0, []);
  return out;
};

/** A quick hand value without the board, to pick which cards to try placing. */
const roughValue = (cards: SCard[]) => {
  const t = HAND_TABLE[handType(cards)];
  return (cards.reduce((a, c) => a + c.rank + c.bonus + (c.glowing ? 5 : 0), 0) + t.bonus) * t.mult;
};

/** Rows of k empty, non-rot hexes along an axis that grow from the network (the placements worth trying). */
const rows = (s: RunState, k: number): string[][] => {
  const c = s.challenge!;
  const net = network(c);
  net.add(c.home);
  const touches = (key: string) => DIRECTIONS.some((d) => net.has(coordKey(addCoord(parseKey(key), d))));
  const out: string[][] = [];
  for (const start of Object.keys(c.board)) {
    for (const d of [DIRECTIONS[0]!, DIRECTIONS[1]!, DIRECTIONS[5]!]) {
      const row: string[] = [];
      let p = parseKey(start);
      for (let i = 0; i < k; i++, p = addCoord(p, d)) {
        const key = coordKey(p);
        if (!(key in c.board) || c.board[key] !== null || c.terrain[key] === 'rot') break;
        row.push(key);
      }
      if (row.length === k && row.some(touches)) out.push(row);
    }
  }
  return out;
};

/** The best play found, or a discard when even that cannot reach the target in the hands left. */
export const bestPlay = (s: RunState): RunAction => {
  const c = s.challenge!;
  const hand = c.hand.map((id) => s.deck[id]!);
  const picks = subsets(hand, 5)
    .sort((a, b) => roughValue(b) - roughValue(a))
    .slice(0, 6);
  let best: { score: number; play: RunAction; cards: SCard[] } | null = null;
  for (const cards of picks) {
    const sorted = [...cards].sort((a, b) => b.rank - a.rank);
    for (const row of rows(s, cards.length)) {
      const placed = sorted.map((card, i) => ({ card, hex: row[i]! }));
      const sc = scoreHand({ board: c.board, terrain: c.terrain, placed, mutations: s.mutations, lastHand: c.handsLeft === 1, evensNothing: c.boss === 'evensNothing', home: c.home }).score;
      if (!best || sc > best.score) best = { score: sc, cards, play: { t: 'Play', cards: placed.map((p) => ({ id: p.card.id, hex: p.hex })) } };
    }
  }
  if (!best) {
    // no row fits: one card on a hex it can grow on
    const hex = growable(c)[0]!;
    return { t: 'Play', cards: [{ id: c.hand[0]!, hex }] };
  }
  const need = c.target - c.score;
  if (c.discardsLeft > 0 && best.score * c.handsLeft < need && c.handsLeft > 1) {
    const keep = new Set(best.cards.map((x) => x.id));
    const toss = hand
      .filter((x) => !keep.has(x.id))
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 5)
      .map((x) => x.id);
    if (toss.length > 0) return { t: 'Discard', ids: toss };
  }
  return best.play;
};

/** Buys what it can afford (mutations first), then leaves. */
const shop = (s: RunState): RunState => {
  for (const kind of ['mutation', 'upgrade', 'item'] as const) {
    for (let i = 0; i < s.shop!.offers.length; i++) {
      const o = s.shop!.offers[i];
      if (!o || o.kind !== kind || o.price > s.spores) continue;
      try {
        s = applyRun(s, { t: 'Buy', offer: i });
      } catch {
        /* slots full: skip */
      }
    }
  }
  return applyRun(s, { t: 'Leave' });
};

/** Plays a whole run with the auto-player and returns the final state. */
export const autoPlay = (seed: number): RunState => {
  let s = newRun(seed);
  for (let steps = 0; s.phase === 'PLAY' || s.phase === 'SHOP'; steps++) {
    if (steps > 2000) throw new Error('autoPlay: too many steps');
    if (s.phase === 'SHOP') {
      s = shop(s);
      continue;
    }
    const c = s.challenge!;
    const extra = s.items.indexOf('extraHand');
    if (extra >= 0 && c.handsLeft === 1) {
      s = applyRun(s, { t: 'UseItem', index: extra });
      continue;
    }
    s = applyRun(s, bestPlay(s));
  }
  return s;
};
