// THE REFEREE (2026-12-30): the rulebook (docs/SPEC.md) written a second time, on its own, to catch the engine
// out. It shares NO rule code with src/engine/ (only types): other data structures, other algorithms, slow and
// plain on purpose. `runDuel` plays matches where every move, legal or not, is judged by both; the first
// disagreement about legality, the board, the hands, the turn or the result stops the run with a replayable note.
import { IllegalActionError, apply, deriveSeed, legalActionsForState, mulberry32, newMatch, viewFor } from '../engine/index.js';
import type { Action, Card, RulesConfig, State, View } from '../engine/index.js';

type Seat = 0 | 1;
/** One hex of the referee's table. */
type Spot = { key: string; q: number; r: number; rock: boolean; gold: boolean; owner: Seat | null; power: number; home: boolean };
export type Table = {
  spots: Map<string, Spot>;
  hands: [Card[], Card[]];
  deck: Card[];
  pile: Card[];
  turn: Seat;
  step: 'DRAW' | 'ACT' | 'DISCARD' | 'GAME_OVER';
  grown: number;
  strengthened: [number, number];
  number: number;
  /** Turns still owed after the deck ran out; null while it has cards. */
  last: number | null;
  first: Seat;
  rules: RulesConfig;
  winner?: Seat | null;
  reason?: string;
};

const other = (p: Seat): Seat => (p === 0 ? 1 : 0);
/** Two hexes touch when their distance on the three axes is one. */
const touch = (a: { q: number; r: number }, b: { q: number; r: number }): boolean =>
  Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r)) === 1;

export const tableOf = (s: State): Table => {
  const spots = new Map<string, Spot>();
  for (const [key, tile] of Object.entries(s.board)) {
    const [q, r] = key.split(',').map(Number) as [number, number];
    spots.set(key, { key, q, r, rock: s.terrain[key] === 'rock', gold: s.terrain[key] === 'rich', owner: tile ? tile.owner : null, power: tile?.strength ?? 0, home: !!tile?.root });
  }
  return {
    spots, hands: [[...s.hands[0]], [...s.hands[1]]], deck: [...s.deck], pile: [...s.discard], turn: s.turnPlayer, step: s.phase as Table['step'], grown: 0,
    strengthened: [0, 0], number: 1, last: null, first: s.turnPlayer, rules: s.config,
  };
};

const copy = (t: Table): Table => ({ ...t, spots: new Map([...t.spots].map(([k, v]) => [k, { ...v }])), hands: [[...t.hands[0]], [...t.hands[1]]], deck: [...t.deck], pile: [...t.pile], strengthened: [...t.strengthened] });
const mine = (t: Table, p: Seat): Spot[] => [...t.spots.values()].filter((x) => x.owner === p);
const at = (t: Table, c: unknown): Spot | undefined => {
  const v = c as { q?: unknown; r?: unknown } | null | undefined;
  return v && typeof v === 'object' ? t.spots.get(`${v.q},${v.r}`) : undefined;
};

/** May this number land here, all else aside? */
const mayTake = (t: Table, p: Seat, x: Spot, number: number): boolean => {
  if (x.rock) return false;
  if (x.owner === null) return true;
  return x.owner !== p && !x.home && t.rules.allowOvergrow && number > x.power;
};

/** A set (one number) or a run (one suit, numbers in a row), 3 to 6 numbered cards. */
export const isBloom = (cards: readonly Card[]): boolean => {
  if (cards.length < 3 || cards.length > 6 || cards.some((c) => c.suit === null)) return false;
  const numbers = cards.map((c) => c.rank).sort((a, b) => a - b);
  if (numbers[0] === numbers.at(-1)) return true;
  return new Set(cards.map((c) => c.suit)).size === 1 && numbers.every((n, i) => n === numbers[0]! + i);
};

/** Everything of p's that no chain of p's own tiles ties to p's home dies. Repeats until nothing changes. */
const cut = (t: Table, p: Seat): void => {
  const tied = new Set(mine(t, p).filter((x) => x.home).map((x) => x.key));
  for (let grew = true; grew; ) {
    grew = false;
    for (const x of mine(t, p)) if (!tied.has(x.key) && [...tied].some((k) => touch(t.spots.get(k)!, x))) { tied.add(x.key); grew = true; }
  }
  for (const x of mine(t, p)) if (!tied.has(x.key)) { x.owner = null; x.power = 0; }
};

/** No free or own hex left round p's home, and at least one of theirs there. */
const surrounded = (t: Table, p: Seat): boolean => {
  const home = mine(t, p).find((x) => x.home)!;
  const round = [...t.spots.values()].filter((x) => touch(x, home) && !x.rock);
  return round.length > 0 && round.every((x) => x.owner === other(p));
};

export const points = (t: Table, p: Seat): number => mine(t, p).reduce((n, x) => n + (x.home ? (t.rules.rootsScore ? 1 : 0) : x.gold ? 2 : 1), 0);
const might = (t: Table, p: Seat): number => mine(t, p).reduce((n, x) => n + (x.home ? 0 : x.power), 0);

const byPoints = (t: Table, reason: string): void => {
  t.step = 'GAME_OVER'; t.reason = reason;
  const by = points(t, 0) - points(t, 1) || (t.rules.strengthTiebreak ? might(t, 0) - might(t, 1) : -1);
  t.winner = by > 0 ? 0 : by < 0 ? 1 : null;
};

/** After any change of the board: both networks are cut, then the homes are looked at. */
const settle = (t: Table): void => {
  cut(t, 0); cut(t, 1);
  const lost = ([0, 1] as const).filter((p) => surrounded(t, p));
  if (!lost.length) return;
  t.step = 'GAME_OVER';
  t.winner = lost.length === 2 ? null : other(lost[0]!);
  t.reason = lost.length === 2 ? 'double_strangle' : 'strangle';
};

const endTurn = (t: Table): void => {
  if (t.last !== null) {
    t.last -= 1;
    if (t.last === 0) return byPoints(t, 'deck_exhaustion');
  } else {
    while (t.hands[t.turn].length < t.rules.handSize && t.deck.length) t.hands[t.turn].push(t.deck.shift()!);
    if (t.rules.maxTurnsPerPlayer > 0 && t.number >= t.rules.maxTurnsPerPlayer * 2) return byPoints(t, 'turn_limit');
    // the deck has just run out: everyone gets a last turn, and both seats have had as many turns
    if (!t.deck.length) t.last = other(t.turn) === t.first ? 2 : 1;
  }
  t.turn = other(t.turn); t.number += 1; t.grown = 0;
  t.step = t.last === null ? 'DRAW' : 'ACT';
};

/** The table after the move, or null when the rulebook forbids it. Never touches `before`. */
export const judge = (before: Table, a: Action): Table | null => {
  const t = copy(before), p = t.turn, hand = t.hands[p], rules = t.rules;
  const held = (id: unknown): Card | undefined => hand.find((c) => c.id === id);
  const spend = (...ids: number[]): void => { t.hands[p] = hand.filter((c) => !ids.includes(c.id)); };
  const nextToMine = (x: Spot): boolean => mine(t, p).some((m) => touch(m, x));
  switch (a.t) {
    case 'Draw': {
      if (t.step !== 'DRAW') return null;
      const card = a.from === 'deck' ? t.deck.shift() : a.from === 'discard' ? t.pile.pop() : undefined;
      if (!card) return null;
      hand.push(card); t.step = 'ACT';
      return t;
    }
    case 'Sprout': {
      const x = at(t, a.coord), card = held(a.card);
      if (t.step !== 'ACT' || t.grown >= rules.sproutsPerTurn || !card || card.suit === null || !x) return null;
      if (x.owner === p) {
        if (x.home || !rules.allowStrengthen || card.rank <= x.power) return null;
        if (rules.strengthenLimitPerGame >= 0 && t.strengthened[p] >= rules.strengthenLimitPerGame) return null;
        t.strengthened[p] += 1;
      } else if (!nextToMine(x) || !mayTake(t, p, x, card.rank)) return null;
      x.owner = p; x.power = card.rank; t.grown += 1; spend(card.id);
      settle(t);
      return t;
    }
    case 'Bloom': {
      if (t.step !== 'ACT' || !Array.isArray(a.cards) || !Array.isArray(a.hexes) || a.cards.length !== a.hexes.length || new Set(a.cards).size !== a.cards.length) return null;
      const cards = a.cards.map(held), spots = a.hexes.map((h) => at(t, h));
      if (cards.some((c) => !c) || spots.some((x) => !x) || new Set(spots).size !== spots.length || !isBloom(cards as Card[])) return null;
      const all = spots as Spot[];
      if (!all.every((x, i) => mayTake(t, p, x, cards[i]!.rank))) return null;
      if (rules.bloomMustTouchNetwork && !all.some(nextToMine)) return null;
      // one patch: from the first hex every other is reached by touching steps inside the patch
      const patch = [all[0]!];
      for (let i = 0; i < patch.length; i++) for (const x of all) if (!patch.includes(x) && touch(patch[i]!, x)) patch.push(x);
      if (patch.length !== all.length) return null;
      all.forEach((x, i) => { x.owner = p; x.power = cards[i]!.rank; });
      spend(...a.cards);
      settle(t);
      return t;
    }
    case 'PlayFruit': {
      const x = at(t, a.target), card = held(a.card);
      if (t.step !== 'ACT' || (rules.fruitUsesSprout && t.grown >= rules.sproutsPerTurn) || !card || card.suit !== null || !x) return null;
      if (x.owner !== other(p) || x.home || !mine(t, p).some((m) => touch(m, x) && (!m.home || rules.fruitRootCountsAsTouch))) return null;
      x.owner = null; x.power = 0; if (rules.fruitUsesSprout) t.grown += 1; spend(card.id);
      settle(t);
      return t;
    }
    case 'MegaBomb': {
      const x = at(t, a.target);
      if (t.step !== 'ACT' || !Array.isArray(a.cards) || a.cards.length !== 2 || a.cards[0] === a.cards[1] || !x) return null;
      if (a.cards.map(held).some((c) => !c || c.suit !== null) || x.owner !== other(p) || x.home || !nextToMine(x)) return null;
      for (const y of t.spots.values()) if ((y === x || touch(x, y)) && y.owner === other(p) && !y.home) { y.owner = null; y.power = 0; }
      spend(...a.cards);
      settle(t);
      return t;
    }
    case 'EndAct': {
      if (t.step !== 'ACT') return null;
      if (hand.length) t.step = 'DISCARD'; else endTurn(t);
      return t;
    }
    case 'Discard': {
      const card = held(a.card);
      if (t.step !== 'DISCARD' || !card) return null;
      spend(card.id); t.pile.push(card); endTurn(t);
      return t;
    }
    default:
      return null; // Knock and Rot are switched off
  }
};

/** What the engine and the referee disagree about, or null. */
export const differs = (t: Table, s: State): string | null => {
  const ids = (cards: readonly Card[]): string => cards.map((c) => c.id).join(' ');
  if (t.step !== s.phase) return `step: referee ${t.step}, engine ${s.phase}`;
  for (const x of t.spots.values()) {
    const tile = s.board[x.key] ?? null;
    if ((tile ? `${tile.owner}/${tile.strength}/${!!tile.root}` : 'empty') !== (x.owner === null ? 'empty' : `${x.owner}/${x.power}/${x.home}`)) return `hex ${x.key}: referee ${x.owner}/${x.power}, engine ${JSON.stringify(tile)}`;
  }
  if (Object.keys(s.board).length !== t.spots.size) return 'the board changed its shape';
  for (const p of [0, 1] as const) if (ids(t.hands[p]) !== ids(s.hands[p])) return `hand ${p}: referee ${ids(t.hands[p])}, engine ${ids(s.hands[p])}`;
  if (ids(t.deck) !== ids(s.deck)) return 'the deck';
  if (ids(t.pile) !== ids(s.discard)) return 'the throw pile';
  if (t.step === 'GAME_OVER') {
    const end = s.result;
    if (!end || t.winner !== end.winner || t.reason !== end.reason) return `end: referee ${t.winner} by ${t.reason}, engine ${end?.winner} by ${end?.reason}`;
    if (points(t, 0) !== end.scores[0] || points(t, 1) !== end.scores[1]) return `score: referee ${points(t, 0)}-${points(t, 1)}, engine ${end.scores.join('-')}`;
    return null;
  }
  return t.turn !== s.turnPlayer || t.turn !== s.actor || t.number !== s.turnNumber ? `turn: referee ${t.turn} #${t.number}, engine ${s.turnPlayer}/${s.actor} #${s.turnNumber}` : null;
};

/** Who moves: a function of what that seat may see. */
export type Mover = (view: View, legal: readonly Action[], turn: number) => Action;
export type DuelReport = { moves: number; judged: number; refused: number; turns: number; reason: string; winner: Seat | null };

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * One match with both judges. After each move: they agree on everything; the engine changed nothing it was given;
 * a saved-and-reloaded match plays on identically; the view holds nothing hidden. `probes` moves a turn, drawn
 * from every kind of move with good and bad cards and hexes, are offered to both: both take it or both refuse.
 */
export const runDuel = (seed: number, config: Partial<RulesConfig>, movers: readonly [Mover, Mover], probes = 12): DuelReport => {
  let s = newMatch(seed, config);
  let table = tableOf(s);
  const log: Action[] = [];
  const rng = mulberry32(deriveSeed(seed, 0x5efe));
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
  const stop: (what: string, a?: Action) => never = (what, a) => {
    throw new Error(`seed ${seed}, move ${log.length}${a ? ` (${JSON.stringify(a)})` : ''}: ${what}\n${JSON.stringify({ seed, config, log, a })}`);
  };
  const engine = (a: Action): State | null => {
    try { return apply(s, a); } catch (e) { return e instanceof IllegalActionError ? null : stop(`the engine broke: ${String(e)}`, a); }
  };
  const keys = [...table.spots.values()];
  const hex = (): { q: number; r: number } => { if (rng() < 0.03) return { q: 9, r: -9 }; const x = pick(keys); return { q: x.q, r: x.r }; };
  const near = (): { q: number; r: number } => { // near something of theirs or mine: where the rules are decided
    const taken = keys.map((x) => table.spots.get(x.key)!).filter((x) => x.owner !== null), x = pick(taken), round = keys.filter((y) => touch(x, y));
    const y = rng() < 0.4 || !round.length ? x : pick(round);
    return { q: y.q, r: y.r };
  };
  const card = (): number => { const h = rng() < 0.9 ? table.hands[table.turn] : table.hands[other(table.turn)]; return h.length ? pick(h).id : 0; };
  const offer = (): Action => {
    const n = rng();
    if (n < 0.05) return { t: 'Draw', from: rng() < 0.5 ? 'deck' : 'discard' };
    if (n < 0.1) return { t: 'Discard', card: card() };
    if (n < 0.12) return { t: 'EndAct' };
    if (n < 0.45) return { t: 'Sprout', card: card(), coord: rng() < 0.7 ? near() : hex() };
    const bombs = table.hands[table.turn].filter((c) => c.suit === null).map((c) => c.id);
    if (n < 0.55) return { t: 'PlayFruit', card: bombs.length && rng() < 0.9 ? pick(bombs) : card(), target: near() };
    if (n < 0.65) return { t: 'MegaBomb', cards: bombs.length > 1 && rng() < 0.9 ? bombs.slice(0, 2) : [card(), card()], target: near() };
    // a Bloom: cards of one number or one suit, on a patch grown hex by hex
    const lead = pick(table.hands[table.turn].length ? table.hands[table.turn] : [{ id: 0, suit: 0, rank: 1 } as Card]);
    const kin = table.hands[table.turn].filter((c) => (rng() < 0.5 ? c.rank === lead.rank : c.suit === lead.suit)), size = Math.min(kin.length, 2 + Math.floor(rng() * 5));
    const patch = [near()];
    while (patch.length < size) { const x = pick(patch), y = pick(keys); if (rng() < 0.08 || touch(x, y)) if (rng() < 0.02 || !patch.some((z) => z.q === y.q && z.r === y.r)) patch.push({ q: y.q, r: y.r }); }
    return { t: 'Bloom', cards: kin.slice(0, size).map((c) => c.id), hexes: patch.slice(0, size) };
  };
  let judged = 0, refused = 0;
  const first = differs(table, s);
  if (first) stop(first);
  while (s.phase !== 'GAME_OVER') {
    if (log.length > 2000) stop('the match does not end');
    const before = JSON.stringify(s), taken: Action[] = [];
    for (let i = 0; i < probes; i++) {
      const a = offer(), ours = judge(table, a), theirs = engine(a);
      judged += 1; if (theirs) taken.push(a); else refused += 1;
      if (!!ours !== !!theirs) stop(`the referee ${ours ? 'allows' : 'refuses'} it, the engine ${theirs ? 'allows' : 'refuses'} it`, a);
      const d = ours && theirs && differs(ours, theirs);
      if (d) stop(d, a);
    }
    const legal = legalActionsForState(s), view = viewFor(s, s.actor);
    if (!legal.length) stop('nothing legal to do');
    // Every move the referee allows is offered to the player, and nothing else (two copies of a card are one offer).
    if (s.phase === 'ACT' && probes) {
      const face = new Map(table.hands[table.turn].map((c) => [c.id, c.suit === null ? 'bomb' : `${c.suit}/${c.rank}`]));
      const offered = new Set(legal.flatMap((a) => (a.t === 'Sprout' ? [`${face.get(a.card)} ${a.coord.q},${a.coord.r}`] : a.t === 'PlayFruit' ? [`bomb ${a.target.q},${a.target.r}`] : [])));
      const allowed = new Set<string>();
      for (const c of table.hands[table.turn]) for (const x of keys) {
        if (allowed.has(`${face.get(c.id)} ${x.key}`)) continue;
        const spot = { q: x.q, r: x.r };
        if (judge(table, c.suit === null ? { t: 'PlayFruit', card: c.id, target: spot } : { t: 'Sprout', card: c.id, coord: spot })) allowed.add(`${face.get(c.id)} ${x.key}`);
      }
      const wrong = [...allowed].find((k) => !offered.has(k)) ?? [...offered].find((k) => !allowed.has(k));
      if (wrong) stop(`the list of legal moves is wrong about ${wrong}`);
      const rank = new Map(table.hands[table.turn].map((c) => [c.id, c.rank]));
      const print = (b: Extract<Action, { t: 'Bloom' }>): string => b.hexes.map((h, n) => `${h.q},${h.r}=${rank.get(b.cards[n]!)}`).sort().join(' ');
      const blooms = new Set(legal.flatMap((a) => (a.t === 'Bloom' ? [print(a)] : [])));
      // (a run of five or six lists only some of its orders, on purpose: the page checks a painted one directly)
      for (const a of taken) if (a.t === 'Bloom' && a.cards.length < 5 && !blooms.has(print(a))) stop('a legal Bloom is missing from the list', a);
    }
    const hidden = [...s.hands[other(s.actor as Seat)], ...s.deck].map((c) => c.id), text = JSON.stringify({ ...view, config: null, lastResolution: null });
    for (const id of hidden) if (text.includes(`"id":${id},`)) stop(`the view shows hidden card ${id}`);
    const a = movers[s.actor](view, legal, log.length);
    const next = engine(a) ?? stop('the engine refuses the move its own player chose', a);
    const mark = judge(table, a) ?? stop('the referee refuses the move that was played', a);
    if (JSON.stringify(s) !== before) stop('the engine changed the match it was given', a);
    if (!same(apply(JSON.parse(before) as State, JSON.parse(JSON.stringify(a)) as Action), next)) stop('a saved match plays on differently', a);
    log.push(a);
    const d = differs(mark, next);
    if (d) stop(d, a);
    s = next; table = mark;
  }
  if (!same(log.reduce<State>((x, a) => apply(x, a), newMatch(seed, config)), s)) stop('the replay ends differently');
  const end = s.result;
  if (!end) return stop('no result');
  const { reason, winner } = end;
  return { moves: log.length, judged, refused, turns: s.turnNumber, reason, winner };
};

/** Picks at random, but leans on the rare big moves so that Bombs, Blasts and Blooms are played often. */
export const wildMover = (seed: number): Mover => {
  const rng = mulberry32(seed);
  return (_v, legal) => {
    const big = legal.filter((a) => a.t === 'Bloom' || a.t === 'MegaBomb' || a.t === 'PlayFruit'), grow = legal.filter((a) => a.t === 'Sprout'), n = rng();
    const from = big.length && n < 0.5 ? big : grow.length && n < 0.9 ? grow : legal;
    return from[Math.floor(rng() * from.length)]!;
  };
};

/** Goes for the other home by the shortest way, now and then doing something else: most matches end Surrounded. */
export const hunter = (seed: number): Mover => {
  const rng = mulberry32(seed);
  return (view, legal) => {
    const home = Object.entries(view.board).find(([, t]) => t?.root && t.owner !== view.player)![0].split(',').map(Number) as [number, number];
    const far = (c: { q: number; r: number }): number => Math.max(Math.abs(c.q - home[0]), Math.abs(c.r - home[1]), Math.abs(c.q + c.r - home[0] - home[1]));
    const worth = (a: Action): number => {
      if (rng() < 0.1) return rng() * 10;
      if (a.t === 'Bloom') return 20 - Math.min(...a.hexes.map(far)) - a.hexes.reduce((n, h) => n + far(h), 0) / 10;
      if (a.t === 'Sprout') return view.board[`${a.coord.q},${a.coord.r}`]?.owner === view.player ? 1 : 12 - far(a.coord);
      if (a.t === 'PlayFruit' || a.t === 'MegaBomb') return 14 - 3 * far(a.target);
      return a.t === 'EndAct' ? 2 : rng();
    };
    return legal.map((a) => [worth(a), a] as const).reduce((x, y) => (y[0] > x[0] ? y : x))[1];
  };
};
