// A whole PACT match as one replayable record: the engine's seed and rules, the week, and the ordered
// log of moves, picks, calls and raises. Replaying it gives the same plates and the same ending
// anywhere.
import { apply, matchSetup, stateFromSetup } from '../engine/index.js';
import type { Action, Player, State } from '../engine/index.js';
import { PACT_RULES_VERSION } from './config.js';
import { callIt, letStand, newPact, observe, pickPact, raisePact } from './match.js';
import type { PactState, WeekKey } from './types.js';

export type PactLogEntry =
  | { t: 'move'; action: Action }
  | { t: 'pick'; seat: Player; pact: string }
  | { t: 'raise'; seat: Player }
  | { t: 'stand'; seat: Player }
  | { t: 'call'; caller: Player; named: string };

export type PactMatchRecord = {
  pactRules: string;
  engineRules: string;
  seed: number;
  week: WeekKey;
  log: PactLogEntry[];
};

/** Opens a PACT match: the engine's product opening and the pact layer, nothing picked yet. */
export const openPactMatch = (seed: number, week: WeekKey, engineRules?: string): { state: State; pact: PactState } =>
  ({ state: stateFromSetup(matchSetup(seed, engineRules)), pact: newPact(week, seed) });

/** One log entry applied to both layers. */
export const stepPactMatch = (m: { state: State; pact: PactState }, e: PactLogEntry): { state: State; pact: PactState } => {
  const { state, pact } = m;
  switch (e.t) {
    case 'pick': return { state, pact: pickPact(pact, state, e.seat, e.pact) };
    case 'raise': return { state, pact: raisePact(pact, state, e.seat) };
    case 'stand': return { state, pact: letStand(pact, state, e.seat) };
    case 'call': return { state, pact: callIt(pact, state, e.caller, e.named) };
    case 'move': {
      const next = apply(state, e.action);
      return { state: next, pact: observe(pact, state, e.action, next) };
    }
  }
};

/** Replays a record from the start. Throws on a rules version this build does not know. */
export const replayPactMatch = (r: PactMatchRecord): { state: State; pact: PactState } => {
  if (r.pactRules !== PACT_RULES_VERSION) throw new Error(`unknown pact rules "${r.pactRules}"`);
  let m = openPactMatch(r.seed, r.week, r.engineRules);
  for (const e of r.log) m = stepPactMatch(m, e);
  return m;
};
