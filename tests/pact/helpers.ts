// Hand-built positions for the PACT tests, on the normal board (homes at -2,2 and 2,-2).
import { createCards, newGame } from '../../src/engine/index.js';
import type { Card, Phase, Player, State, Suit } from '../../src/engine/index.js';
import { newPact } from '../../src/pact/index.js';
import type { Offer, PactState, PowerId } from '../../src/pact/index.js';
import { fixture } from '../helpers.js';

type Spec = number | [number, Suit];
/** A position with P0 to move. Cards are taken from a real deck (0 = a Bomb card). */
export const position = (o: {
  tiles: Record<string, [Player, number]>; rich?: string[]; rock?: string[]; hand: Spec[]; oppHand?: Spec[]; phase?: Phase; turn?: number;
  deckFinal?: State['deckFinal']; pile?: number;
}): State => {
  const base = newGame(5);
  const f = fixture({ tiles: o.tiles, ...(o.rich ? { rich: o.rich } : {}), ...(o.rock ? { rock: o.rock } : {}) });
  const pool = createCards(base.config);
  const take = (specs: Spec[]): Card[] =>
    specs.map((sp) => {
      const [rank, suit] = Array.isArray(sp) ? sp : [sp, undefined];
      const i = pool.findIndex((c) => (rank === 0 ? c.suit === null : c.rank === rank && c.suit !== null && (suit === undefined || c.suit === suit)));
      if (i < 0) throw new Error(`no card ${String(sp)}`);
      return pool.splice(i, 1)[0]!;
    });
  const hand = take(o.hand);
  const opp = take(o.oppHand ?? [1, 1, 2]);
  return {
    ...base, config: f.config, board: f.board, terrain: f.terrain, hands: [hand, opp], deck: o.pile === undefined ? pool : pool.slice(0, o.pile), discard: [],
    phase: o.phase ?? 'ACT', turnPlayer: 0, actor: 0, startingPlayer: 0, turnNumber: o.turn ?? 7,
    sproutsThisTurn: 0, drawnFromDiscard: null, deckFinal: o.deckFinal ?? null, history: [],
  };
};
export const cardOf = (s: State, seat: Player, rank: number): number => s.hands[seat].find((c) => (rank === 0 ? c.suit === null : c.rank === rank))!.id;
/** The same position with the other player to move. */
export const theirTurn = (s: State): State => ({ ...s, turnPlayer: 1, actor: 1, turnNumber: s.turnNumber + 1 });
export const table = (offer: Offer, p0: PowerId | null, p1: PowerId | null): PactState => {
  const ps = newPact(1, offer);
  return { ...ps, seats: [{ ...ps.seats[0], power: p0 }, { ...ps.seats[1], power: p1 }] };
};
