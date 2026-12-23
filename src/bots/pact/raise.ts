// PACT bots (docs/PACT.md section 12): the raise and its answer (owner, 2026-12-23: "late in the game
// you can double your own pact. The other player sees it and calls it or lets it stand").
//
// Both sides weigh the same two public things: how likely each pact on the table is to be done at the
// end from where the match stands (CHANCE, learned from bot games), and how plainly the plate reads
// (read.ts). A raise says "mine is coming good", so the one who answers leans to the pacts that look
// done; the one who raises first asks how it would read from the other side of the table.
import { opponent } from '../../engine/index.js';
import type { Player, State, View } from '../../engine/index.js';
import { ownTurnOf, pactById } from '../../pact/index.js';
import type { PactDef, SeatLedger } from '../../pact/index.js';
import { stateFromView } from './play.js';
import type { PactSeen } from './play.js';
import { plateFeatures, readPlate } from './read.js';
import type { ReaderModel } from './read.js';

/** How far the match has run, by the draw pile: 0 early, 1 at most 12 cards, 2 at most 4, 3 the final turns. */
export const stageOf = (s: State): number => (s.deckFinal || !s.deck.length ? 3 : s.deck.length <= 4 ? 2 : s.deck.length <= 12 ? 1 : 0);

/** Steps a pact is short of done, 0 (done, held, or a vow unbroken) to 3; null when it is lost for good. */
export const gapOf = (d: PactDef, me: SeatLedger, s: State, seat: Player): number | null => {
  if (d.kind === 'vow') return d.broken(me, s, seat) ? null : 0;
  if (d.kind === 'goal' ? d.met(me, s, seat) : d.held(me, s, seat)) return 0;
  const { have, need } = d.progress(me, s, seat);
  return Math.min(3, Math.max(1, need - have));
};

/** Per pact, by stage then gap: how often a player going for it had it done at the end. */
export type ChanceTable = Readonly<Record<string, readonly (readonly number[])[]>>;

/** How likely this pact is to be done at the end if the seat holds it: public facts only. */
export const chanceOf = (table: ChanceTable, id: string, me: SeatLedger, s: State, seat: Player): number => {
  const d = pactById(id);
  const gap = gapOf(d, me, s, seat);
  if (gap === null) return 0;
  if (d.kind === 'goal' && gap === 0) return 1;
  return table[id]?.[stageOf(s)]?.[gap] ?? (gap === 0 ? 0.8 : 0.2);
};

/** Each bot at the raise: the points a raise must promise, and the points a call must promise. */
export const NERVE: Record<number, { raise: number; answer: number }> = {
  9: { raise: 0.6, answer: 0.4 },
  10: { raise: 1, answer: 0.8 },
  11: { raise: 0.2, answer: 0 },
  12: { raise: 0.8, answer: 0.6 },
};
const nerveOf = (level: number) => NERVE[level] ?? NERVE[9]!;

export type Reading = {
  /** How likely the raised plate is each pact on the table (summing to 1). */
  odds: number[];
  /** The best name to call and what calling it is worth against letting it stand, in points. */
  best: number;
  gain: number;
};

/** A raised plate as the other side reads it: the board's reading, leaning to pacts that look done. */
export const readRaise = (
  model: ReaderModel, table: ChanceTable, offer: readonly string[], me: SeatLedger, s: State, seat: Player, calledWrong: readonly string[] = [],
): Reading => {
  const read = readPlate(model, offer, plateFeatures(me, s, seat), ownTurnOf(s, seat));
  const chance = offer.map((id) => chanceOf(table, id, me, s, seat));
  const w = offer.map((id, i) => (calledWrong.includes(id) ? 0 : read[i]! * (0.08 + chance[i]! * chance[i]!)));
  const z = w.reduce((a, x) => a + x, 0) || 1;
  const odds = w.map((x) => x / z);
  let best = -1;
  let gain = -Infinity;
  offer.forEach((id, i) => {
    if (calledWrong.includes(id)) return;
    const v = pactById(id).value;
    // right: V for me and their raised plate (2V done, -V not) gone; wrong: -V
    const g = odds[i]! * (v + v * (3 * chance[i]! - 1)) - (1 - odds[i]!) * v;
    if (g > gain) { gain = g; best = i; }
  });
  return { odds, best, gain };
};

/** What a bot knows when a raise is on the table or could be: the table, the public ledgers, its own call. */
export type RaiseSeen = Pick<PactSeen, 'ledgers' | 'startingPlayer' | 'deckFinal'> & {
  offer: readonly [string, string, string];
  /** The pacts this seat has already named wrong. */
  calledWrong: readonly string[];
};

/** The bot's answer to a raise: a pact to call, or null to let it stand. */
export const answerFor = (v: View, level: number, seen: RaiseSeen, model: ReaderModel, table: ChanceTable): string | null => {
  const s = stateFromView(v, seen);
  const them = opponent(v.player);
  const r = readRaise(model, table, seen.offer, seen.ledgers[them], s, them, seen.calledWrong);
  return r.best >= 0 && r.gain > nerveOf(level).answer ? seen.offer[r.best]! : null;
};

/** What raising is worth to the bot now, in points: its own chance, against being read. */
export const raiseWorth = (v: View, seen: RaiseSeen & { mine: string }, model: ReaderModel, table: ChanceTable): number => {
  const s = stateFromView(v, seen);
  const seat = v.player;
  const q = chanceOf(table, seen.mine, seen.ledgers[seat], s, seat);
  const val = pactById(seen.mine).value;
  const r = readRaise(model, table, seen.offer, seen.ledgers[seat], s, seat);
  const right = r.odds[seen.offer.indexOf(seen.mine)] ?? 0;
  const others = seen.offer.filter((id) => id !== seen.mine);
  const miss = others.reduce((a, id) => a + pactById(id).value, 0) / Math.max(1, others.length);
  const stands = val * (2 * q - 1);
  const called = r.gain > 0 ? 0.7 : 0.25; // nobody plays exactly like the bot: never certain either way
  return (1 - called) * stands + called * (right * -(val * q + val) + (1 - right) * (stands + miss));
};

/** Whether the bot raises on this turn (`roll` 0..1, seeded: it does not always raise at the first chance). */
export const raiseFor = (v: View, level: number, seen: RaiseSeen & { mine: string }, model: ReaderModel, table: ChanceTable, roll: number): boolean =>
  roll < 0.65 && raiseWorth(v, seen, model, table) > nerveOf(level).raise;
