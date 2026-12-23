// The public ledger: what each seat has done so far, read from the engine's own events (eventsOf).
// It never changes the engine's state and needs nothing the engine does not already report.
import { coordKey, eventsOf, hexDistance, homeCoord, parseKey } from '../engine/index.js';
import type { Action, Coord, Player, State } from '../engine/index.js';
import { ringKeys, tilesOf } from './pool.js';
import type { SeatLedger } from './types.js';

export const emptyLedger = (): SeatLedger => ({
  turns: 0, blooms: 0, bloomMax: 0, bloomTurn: 0, bloomsThatTurn: 0, twinBloom: false, firstBloomTurn: null,
  strengthens: 0, bombs: 0, blasts: 0, takes: 0, goldTakes: 0, takeStreak: 0, lastTakeTurn: 0, bestTakeStreak: 0, farthestPlaced: 0, centreRun: 0, centreBest: 0, centreTaken: 0, goldHeldMax: 0, tilesMax: 0, theirSideMax: 0, theirSidePlaced: 0, ringClosed: false, ringClosedTurn: null, ninesPlaced: 0, lowestCardPlayed: 0, cutsMade: 0, mostCutInOneMove: 0, topTakes: 0, theirRingMax: 0, firstHitTurn: null, tilesLost: 0,
  goldInOneMove: 0, goldClaimed: 0, throwPileDraws: 0, highestCardPlayed: 0, highestThrown: 0,
});

const other = (p: Player): Player => (p === 0 ? 1 : 0);

/** The seat's own turn count during a state (its current turn included when it is moving). */
export const ownTurnOf = (s: State, seat: Player): number => {
  const first = s.startingPlayer ?? 0;
  return Math.floor((s.turnNumber + (seat === first ? 1 : 0)) / 2);
};

const rankOf = (s: State, seat: Player, id: number): number => s.hands[seat].find((c) => c.id === id)?.rank ?? 0;
const CENTRE = '0,0';

/** A number put on the board: the lowest so far, and the 9s. */
const played = (me: SeatLedger, rank: number) => {
  if (rank <= 0) return;
  me.lowestCardPlayed = me.lowestCardPlayed === 0 ? rank : Math.min(me.lowestCardPlayed, rank);
  if (rank === 9) me.ninesPlaced++;
};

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
  const them = other(p);
  // their highest strength on the board the moment before the move: taking a tile of it is a top take
  let top = 0;
  for (const [, st] of tilesOf(before, them)) top = Math.max(top, st);
  /** On their side: nearer their home than its own (the centre is no one's). */
  const over = (h: Coord): boolean => hexDistance(h, homeCoord(them, before.config)) < hexDistance(h, homeCoord(p, before.config));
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
        me.highestCardPlayed = Math.max(me.highestCardPlayed, ...ranks);
        if (me.bloomTurn === turn) me.bloomsThatTurn++;
        else {
          me.bloomTurn = turn;
          me.bloomsThatTurn = 1;
        }
        if (me.bloomsThatTurn >= 2) me.twinBloom = true;
        if (me.firstBloomTurn === null) me.firstBloomTurn = turn;
        for (const h of e.hexes) if (before.terrain[coordKey(h)] === 'rich' && before.board[coordKey(h)]?.owner !== p) gold++;
        for (const h of e.hexes) if (over(h)) me.theirSidePlaced++;
        for (const h of e.hexes) me.farthestPlaced = Math.max(me.farthestPlaced, hexDistance(h, homeCoord(p, before.config)));
        for (const r of ranks) played(me, r);
        break;
      }
      case 'Sprout': {
        me.highestCardPlayed = Math.max(me.highestCardPlayed, rankOf(before, e.player, e.card));
        if (before.terrain[coordKey(e.coord)] === 'rich' && before.board[coordKey(e.coord)]?.owner !== p) gold++;
        if (over(e.coord)) me.theirSidePlaced++;
        me.farthestPlaced = Math.max(me.farthestPlaced, hexDistance(e.coord, homeCoord(p, before.config)));
        played(me, rankOf(before, e.player, e.card));
        break;
      }
      case 'Strengthen':
        me.strengthens++;
        me.highestCardPlayed = Math.max(me.highestCardPlayed, e.newStrength);
        played(me, e.newStrength);
        break;
      case 'Overgrow':
        me.takes++;
        if (before.terrain[coordKey(e.coord)] === 'rich') me.goldTakes++;
        if (me.lastTakeTurn !== turn) {
          me.takeStreak = me.lastTakeTurn === turn - 1 ? me.takeStreak + 1 : 1;
          me.lastTakeTurn = turn;
          me.bestTakeStreak = Math.max(me.bestTakeStreak, me.takeStreak);
        }
        L[e.oldOwner].tilesLost++;
        if (e.oldOwner === them && e.oldStrength === top) me.topTakes++;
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
          me.cutsMade += e.coords.length;
          cut += e.coords.length;
          hit();
        }
        break;
      default:
        break;
    }
  }
  if (after.board[CENTRE]?.owner === p && before.board[CENTRE]?.owner !== p) me.centreTaken++;
  if (action.t === 'Discard') me.highestThrown = Math.max(me.highestThrown, rankOf(before, p, action.card));
  me.mostCutInOneMove = Math.max(me.mostCutInOneMove, cut);
  me.goldInOneMove = Math.max(me.goldInOneMove, gold);
  me.goldClaimed += gold;
  const mine = tilesOf(after, p);
  me.tilesMax = Math.max(me.tilesMax, mine.length);
  me.goldHeldMax = Math.max(me.goldHeldMax, mine.filter(([k]) => after.terrain[k] === 'rich').length);
  const ownHome = homeCoord(p, after.config);
  const theirHome = homeCoord(other(p), after.config);
  me.theirSideMax = Math.max(me.theirSideMax, mine.filter(([k]) => hexDistance(parseKey(k), theirHome) < hexDistance(parseKey(k), ownHome)).length);
  me.theirRingMax = Math.max(me.theirRingMax, ringKeys(after, them).filter((k) => after.board[k]?.owner === p).length);
  if (ringKeys(after, p).every((k) => after.board[k]?.owner === p)) {
    me.ringClosed = true;
    me.ringClosedTurn ??= turn;
  }
  if (after.turnPlayer !== p || after.phase === 'GAME_OVER') {
    // the mover's turn has ended: did it end holding the centre?
    me.centreRun = after.board[CENTRE]?.owner === p ? me.centreRun + 1 : 0;
    me.centreBest = Math.max(me.centreBest, me.centreRun);
  }
  return L;
};

/** The hex a seat's home is on (re-exported for readers of the ledger). */
export const homeKey = (s: State, seat: Player): string => coordKey(homeCoord(seat, s.config));
