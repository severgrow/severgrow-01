// A whole PACT match as one replayable record: the engine's seed and rules, the week, both picks
// and the ordered log of moves and calls. Replaying it gives the same plates and the same ending
// anywhere (what a Daily Pact proof will rest on).
import { apply, matchSetup, stateFromSetup } from '../engine/index.js';
import type { Action, Player, State } from '../engine/index.js';
import { PACT_RULES_VERSION } from './config.js';
import { callIt, newPact, observe, pickPact } from './match.js';
import type { PactPick, PactState, WeekKey } from './types.js';

export type PactLogEntry = { t: 'move'; action: Action } | { t: 'call'; caller: Player; named: string };

export type PactMatchRecord = {
  pactRules: string;
  engineRules: string;
  seed: number;
  week: WeekKey;
  picks: [PactPick, PactPick];
  log: PactLogEntry[];
};

/** Opens a PACT match: the engine's product opening and the pact layer with both picks made. */
export const openPactMatch = (seed: number, week: WeekKey, picks: [PactPick, PactPick], engineRules?: string): { state: State; pact: PactState } => {
  const state = stateFromSetup(matchSetup(seed, engineRules));
  let pact = newPact(week, seed);
  pact = pickPact(pact, 0, picks[0].pact, picks[0].gold);
  pact = pickPact(pact, 1, picks[1].pact, picks[1].gold);
  return { state, pact };
};

/** One log entry applied to both layers. */
export const stepPactMatch = (m: { state: State; pact: PactState }, e: PactLogEntry): { state: State; pact: PactState } => {
  if (e.t === 'call') return { state: m.state, pact: callIt(m.pact, m.state, e.caller, e.named) };
  const next = apply(m.state, e.action);
  return { state: next, pact: observe(m.pact, m.state, e.action, next) };
};

/** Replays a record from the start. Throws on a rules version this build does not know. */
export const replayPactMatch = (r: PactMatchRecord): { state: State; pact: PactState } => {
  if (r.pactRules !== PACT_RULES_VERSION) throw new Error(`unknown pact rules "${r.pactRules}"`);
  let m = openPactMatch(r.seed, r.week, r.picks, r.engineRules);
  for (const e of r.log) m = stepPactMatch(m, e);
  return m;
};
