// The public ledger: what each seat has done so far, read from the engine's own events (eventsOf).
// It never changes the engine's state and needs nothing the engine does not already report.
import { coordKey, eventsOf, homeCoord, score } from '../engine/index.js';
import type { Action, Player, State } from '../engine/index.js';
import { PACT_CONFIG } from './config.js';
import { ringKeys } from './pool.js';
import type { SeatLedger } from './types.js';

export const emptyLedger = (): SeatLedger => ({
  turns: 0, blooms: 0, bloomMax: 0, setBloomMax: 0, bloomTurn: 0, bloomsThatTurn: 0, twinBloom: false, firstBloomTurn: null,
  strengthens: 0, bombs: 0, blasts: 0, takes: 0, takeHighest: 0, mostCutInOneMove: 0, firstHitTurn: null, tilesLost: 0,
  goldInOneMove: 0, throwPileDraws: 0, highestCardPlayed: 0, enemyNextToHomeEver: false, diffAfterTurn5: null,
});

const other = (p: Player): Player => (p === 0 ? 1 : 0);

/** The seat's own turn count during a state (its current turn included when it is moving). */
export const ownTurnOf = (s: State, seat: Player): number => {
  const first = s.startingPlayer ?? 0;
  return Math.floor((s.turnNumber + (seat === first ? 1 : 0)) / 2);
};

const rankOf = (s: State, seat: Player, id: number): number => s.hands[seat].find((c) => c.id === id)?.rank ?? 0;

/**
 * Both ledgers after one engine step (before --action--> after). Pure: returns new ledgers.
 */
export const stepLedger = (ledger: readonly [SeatLedger, SeatLedger], before: State, action: Action, after: State): [SeatLedger, SeatLedger] => {
  const L: [SeatLedger, SeatLedger] = [{ ...ledger[0] }, { ...ledger[1] }];
  const p = before.turnPlayer;
  const me = L[p];
  const turn = ownTurnOf(before, p);
  me.turns = Math.max(me.turns, turn);
  let cut = 0; // their tiles this move removed or took
  let gold = 0; // gold hexes this move newly claimed
  const hit = () => {
    if (me.firstHitTurn === null) me.firstHitTurn = turn;
  };
  for (const e of eventsOf(before, action, after)) {
    switch (e.t) {
      case 'Draw':
        if (e.from === 'discard') L[e.player].throwPileDraws++;
        break;
      case 'Bloom': {
        const ranks = e.cards.map((id) => rankOf(before, e.player, id));
        me.blooms++;
        me.bloomMax = Math.max(me.bloomMax, e.cards.length);
        if (ranks.every((r) => r === ranks[0])) me.setBloomMax = Math.max(me.setBloomMax, e.cards.length);
        me.highestCardPlayed = Math.max(me.highestCardPlayed, ...ranks);
        if (me.bloomTurn === turn) me.bloomsThatTurn++;
        else {
          me.bloomTurn = turn;
          me.bloomsThatTurn = 1;
        }
        if (me.bloomsThatTurn >= 2) me.twinBloom = true;
        if (me.firstBloomTurn === null) me.firstBloomTurn = turn;
        for (const h of e.hexes) if (before.terrain[coordKey(h)] === 'rich' && before.board[coordKey(h)]?.owner !== p) gold++;
        break;
      }
      case 'Sprout': {
        me.highestCardPlayed = Math.max(me.highestCardPlayed, rankOf(before, e.player, e.card));
        if (before.terrain[coordKey(e.coord)] === 'rich' && before.board[coordKey(e.coord)]?.owner !== p) gold++;
        break;
      }
      case 'Strengthen':
        me.strengthens++;
        me.highestCardPlayed = Math.max(me.highestCardPlayed, e.newStrength);
        break;
      case 'Overgrow':
        me.takes++;
        me.takeHighest = Math.max(me.takeHighest, e.oldStrength);
        L[e.oldOwner].tilesLost++;
        cut++;
        hit();
        break;
      case 'FruitCard':
        me.bombs++;
        L[other(e.player)].tilesLost++;
        cut++;
        hit();
        break;
      case 'MegaBomb':
        me.blasts++;
        L[other(e.player)].tilesLost += e.destroyed.length;
        cut += e.destroyed.length;
        if (e.destroyed.length > 0) hit();
        break;
      case 'Sever':
        L[e.player].tilesLost += e.coords.length;
        if (e.player !== p) {
          cut += e.coords.length;
          hit();
        }
        break;
      default:
        break;
    }
  }
  me.mostCutInOneMove = Math.max(me.mostCutInOneMove, cut);
  me.goldInOneMove = Math.max(me.goldInOneMove, gold);
  for (const seat of [0, 1] as const) {
    if (!L[seat].enemyNextToHomeEver && ringKeys(after, seat).some((k) => after.board[k]?.owner === other(seat))) L[seat].enemyNextToHomeEver = true;
  }
  // The comeback snapshot: when this seat's COMEBACK turn ends (the turn passes, or the game ends).
  if (turn === PACT_CONFIG.comebackTurn && me.diffAfterTurn5 === null && (after.turnPlayer !== p || after.phase === 'GAME_OVER')) {
    me.diffAfterTurn5 = score(after, p) - score(after, other(p));
  }
  return L;
};

/** The hex a seat's home is on (re-exported for readers of the ledger). */
export const homeKey = (s: State, seat: Player): string => coordKey(homeCoord(seat, s.config));
