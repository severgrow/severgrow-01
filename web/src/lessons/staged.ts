// STAGED GAMES (owner, 2026-12-31: "Simulate and plan 1 - 3 to be staged and for player not to be able to play
// something else ... 10 year old kid from any country should understand first 3 levels with no text").
//
// A staged game is an ordinary match on an authored position whose every move is written down, yours and
// theirs. Nothing here is a rule: each written move is a legal engine move or the game refuses to go on
// (tests/first-games.test.ts plays all three to the end). Which move comes next is READ from the game's own
// history, never counted beside it, so a saved, resumed or undone staged game is always on its script.
//
// Pure: a position in, the next move out.
import { coordKey, legalActions, viewFor } from '../../../src/engine/index.js';
import type { Action, Card, Player, State } from '../../../src/engine/index.js';
import type { CardSpec } from './authored.js';

/** What happens between the draw and the throw, in order. */
export type StagedAct =
  | { t: 'grow'; card: CardSpec; at: string }
  | { t: 'bloom'; cards: readonly CardSpec[]; at: readonly string[] }
  | { t: 'bomb'; at: string }
  | { t: 'blast'; at: string };
/** One turn. A turn that ends the game needs no throw. */
export type StagedTurn = { from?: 'deck' | 'discard'; acts: readonly StagedAct[]; toss?: CardSpec };
export type StagedScript = {
  you: readonly StagedTurn[];
  them: readonly StagedTurn[];
  /** Any card the rest of the script does not need may be thrown: the first choice a player is given (games 2 and 3). */
  freeThrow?: boolean;
};

/** One of these lines per move (an Overgrow only says what a Bloom or a Grow landed on). */
const MOVED = new Set(['Sprout', 'Strengthen', 'Bloom', 'FruitCard', 'MegaBomb']);
const is = ([suit, rank]: CardSpec) => (c: Card): boolean => c.suit === suit && c.rank === rank;

/** `player`'s turn now, from 0: how many times they have thrown. */
export const stagedTurn = (s: State, player: Player): number =>
  (s.history ?? []).filter((e) => e.t === 'Discard' && e.player === player).length;

/** How many of this turn's moves are made: everything `player` has done on the board since their last throw. */
export const stagedActs = (s: State, player: Player): number => {
  const h = s.history ?? [];
  let from = h.length;
  while (from > 0 && !(h[from - 1]!.t === 'Discard' && (h[from - 1] as { player: Player }).player === player)) from--;
  return h.slice(from).filter((e) => 'player' in e && e.player === player && MOVED.has(e.t)).length;
};

/** My cards that nothing still written needs, lowest first (a Bomb last): what may be thrown now. */
export const spareCards = (script: StagedScript, s: State, player: Player): readonly Card[] => {
  const kept: Card[] = [];
  for (const turn of (player === 0 ? script.you : script.them).slice(stagedTurn(s, player) + 1)) for (const act of turn.acts) {
    const want = act.t === 'grow' ? [act.card] : act.t === 'bloom' ? act.cards : act.t === 'bomb' ? [[null, 0] as const] : [[null, 0] as const, [null, 0] as const];
    for (const spec of want) { const c = s.hands[player].find((x) => is(spec)(x) && !kept.includes(x)); if (c) kept.push(c); }
  }
  return s.hands[player].filter((c) => !kept.includes(c)).sort((a, b) => Number(a.suit === null) - Number(b.suit === null) || a.rank - b.rank || a.id - b.id);
};

/** The written move for this position, or null when it is off the script (or the game is over). */
export const stagedMove = (script: StagedScript, s: State): Action | null => {
  if (s.phase === 'GAME_OVER') return null;
  const player = s.actor;
  const turn = (player === 0 ? script.you : script.them)[stagedTurn(s, player)];
  if (!turn) return null;
  const legal = legalActions(viewFor(s, player));
  const hand = s.hands[player];
  const first = (test: (a: Action) => boolean): Action | null => legal.find(test) ?? null;
  if (s.phase === 'DRAW') return first((a) => a.t === 'Draw' && a.from === (turn.from ?? 'deck'));
  if (s.phase === 'DISCARD') {
    // (the written card may have been thrown already, where the player may choose)
    const card = turn.toss && (hand.find(is(turn.toss)) ?? (script.freeThrow ? spareCards(script, s, player)[0] : undefined));
    return card ? first((a) => a.t === 'Discard' && a.card === card.id) : null;
  }
  if (s.phase !== 'ACT') return null;
  const act = turn.acts[stagedActs(s, player)];
  if (!act) return first((a) => a.t === 'EndAct');
  switch (act.t) {
    case 'grow': {
      const card = hand.find(is(act.card));
      return card ? first((a) => a.t === 'Sprout' && a.card === card.id && coordKey(a.coord) === act.at) : null;
    }
    case 'bloom': {
      const ids = act.cards.map((spec) => hand.find(is(spec))?.id);
      const at = [...act.at].sort().join('|');
      return first((a) => a.t === 'Bloom' && a.cards.length === ids.length && ids.every((id) => id !== undefined && a.cards.includes(id))
        && a.hexes.map(coordKey).sort().join('|') === at);
    }
    case 'bomb': return first((a) => a.t === 'PlayFruit' && coordKey(a.target) === act.at);
    case 'blast': return first((a) => a.t === 'MegaBomb' && coordKey(a.target) === act.at);
  }
};
