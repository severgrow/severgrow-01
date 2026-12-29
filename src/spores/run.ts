// Spores run (docs/game/SPORES.md): challenges, the shop, terrain effects and bosses. Pure and
// deterministic: the state carries its generator position.
import { CENTRE } from '../engine/constants.js';
import { allCoords, coordKey, hexDistance, parseKey, rootCoord } from '../engine/board.js';
import { DIRECTIONS } from '../engine/constants.js';
import { addCoord } from '../engine/board.js';
import { boundedInt } from '../engine/prng.js';
import { Gen, SPORES_CONFIG } from './config.js';
import { scoreHand } from './scoring.js';
import { BOSSES, MUTATIONS } from './types.js';
import type { Challenge, Offer, RunAction, RunState, SCard, SporesConfig, Terrain } from './types.js';

export const RADIUS = 3;
/** My home: the match's own home hex for the first seat (docs/SPEC.md, ring 2). */
export const HOME = coordKey(rootCoord(0, 'ring2', RADIUS));
const around = (k: string) => DIRECTIONS.map((d) => coordKey(addCoord(parseKey(k), d)));

/** The tiles joined to home through my tiles (home itself not included). */
export const network = (c: Pick<Challenge, 'home' | 'board'>): Set<string> => {
  const seen = new Set<string>();
  const stack = [c.home];
  while (stack.length) {
    for (const n of around(stack.pop()!)) {
      if (seen.has(n) || c.board[n] === null || c.board[n] === undefined) continue;
      seen.add(n);
      stack.push(n);
    }
  }
  return seen;
};

/** Empty hexes a card could grow on now: touching home or a tile joined to it. */
export const growable = (c: Pick<Challenge, 'home' | 'board'>): string[] => {
  const net = network(c);
  net.add(c.home);
  return Object.keys(c.board).filter((k) => c.board[k] === null && around(k).some((n) => net.has(n)));
};
export const SEASONS = 8;
const TERRAINS: readonly Terrain[] = ['damp', 'rich', 'rot'];

export class SporesError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'SporesError';
  }
}

const int = (g: Gen, n: number) => boundedInt(() => g.next() * 4294967296, n);
const shuffled = <T>(g: Gen, items: readonly T[]): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = int(g, i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
};
const ids = (s: RunState) => Object.keys(s.deck).map(Number).sort((a, b) => a - b);
const clone = (s: RunState): RunState => structuredClone(s);

const startChallenge = (s: RunState, g: Gen): Challenge => {
  const cfg = s.config;
  const keys = allCoords(RADIUS).map(coordKey).filter((k) => k !== HOME);
  const terrain: Record<string, Terrain> = Object.fromEntries(keys.map((k) => [k, 'plain' as Terrain]));
  const count = cfg.terrainMin + int(g, cfg.terrainMax - cfg.terrainMin + 1);
  for (const k of shuffled(g, keys).slice(0, count)) terrain[k] = TERRAINS[int(g, TERRAINS.length)]!;
  const draw = shuffled(g, ids(s));
  return {
    stage: s.stage,
    target: Math.round(cfg.targets[s.season - 1]! * cfg.stageFactor[s.stage]!),
    score: 0,
    handsLeft: cfg.hands,
    discardsLeft: cfg.discards,
    radius: RADIUS,
    home: HOME,
    board: Object.fromEntries(keys.map((k) => [k, null])),
    terrain,
    draw: draw.slice(cfg.handSize),
    hand: draw.slice(0, cfg.handSize),
    boss: s.stage === 2 ? s.bosses[s.season - 1]! : null,
    last: null,
    lastScore: null,
    destroyed: [],
    withered: [],
  };
};

export const newRun = (seed: number, config: Partial<SporesConfig> = {}): RunState => {
  const cfg: SporesConfig = { ...structuredClone(SPORES_CONFIG as SporesConfig), ...structuredClone(config) };
  const g = new Gen(seed >>> 0);
  const deck: Record<string, SCard> = {};
  let id = 1;
  for (let suit = 0; suit < 4; suit++) for (let rank = 1; rank <= 9; rank++, id++) deck[id] = { id, rank, suit, bonus: 0 };
  const s: RunState = {
    rng: 0,
    config: cfg,
    nextId: id,
    deck,
    season: 1,
    stage: 0,
    phase: 'PLAY',
    bosses: Array.from({ length: SEASONS }, () => BOSSES[int(g, BOSSES.length)]!),
    mutations: [],
    items: [],
    spores: 0,
    challenge: null,
    shop: null,
    summary: null,
    stats: { bestHand: 0, handsPlayed: 0 },
  };
  s.challenge = startChallenge(s, g);
  s.rng = g.a;
  return s;
};

const makeOffers = (s: RunState, g: Gen): Offer[] => {
  const p = s.config.prices;
  const free = MUTATIONS.filter((m) => !s.mutations.includes(m));
  const muts = shuffled(g, free)
    .slice(0, 2)
    .map((mutation): Offer => ({ kind: 'mutation', mutation, price: p.mutation }));
  const cards = ids(s);
  const ups: Offer[] = [];
  for (let tries = 0; ups.length < 2 && tries < 50; tries++) {
    const card = cards[int(g, cards.length)]!;
    const c = s.deck[card]!;
    const upgrade = int(g, 2) === 0 ? 'glowing' : 'twin';
    if (c[upgrade] || ups.some((u) => u.kind === 'upgrade' && u.card === card)) continue;
    ups.push({ kind: 'upgrade', upgrade, card, price: p.upgrade });
  }
  const item = (['extraHand', 'terrain', 'duplicate'] as const)[int(g, 3)]!;
  const items: Offer[] = [item === 'duplicate' ? { kind: 'item', item, card: cards[int(g, cards.length)]!, price: p.item } : { kind: 'item', item, price: p.item }];
  return [...muts, ...ups, ...items];
};

const finish = (s: RunState, won: boolean) => {
  s.phase = won ? 'WON' : 'LOST';
  s.shop = null;
  s.summary = { won, season: s.season, stage: s.stage, bestHand: s.stats.bestHand, handsPlayed: s.stats.handsPlayed, mutations: [...s.mutations], deckSize: Object.keys(s.deck).length };
};

/** Removes a card from the run (Rot, the "highest card" boss); Decay grows every 1. */
const destroy = (s: RunState, c: Challenge, hex: string) => {
  const id = c.board[hex];
  if (id === null || id === undefined) return;
  c.board[hex] = null;
  delete s.deck[id];
  c.destroyed.push(hex);
  if (s.mutations.includes('decay')) for (const card of Object.values(s.deck)) if (card.rank === 1) card.bonus++;
};

const drawUp = (s: RunState, c: Challenge) => {
  while (c.hand.length < s.config.handSize && c.draw.length > 0) c.hand.push(c.draw.shift()!);
};

const pickFromHand = (c: Challenge, list: readonly number[]) => {
  if (new Set(list).size !== list.length || list.some((id) => !c.hand.includes(id))) throw new SporesError('NOT_IN_HAND');
};

const play = (s: RunState, a: Extract<RunAction, { t: 'Play' }>) => {
  const c = s.challenge!;
  if (!Array.isArray(a.cards) || a.cards.length < 1 || a.cards.length > 5) throw new SporesError('BAD_COUNT', 'Play 1 to 5 cards');
  pickFromHand(
    c,
    a.cards.map((x) => x.id),
  );
  const hexes = a.cards.map((x) => x.hex);
  if (new Set(hexes).size !== hexes.length || hexes.some((h) => !(h in c.board) || c.board[h] !== null)) throw new SporesError('BAD_HEX', 'Each card needs its own empty hex');
  // every card grows from the network: joined to home through my tiles and this hand's cards
  const reach = network(c);
  reach.add(c.home);
  const left = new Set(hexes);
  for (let grew = true; grew; ) {
    grew = false;
    for (const h of [...left]) if (around(h).some((n) => reach.has(n))) (reach.add(h), left.delete(h), (grew = true));
  }
  if (left.size > 0) throw new SporesError('NOT_CONNECTED', 'Cards grow from your home and your tiles');
  const placed = a.cards.map((x) => ({ card: s.deck[x.id]!, hex: x.hex }));
  const b = scoreHand({ board: c.board, terrain: c.terrain, placed, mutations: s.mutations, lastHand: c.handsLeft === 1, evensNothing: c.boss === 'evensNothing', home: c.home });
  for (const x of a.cards) c.board[x.hex] = x.id;
  c.hand = c.hand.filter((id) => !a.cards.some((x) => x.id === id));
  c.score += b.score;
  c.handsLeft--;
  c.last = b;
  c.lastScore = b.score;
  c.destroyed = [];
  c.withered = [];
  s.stats.handsPlayed++;
  s.stats.bestHand = Math.max(s.stats.bestHand, b.score);
  // after scoring: Rot, then the boss
  for (const x of a.cards) if (c.terrain[x.hex] === 'rot') destroy(s, c, x.hex);
  if (c.boss === 'destroyHighest') {
    const top = Math.max(...placed.map((p) => p.card.rank));
    const victim = placed.find((p) => p.card.rank === top)!;
    destroy(s, c, victim.hex);
  }
  if (c.boss === 'shrink' && c.radius > 0) {
    c.radius--;
    for (const k of Object.keys(c.board)) {
      if (hexDistance(parseKey(k), CENTRE) > c.radius) {
        delete c.board[k];
        delete c.terrain[k];
      }
    }
  }
  // Sever: tiles no longer joined to home wither (their cards stay in the deck)
  const joined = network(c);
  for (const k of Object.keys(c.board)) {
    if (c.board[k] !== null && !joined.has(k)) {
      c.board[k] = null;
      c.withered.push(k);
    }
  }
  if (c.score >= c.target) {
    s.spores += s.config.rewards[s.stage]! + c.handsLeft;
    if (s.season === SEASONS && s.stage === 2) return finish(s, true);
    s.phase = 'SHOP';
    const g = new Gen(s.rng);
    s.shop = { offers: makeOffers(s, g), rerolls: 0 };
    s.rng = g.a;
    return;
  }
  // no hex left to grow on: the run is over (only the shrinking board can do this)
  const room = growable(c).length > 0;
  if (c.handsLeft === 0 || !room) return finish(s, false);
  drawUp(s, c);
};

/** Applies one action. Never changes its input; illegal actions throw SporesError. */
export const applyRun = (s0: RunState, a: RunAction): RunState => {
  if (s0.phase === 'WON' || s0.phase === 'LOST') throw new SporesError('WRONG_PHASE', 'The run is over');
  const inPlay = a.t === 'Play' || a.t === 'Discard' || a.t === 'UseItem';
  if (inPlay !== (s0.phase === 'PLAY')) throw new SporesError('WRONG_PHASE');
  const s = clone(s0);
  const c = s.challenge!;
  switch (a.t) {
    case 'Play':
      play(s, a);
      return s;
    case 'Discard': {
      if (c.discardsLeft <= 0) throw new SporesError('NO_DISCARDS');
      if (!Array.isArray(a.ids) || a.ids.length < 1 || a.ids.length > 5) throw new SporesError('BAD_COUNT', 'Discard 1 to 5 cards');
      pickFromHand(c, a.ids);
      c.hand = c.hand.filter((id) => !a.ids.includes(id));
      c.discardsLeft--;
      drawUp(s, c);
      return s;
    }
    case 'UseItem': {
      const item = s.items[a.index];
      if (item === undefined) throw new SporesError('NO_ITEM');
      if (item === 'extraHand') c.handsLeft++;
      else {
        if (typeof a.hex !== 'string' || !(a.hex in c.board) || c.board[a.hex] !== null) throw new SporesError('BAD_HEX');
        if (a.terrain !== 'damp' && a.terrain !== 'rich' && a.terrain !== 'plain') throw new SporesError('BAD_TERRAIN');
        c.terrain[a.hex] = a.terrain;
      }
      s.items.splice(a.index, 1);
      return s;
    }
    case 'Buy': {
      const offers = s.shop!.offers;
      if (!Number.isInteger(a.offer) || a.offer < 0 || a.offer >= offers.length) throw new SporesError('BAD_OFFER');
      const o = offers[a.offer];
      if (!o) throw new SporesError('SOLD');
      if (s.spores < o.price) throw new SporesError('TOO_POOR');
      if (o.kind === 'mutation') {
        if (s.mutations.length >= s.config.mutationSlots) throw new SporesError('SLOTS_FULL');
        s.mutations.push(o.mutation);
      } else if (o.kind === 'upgrade') {
        const card = s.deck[o.card];
        if (!card) throw new SporesError('SOLD');
        card[o.upgrade] = true;
      } else if (o.item === 'duplicate') {
        const card = s.deck[o.card!];
        if (!card) throw new SporesError('SOLD');
        s.deck[s.nextId] = { ...structuredClone(card), id: s.nextId };
        s.nextId++;
      } else {
        if (s.items.length >= s.config.itemSlots) throw new SporesError('ITEMS_FULL');
        s.items.push(o.item);
      }
      s.spores -= o.price;
      offers[a.offer] = null;
      return s;
    }
    case 'Reroll': {
      const price = s.config.rerollPrice + s.shop!.rerolls;
      if (s.spores < price) throw new SporesError('TOO_POOR');
      s.spores -= price;
      const g = new Gen(s.rng);
      s.shop = { offers: makeOffers(s, g), rerolls: s.shop!.rerolls + 1 };
      s.rng = g.a;
      return s;
    }
    case 'Leave': {
      if (s.stage === 2) {
        s.season++;
        s.stage = 0;
      } else s.stage++;
      s.phase = 'PLAY';
      s.shop = null;
      const g = new Gen(s.rng);
      s.challenge = startChallenge(s, g);
      s.rng = g.a;
      return s;
    }
    default:
      throw new SporesError('BAD_ACTION');
  }
};
