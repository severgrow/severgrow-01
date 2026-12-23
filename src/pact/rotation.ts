// One match's deal of three (docs/PACT.md section 1). Pure and seeded: the same week and match seed
// give the same three everywhere. All nine pacts are on offer every week (pact-1.0; before it the
// pool was larger and part of it rested); the week still salts the deal, so a record names it.
import { deriveSeed, mulberry32 } from '../engine/index.js';
import { PACT_DEAL_STREAM } from './config.js';
import { LOOK_ALIKE } from './lookalike.js';
import { PACTS } from './pool.js';
import type { PactKind, WeekKey } from './types.js';

/** FNV-1a over a string's character codes: a 32-bit number for seeding. */
const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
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
 * Each look-alike pair on a table makes it this much rarer before the shares are evened out. With nine
 * pacts there are only 27 tables (pact-1.0), so this is a lean, not a ban: at pact-0.9's 1/256 half of
 * them were never dealt and 60 matches saw 14 different tables.
 */
const ALIKE_PENALTY = 1 / 4;
/** Rounds of evening out; the shares settle well before this (checked to 1e-15). */
const BALANCE_ROUNDS = 200;

/**
 * How often each table is dealt (weights, not yet summed to one). Every pact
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

/** Every table there is: each goal x end pact x vow, in id order (never in source order). */
export const pactTables = (): [string, string, string][] => {
  const ids = (k: PactKind) => PACTS.filter((p) => p.kind === k).map((p) => p.id).sort();
  const tables: [string, string, string][] = [];
  for (const g of ids('goal')) for (const e of ids('end')) for (const v of ids('vow')) tables.push([g, e, v]);
  return tables;
};
const TABLES = pactTables();
const WEIGHTS = tableWeights(TABLES);
const TOTAL = WEIGHTS.reduce((a, b) => a + b, 0);

/**
 * The three pacts on the table for one match: one goal, one end pact and one vow. The owner's rule (2026-12-17): the three should look different on the board, so
 * reading the other player's play for Call It pays. Every pact still gets its even share of
 * deals (a pact that looks like many others is never quietly dropped); within that, tables with two
 * look-alike pacts are as rare as possible (see `tableWeights`). Seeded by the week and match seed.
 */
export const dealOffer = (week: WeekKey, matchSeed: number): [string, string, string] => {
  if (!Number.isSafeInteger(matchSeed)) throw new Error(`seed must be an integer, got ${matchSeed}`);
  const rng = mulberry32(deriveSeed((hash(week) ^ (matchSeed >>> 0)) >>> 0, PACT_DEAL_STREAM));
  let r = rng() * TOTAL;
  for (let i = 0; i < TABLES.length; i++) {
    r -= WEIGHTS[i]!;
    if (r < 0) return [...TABLES[i]!];
  }
  return [...TABLES[TABLES.length - 1]!];
};
