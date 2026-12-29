// Spores scoring (docs/game/SPORES.md, Playing a hand). Pure.
import { DIRECTIONS } from '../engine/constants.js';
import { addCoord, coordKey, parseKey } from '../engine/board.js';
import type { Breakdown, HandType, Mutation, SCard, Terrain } from './types.js';

export const HAND_TABLE: Readonly<Record<HandType, { bonus: number; mult: number }>> = Object.freeze({
  highCard: { bonus: 0, mult: 1 },
  pair: { bonus: 10, mult: 2 },
  twoPair: { bonus: 20, mult: 2 },
  threeOfAKind: { bonus: 30, mult: 3 },
  straight: { bonus: 30, mult: 4 },
  flush: { bonus: 35, mult: 4 },
  fullHouse: { bonus: 40, mult: 4 },
  fourOfAKind: { bonus: 60, mult: 7 },
  straightFlush: { bonus: 100, mult: 8 },
});

const hasRun = (ranks: Set<number>) => [1, 2, 3, 4, 5].some((lo) => [0, 1, 2, 3, 4].every((d) => ranks.has(lo + d)));

/** The hand type of the played cards; a Twin counts as two cards of its number and suit. */
export const handType = (cards: readonly SCard[]): HandType => {
  const virtual = cards.flatMap((c) => (c.twin ? [c, c] : [c]));
  const counts = new Map<number, number>();
  for (const c of virtual) counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  const sizes = [...counts.values()].sort((a, b) => b - a);
  const bySuit = [0, 1, 2, 3].map((s) => virtual.filter((c) => c.suit === s));
  if (bySuit.some((cs) => cs.length >= 5 && hasRun(new Set(cs.map((c) => c.rank))))) return 'straightFlush';
  if (sizes[0]! >= 4) return 'fourOfAKind';
  if (sizes[0]! >= 3 && (sizes[1] ?? 0) >= 2) return 'fullHouse';
  if (bySuit.some((cs) => cs.length >= 5)) return 'flush';
  if (hasRun(new Set(virtual.map((c) => c.rank)))) return 'straight';
  if (sizes[0]! >= 3) return 'threeOfAKind';
  if (sizes[0]! >= 2 && (sizes[1] ?? 0) >= 2) return 'twoPair';
  if (sizes[0]! >= 2) return 'pair';
  return 'highCard';
};

export type HandInput = {
  /** the board before this hand: each usable hex, occupied when not null */
  board: Readonly<Record<string, SCard | number | null>>;
  terrain: Readonly<Record<string, Terrain>>;
  placed: readonly { card: SCard; hex: string }[];
  mutations: readonly Mutation[];
  lastHand: boolean;
  evensNothing: boolean;
  /** my home hex: a touching tile for connections, lines, groups and Lone cap; never a value */
  home?: string;
};

/** The three hex axes, one direction each. */
const AXES = [DIRECTIONS[0]!, DIRECTIONS[1]!, DIRECTIONS[5]!];
const near = (k: string) => DIRECTIONS.map((d) => coordKey(addCoord(parseKey(k), d)));

export const scoreHand = (h: HandInput): Breakdown => {
  const has = (m: Mutation) => h.mutations.includes(m);
  const placedHexes = new Set(h.placed.map((p) => p.hex));
  const occupied = (k: string) => placedHexes.has(k) || k === h.home || (k in h.board && h.board[k] !== null && h.board[k] !== undefined);
  const type = handType(h.placed.map((p) => p.card));
  const { bonus, mult: baseMult } = HAND_TABLE[type];

  const values = h.placed.map(({ card, hex }) => {
    const around = near(hex);
    const burst = has('sporeBurst') ? h.placed.filter((o) => o.hex !== hex && o.card.rank === 9 && around.includes(o.hex)).length : 0;
    let v = card.rank + card.bonus + burst;
    if (has('oddBloom') && card.rank % 2 === 1) v *= 2;
    if (h.terrain[hex] === 'rich') v += 3;
    if (card.glowing) v += 5;
    if (h.terrain[hex] === 'damp') v *= 2;
    if (has('loneCap') && !around.some(occupied)) v *= 3;
    if (h.evensNothing && card.rank % 2 === 0) v = 0;
    return v;
  });
  const chips = values.reduce((a, b) => a + b, 0) + bonus;

  // connections: touching pairs with at least one tile placed this hand
  const links = new Set<string>();
  for (const hex of placedHexes) for (const n of near(hex)) if (occupied(n)) links.add([hex, n].sort().join('|'));
  const connections = links.size;

  // lines: maximal straight runs of 3+ occupied hexes along an axis, through a placed tile
  let lines = 0;
  for (const d of AXES) {
    const seen = new Set<string>();
    for (const hex of placedHexes) {
      if (seen.has(hex)) continue;
      let start = parseKey(hex);
      for (let b = addCoord(start, { q: -d.q, r: -d.r }); occupied(coordKey(b)); b = addCoord(b, { q: -d.q, r: -d.r })) start = b;
      let len = 0;
      for (let c = start; occupied(coordKey(c)); c = addCoord(c, d)) {
        seen.add(coordKey(c));
        len++;
      }
      if (len >= 3) lines++;
    }
  }

  const before = Object.keys(h.board).filter((k) => h.board[k] !== null && h.board[k] !== undefined).length;
  const evens = h.placed.filter((p) => p.card.rank % 2 === 0).length;
  const mult = baseMult + connections + 2 * lines + (has('evenRoot') ? 2 * evens : 0) + (has('deepNetwork') ? before : 0);

  let factor = 1;
  if (has('mycorrhiza')) {
    // the connected group around the played tiles
    const group = new Set<string>();
    const stack = [...placedHexes];
    let big = false;
    for (const start of placedHexes) {
      if (group.has(start)) continue;
      const part = new Set<string>([start]);
      stack.length = 0;
      stack.push(start);
      while (stack.length) for (const n of near(stack.pop()!)) if (occupied(n) && !part.has(n)) (part.add(n), stack.push(n));
      for (const k of part) group.add(k);
      if (part.size >= 5) big = true;
    }
    if (big) factor *= 2;
  }
  if (has('fruiting') && h.lastHand) factor *= 2;

  return { type, bonus, baseMult, values, chips, connections, lines, mult, factor, score: Math.floor(chips * mult * factor) };
};
