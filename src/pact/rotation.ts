// This week's pacts and one match's deal of three (docs/PACT.md, "The week and the deal").
// Pure and seeded: the same week gives the same twelve everywhere, and the same week and match
// seed give the same three.
import { deriveSeed, mulberry32, shuffle } from '../engine/index.js';
import { PACT_CONFIG, PACT_DEAL_STREAM, PACT_WEEK_STREAM } from './config.js';
import { LOOK_ALIKE } from './lookalike.js';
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

/**
 * The pacts active in a week: up to an equal share of goals, end pacts and vows, in a seeded order.
 * Each kind always rests at least one, so every week differs from the last.
 */
export const activePacts = (week: WeekKey): PactDef[] => {
  const each = Math.floor(PACT_CONFIG.activePerWeek / KINDS.length);
  const rng = mulberry32(deriveSeed(hash(week), PACT_WEEK_STREAM));
  return KINDS.flatMap((k) => {
    const all = byKind(k);
    return shuffle(all, rng).slice(0, Math.min(each, all.length - 1));
  });
};

const ALIKE = new Set(LOOK_ALIKE.map(([a, b]) => (a < b ? `${a}|${b}` : `${b}|${a}`)));

/** Two pacts the other player could hardly tell apart from the board (the bots' reader, `LOOK_ALIKE`). */
export const looksAlike = (a: string, b: string): boolean => ALIKE.has(a < b ? `${a}|${b}` : `${b}|${a}`);

/** How many pairs on a table look alike. */
const alikePairs = (ids: readonly string[]): number => {
  let n = 0;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (looksAlike(ids[i]!, ids[j]!)) n++;
  return n;
};

/**
 * Each look-alike pair on a table makes it this much rarer before the shares are evened out. pact-0.9
 * (new vows, new look-alikes): 1/32 kept 62% of deals look-different, 1/256 keeps 65% as before
 * (the fair ceiling is about 66%), and every pact still holds its exact share.
 */
const ALIKE_PENALTY = 1 / 256;
/** Rounds of evening out; the shares settle well before this (checked to 1e-15). */
const BALANCE_ROUNDS = 200;

/**
 * How often each of the week's tables is dealt (weights, not yet summed to one). Every active pact
 * is dealt its even share of its kind; within that, tables with look-alike pairs are as rare as the
 * shares allow. A table starts at ALIKE_PENALTY per look-alike pair, then each pact's tables are
 * scaled in turn until every pact holds its share (iterative proportional fitting).
 */
export const tableWeights = (tables: readonly (readonly [string, string, string])[]): number[] => {
  const w = tables.map((t) => {
    let x = 1;
    for (let k = alikePairs(t); k > 0; k--) x *= ALIKE_PENALTY;
    return x;
  });
  const slots = [0, 1, 2].map((s) => [...new Set(tables.map((t) => t[s]!))]);
  for (let round = 0; round < BALANCE_ROUNDS; round++)
    for (let s = 0; s < 3; s++)
      for (const id of slots[s]!) {
        let sum = 0;
        for (let i = 0; i < tables.length; i++) if (tables[i]![s] === id) sum += w[i]!;
        const scale = 1 / slots[s]!.length / sum;
        for (let i = 0; i < tables.length; i++) if (tables[i]![s] === id) w[i]! *= scale;
      }
  return w;
};

/** The week's tables: every goal x end pact x vow of the active pacts, in id order. */
export const weekTables = (week: WeekKey): [string, string, string][] => {
  const active = activePacts(week);
  const ids = (k: PactKind) => active.filter((p) => p.kind === k).map((p) => p.id).sort();
  const tables: [string, string, string][] = [];
  for (const g of ids('goal')) for (const e of ids('end')) for (const v of ids('vow')) tables.push([g, e, v]);
  return tables;
};

/**
 * The three pacts on the table for one match: one goal, one end pact and one vow from this week's
 * active pacts. The owner's rule (2026-12-17): the three should look different on the board, so
 * reading the other player's play for Call It pays. Every active pact still gets its even share of
 * deals (a pact that looks like many others is never quietly dropped); within that, tables with two
 * look-alike pacts are as rare as possible (see `tableWeights`). Seeded by the week and match seed.
 */
export const dealOffer = (week: WeekKey, matchSeed: number): [string, string, string] => {
  if (!Number.isSafeInteger(matchSeed)) throw new Error(`seed must be an integer, got ${matchSeed}`);
  const tables = weekTables(week);
  const w = tableWeights(tables);
  let total = 0;
  for (const x of w) total += x;
  const rng = mulberry32(deriveSeed((hash(week) ^ (matchSeed >>> 0)) >>> 0, PACT_DEAL_STREAM));
  let r = rng() * total;
  for (let i = 0; i < tables.length; i++) {
    r -= w[i]!;
    if (r < 0) return tables[i]!;
  }
  return tables[tables.length - 1]!;
};
