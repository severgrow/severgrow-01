// Poker duel (docs/game/POKER.md, Hand ranking): numbers 1-9, 4 suits, best 5 of up to 7 cards.
import type { PCard } from './types.js';

export const CATEGORIES = ['highCard', 'pair', 'twoPair', 'threeOfAKind', 'straight', 'flush', 'fullHouse', 'fourOfAKind', 'straightFlush'] as const;
export type Category = (typeof CATEGORIES)[number];

export type Hand = {
  category: Category;
  /** [category index, then tie-break ranks, highest first]: compared left to right */
  score: number[];
  /** the best 5 cards */
  cards: PCard[];
  /** the cards that make the hand (what a win claims; docs/game/POKER.md) */
  scoring: PCard[];
};

export const fullDeck = (): PCard[] => {
  const out: PCard[] = [];
  for (let suit = 0; suit < 4; suit++) for (let rank = 1; rank <= 9; rank++) out.push({ rank, suit });
  return out;
};

const byRankDesc = (a: PCard, b: PCard) => b.rank - a.rank || a.suit - b.suit;

const evaluate5 = (five: PCard[]): Hand => {
  const cards = [...five].sort(byRankDesc);
  const flush = cards.every((c) => c.suit === cards[0]!.suit);
  const ranks = cards.map((c) => c.rank);
  const straight = new Set(ranks).size === 5 && ranks[0]! - ranks[4]! === 4;
  // groups by rank: bigger groups first, then higher rank
  const groups = new Map<number, PCard[]>();
  for (const c of cards) groups.set(c.rank, [...(groups.get(c.rank) ?? []), c]);
  const g = [...groups.values()].sort((a, b) => b.length - a.length || b[0]!.rank - a[0]!.rank);
  const sizes = g.map((x) => x.length).join('');
  const make = (category: Category, scoring: PCard[], tie: number[]): Hand => ({ category, score: [CATEGORIES.indexOf(category), ...tie], cards, scoring });
  const groupTie = g.map((x) => x[0]!.rank);
  if (straight && flush) return make('straightFlush', cards, [ranks[0]!]);
  if (sizes === '41') return make('fourOfAKind', g[0]!, groupTie);
  if (sizes === '32') return make('fullHouse', cards, groupTie);
  if (flush) return make('flush', cards, ranks);
  if (straight) return make('straight', cards, [ranks[0]!]);
  if (sizes === '311') return make('threeOfAKind', g[0]!, groupTie);
  if (sizes === '221') return make('twoPair', [...g[0]!, ...g[1]!], groupTie);
  if (sizes === '2111') return make('pair', g[0]!, groupTie);
  return make('highCard', [cards[0]!], ranks);
};

const compareScores = (a: number[], b: number[]): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
};

/** Positive when a beats b, 0 for an exact tie. */
export const compareHands = (a: Hand, b: Hand): number => compareScores(a.score, b.score);

/** The best 5-card hand from 5 to 7 cards. */
export const bestHand = (cards: readonly PCard[]): Hand => {
  if (cards.length < 5 || cards.length > 7) throw new RangeError(`bestHand: ${cards.length} cards`);
  let best = null as Hand | null;
  const pick: PCard[] = [];
  const walk = (from: number) => {
    if (pick.length === 5) {
      const h = evaluate5(pick);
      if (!best || compareHands(h, best) > 0) best = h;
      return;
    }
    for (let i = from; i <= cards.length - (5 - pick.length); i++) {
      pick.push(cards[i]!);
      walk(i + 1);
      pick.pop();
    }
  };
  walk(0);
  return best!;
};

/** A hand's strength as one number (higher is better), for bots. */
export const handValue = (h: Hand): number => {
  let v = 0;
  for (let i = 0; i < 6; i++) v = v * 10 + (h.score[i] ?? 0);
  return v;
};
