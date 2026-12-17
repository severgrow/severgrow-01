// This week's pacts and one match's deal of three (docs/PACT.md, "The week and the deal").
// Pure and seeded: the same week gives the same twelve everywhere, and the same week and match
// seed give the same three.
import { deriveSeed, mulberry32, shuffle } from '../engine/index.js';
import { PACT_CONFIG, PACT_DEAL_STREAM, PACT_WEEK_STREAM } from './config.js';
import { PACTS } from './pool.js';
import type { PactDef } from './pool.js';
import type { PactKind, WeekKey } from './types.js';

const KINDS: readonly PactKind[] = ['goal', 'end', 'vow'];

/** FNV-1a over a string's character codes: a 32-bit number for seeding. */
const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** The pool in id order, by kind (the shuffles start from a fixed order, never from source order). */
const byKind = (kind: PactKind): PactDef[] => PACTS.filter((p) => p.kind === kind).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** The pacts active in a week: an equal share of goals, end pacts and vows, in a seeded order. */
export const activePacts = (week: WeekKey): PactDef[] => {
  const each = Math.floor(PACT_CONFIG.activePerWeek / KINDS.length);
  const rng = mulberry32(deriveSeed(hash(week), PACT_WEEK_STREAM));
  return KINDS.flatMap((k) => shuffle(byKind(k), rng).slice(0, each));
};

const shares = (a: PactDef, b: PactDef): boolean => a.tags.some((t) => b.tags.includes(t));

/**
 * The three pacts on the table for one match: one goal, one end pact and one vow from this week's
 * twelve, chosen so at least two of them want something in common (a good player can read them, a
 * clever one can feint). Seeded by the week and the match seed.
 */
export const dealOffer = (week: WeekKey, matchSeed: number): [string, string, string] => {
  if (!Number.isSafeInteger(matchSeed)) throw new Error(`seed must be an integer, got ${matchSeed}`);
  const active = activePacts(week);
  const rng = mulberry32(deriveSeed((hash(week) ^ (matchSeed >>> 0)) >>> 0, PACT_DEAL_STREAM));
  const [goals, ends, vows] = KINDS.map((k) => shuffle(active.filter((p) => p.kind === k), rng)) as [PactDef[], PactDef[], PactDef[]];
  let first: [string, string, string] | null = null;
  for (const g of goals) for (const e of ends) for (const v of vows) {
    first ??= [g.id, e.id, v.id];
    if (shares(g, e) || shares(g, v) || shares(e, v)) return [g.id, e.id, v.id];
  }
  return first!;
};
