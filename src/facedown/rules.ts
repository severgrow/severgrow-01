// FACE DOWN, the rules (docs/game/FACE-DOWN.md): plain FUTASAKU in which a placed tile's number lies face down.
// Pure, and beside the engine, never inside it: the engine's own planners, cut and Surround checks do the work, and a
// match of this kind carries its extra facts on its State (a `faceDown` note, and a mark on each tile lying face
// down), so saving, undo and replay need nothing more.
//
//   A card landing on an enemy tile that lies face down fights it: the higher number wins. Otherwise the card is lost
//   to the throw pile and the tile stands. Whatever has fought lies face up; a strengthened tile lies face down again.
//   A Bloom grows outward from home and stops at a lost fight: the cards behind it never grow and stay in the hand.
import { allNeighbors, apply, coordKey, eventsOf, hexDistance, newMatch, parseKey, planBloom, planSprout, severAndStrangle, viewFor } from '../engine/index.js';
import type { Action, Card, Coord, Event, Player, RulesConfig, State, Tile, View } from '../engine/index.js';

/**
 * What everyone saw when a tile was laid (never its number): a Grow or a Bloom, away from the enemy or within two
 * steps of them, or a strengthened tile. The bot reads these.
 */
export type Kind = 1 | 2 | 3 | 4 | 5;
export const KIND = { grow: 1, growFront: 2, bloom: 3, bloomFront: 4, strengthened: 5 } as const;
export type FaceTile = Tile & { down?: Kind };
/** A tile a fight turned up: how it was laid, and its number. Public, so either player may learn from it. */
export type Shown = readonly [Kind, number];
/** `seen[p]`: player p's tiles that fights have turned up, oldest first. */
export type FaceNote = { readonly seen: readonly [readonly Shown[], readonly Shown[]] };
export type FaceState = State & { faceDown: FaceNote };
/** An enemy tile lying face down has strength 0 here: "no number to see". */
export type FaceView = View & { faceDown: FaceNote };
/** One card against the tile it landed on. */
export type Fight = { key: string; card: number; rank: number; stood: number; won: boolean; hidden: boolean };

const other = (p: Player): Player => (p === 0 ? 1 : 0);
export const isFaceDown = <T extends State | View>(s: T): s is T & { faceDown: FaceNote } => 'faceDown' in s;
export const kindUnder = (t: Tile | null | undefined): Kind | null => (t as FaceTile | null | undefined)?.down ?? null;

export const openFaceDown = (seed: number, config: Partial<RulesConfig> = {}): FaceState => ({ ...newMatch(seed, config), faceDown: { seen: [[], []] } });

/** Is a hex within two steps of the enemy of `p`? */
export const atFront = (board: Record<string, Tile | null>, p: Player, key: string): boolean => {
  const near = (k: string) => allNeighbors(parseKey(k)).map(coordKey);
  return near(key).some((a) => board[a]?.owner === other(p) || near(a).some((b) => board[b]?.owner === other(p)));
};

const cellsOf = (a: Action): Coord[] => (a.t === 'Bloom' ? a.hexes : a.t === 'Sprout' ? [a.coord] : []);

/** The board as `player` sees it. */
const boardFor = (s: State, player: Player): Record<string, Tile | null> => {
  const board = { ...s.board };
  for (const [k, t] of Object.entries(board)) if (t && t.owner !== player && kindUnder(t)) board[k] = { ...t, strength: 0 };
  return board;
};

/**
 * How a placement goes, outward from the land player `p` holds: the cells that get a card, nearest first, and the ones
 * that never do because every way to them was stopped (`stops`: the card on that cell loses its fight). Which cells
 * those are does not depend on the order the cards were laid in.
 */
export const outward = (board: Record<string, Tile | null>, p: Player, cells: readonly string[], stops: (i: number) => boolean): { reached: number[]; behind: number[] } => {
  const held = new Set(Object.keys(board).filter((k) => board[k]?.owner === p)), reached: number[] = [];
  let behind = cells.map((_, i) => i);
  for (;;) {
    const next = behind.filter((i) => held.has(cells[i]!) || allNeighbors(parseKey(cells[i]!)).some((c) => held.has(coordKey(c))));
    if (!next.length) return { reached, behind };
    for (const i of next) { reached.push(i); if (!stops(i)) held.add(cells[i]!); }
    behind = behind.filter((i) => !next.includes(i));
  }
};

/**
 * The cells of a planned placement that get a card only if a fight nobody can foresee is won: everything whose every way
 * from home leads through an enemy tile lying face down. For the picture of a Bloom being planned.
 */
export const dependsOnFight = (s: State, p: Player, cells: readonly string[]): string[] =>
  outward(s.board, p, cells, (i) => { const t = s.board[cells[i]!]; return !!t && t.owner !== p && !!kindUnder(t); }).behind.map((i) => cells[i]!);

/** The fights an action starts: every card that lands on an enemy tile, the nearest to home first. */
export const fightsOf = (s: State, a: Action): Fight[] => {
  const p = s.turnPlayer, ids = a.t === 'Bloom' ? a.cards : a.t === 'Sprout' ? [a.card] : [], cells = cellsOf(a).map(coordKey);
  const all = cells.map((key, i): Fight | null => {
    const old = s.board[key], rank = s.hands[p].find((x) => x.id === ids[i])?.rank;
    return old && old.owner !== p && rank !== undefined ? { key, card: ids[i]!, rank, stood: old.strength, won: rank > old.strength, hidden: !!kindUnder(old) } : null;
  });
  if (!all.some(Boolean)) return [];
  return outward(s.board, p, cells, (i) => all[i]?.won === false).reached.flatMap((i) => all[i] ?? []);
};

/** `apply` for a Face Down match. Pure; an illegal action throws as the engine's does. A lost fight is a legal move. */
export const applyFace = (s: FaceState, a: Action): FaceState => {
  const p = s.turnPlayer, fights = s.phase === 'ACT' ? fightsOf(s, a) : [], blind = fights.some((f) => f.hidden);
  const after = (blind ? landBlind(s, a, fights) : apply(s, a)) as FaceState;
  if (after.board === s.board) return after;
  const board = { ...after.board }, laid = new Set(cellsOf(a).map(coordKey)), fought = new Map(fights.map((f) => [f.key, f]));
  for (const k of laid) {
    const t = board[k], old = s.board[k];
    if (!t) continue;
    if (fought.has(k)) board[k] = faceUp(t);
    else if (t.owner === p) board[k] = { ...t, down: old ? KIND.strengthened : ((a.t === 'Bloom' ? KIND.bloom : KIND.grow) + (atFront(s.board, p, k) ? 1 : 0)) } as FaceTile;
  }
  // a Bomb takes a tile without turning it up: nobody learns what it was
  const target = a.t === 'PlayFruit' ? s.board[coordKey(a.target)] : null;
  const unseen = !!kindUnder(target) && !!after.history?.length;
  const seen: [readonly Shown[], readonly Shown[]] = [...s.faceDown.seen];
  for (const f of fights) if (f.hidden) seen[other(p)] = [...seen[other(p)], [kindUnder(s.board[f.key])!, f.stood]];
  return {
    ...after, board, faceDown: { seen },
    ...(unseen ? {
      history: after.history!.map((e, i) => (i >= s.history!.length && e.t === 'FruitCard' ? { ...e, strength: 0 } : e)),
      ...(after.lastResolution?.fruit ? { lastResolution: { ...after.lastResolution, fruit: { ...after.lastResolution.fruit, strength: 0 } } } : {}),
    } : {}),
  };
};

const faceUp = (t: Tile): Tile => { const up = { ...t } as FaceTile; delete up.down; return up; };

/** A placement on at least one tile whose number the mover cannot see: legal by what they see, settled by what is there. */
const landBlind = (s: FaceState, a: Action, fights: readonly Fight[]): State => {
  const p = s.turnPlayer;
  if (a.t === 'Sprout' && s.sproutsThisTurn >= s.config.sproutsPerTurn) return apply(s, a); // the engine's own refusal
  const seenAs = { config: s.config, terrain: s.terrain, board: boardFor(s, p) };
  const plan = a.t === 'Bloom' ? planBloom(seenAs, p, s.hands[p], a.cards, a.hexes) : a.t === 'Sprout' ? planSprout(seenAs, p, s.hands[p], a.card, a.coord) : null;
  if (!plan) return apply(s, a);
  const fell = new Map(fights.map((f) => [f.key, f])), cells = plan.tiles.map((t) => coordKey(t.coord));
  const { reached } = outward(s.board, p, cells, (i) => fell.get(cells[i]!)?.won === false);
  const board = { ...s.board }, lost: Card[] = [], took: { card: Card; coord: Coord }[] = [], over: Coord[] = [];
  for (const i of reached.sort((x, y) => x - y)) {
    const t = plan.tiles[i]!, key = cells[i]!, fight = fell.get(key), old = board[key], card = plan.cards[i]!;
    if (fight && !fight.won) { lost.push(card); if (old) board[key] = faceUp(old); continue; }
    board[key] = { owner: p, strength: t.strength };
    took.push({ card, coord: t.coord });
    if (fight) over.push(t.coord);
  }
  const used = new Set([...lost, ...took.map((x) => x.card)].map((c) => c.id)), hands: [Card[], Card[]] = [...s.hands];
  hands[p] = s.hands[p].filter((c) => !used.has(c.id));
  const res = { placed: took.map((x) => x.coord), overgrown: over, rotted: [], severed: [], ...(a.t === 'Sprout' ? (took[0] ? { sprout: took[0].coord } : {}) : { bloom: { cards: took.map((x) => x.card.id), hexes: took.map((x) => x.coord) } }) };
  const { history, ...bare } = s;
  const after = severAndStrangle({ ...bare, board, hands, discard: [...s.discard, ...lost], sproutsThisTurn: s.sproutsThisTurn + (a.t === 'Sprout' ? 1 : 0) }, p, res);
  if (!history) return after;
  // What happened, in the engine's own words: the cards that stayed, the tiles they took, the cards that were lost.
  const events: Event[] = [];
  if (took.length || a.t === 'Bloom') {
    const kept = after.lastResolution!.overgrown.filter((c) => after.board[coordKey(c)]?.owner === p);
    events.push(...eventsOf(s, a, { ...after, lastResolution: { ...after.lastResolution!, overgrown: kept } }));
  }
  const at = events.findIndex((e) => e.t !== 'Bloom' && e.t !== 'Sprout' && e.t !== 'Overgrow');
  events.splice(at < 0 ? events.length : at, 0, ...lost.map((c): Event => ({ t: 'Discard', player: p, card: c.id })));
  return { ...after, history: [...history, ...events] };
};

/** What a match shows `player`: the other side's face-down numbers are gone from it, everywhere. At the end all is shown. */
export const shownTo = (s: FaceState, player: Player): FaceState => {
  if (s.phase === 'GAME_OVER') return s;
  const them = other(player), res = s.lastResolution;
  const up = (c: Coord) => { const t = s.board[coordKey(c)]; return !!t && !kindUnder(t); };
  return {
    ...s,
    board: boardFor(s, player),
    ...(s.history ? { history: s.history.map((e): Event => {
      if (e.t === 'Strengthen' && e.player === them) return { ...e, card: -1, oldStrength: 0, newStrength: 0 };
      if (e.t === 'Sprout' && e.player === them) return { ...e, card: -1 };
      if (e.t === 'Bloom' && e.player === them) return { ...e, cards: e.cards.map(() => -1) };
      return e;
    }) } : {}),
    ...(res?.strengthen && s.turnPlayer === them && !up(res.strengthen.coord) ? { lastResolution: { ...res, strengthen: { ...res.strengthen, from: 0, to: 0 } } } : {}),
  };
};

/** `viewFor` for a Face Down match. */
export const viewFace = (s: FaceState, player: Player): FaceView => ({ ...viewFor(shownTo(s, player), player), faceDown: { seen: [[...s.faceDown.seen[0]], [...s.faceDown.seen[1]]] } });

/** A board with everything turned up, for the end of a match. */
export const hiddenKeys = (s: State, viewer: Player): string[] => Object.entries(s.board).filter(([, t]) => t && t.owner !== viewer && kindUnder(t)).map(([k]) => k);

export const enemyNear = (board: Record<string, Tile | null>, p: Player, c: Coord): number =>
  Math.min(99, ...Object.entries(board).filter(([, t]) => t?.owner === other(p)).map(([k]) => hexDistance(parseKey(k), c)));
