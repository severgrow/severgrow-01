// PACT on /test (docs/PACT.md section 13): the page's pure match layer. No DOM, no clock, no storage.
//
// A PACT run is what a PACT match adds to an ordinary offline match: its seed, its bot and the table
// (the three powers, who holds what, what was guessed). The table only changes when something final
// happens; the page then starts the match's log again from that position (Session.rebase) and stores
// both together, so a reload always finds a table and a position that agree.
import { botSeed } from '../../../src/bots/levels.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import { pactGuess, pactPick, pactUse, tableSeen } from '../../../src/bots/pact/index.js';
import { coordKey, parseKey, scores, viewFor } from '../../../src/engine/index.js';
import type { Action, Player, State } from '../../../src/engine/index.js';
import { canGuess, canUse, isPowerId, mustPick, newPact } from '../../../src/pact/index.js';
import type { PactState, PowerId } from '../../../src/pact/index.js';
import type { Step } from '../logic/anim.js';
import { HARD_TOP_ROTATION } from '../logic/difficulty.js';

/** 3: pact-2.0 (powers). A run saved by an older build is let go. */
export const PACT_RUN_VERSION = 3;
export type PactRun = { v: typeof PACT_RUN_VERSION; seed: number; bot: number; ps: PactState };

/** The bots of a PACT match, in turn by seed: level 9 and the three level-10 playstyles. */
export const pactBotFor = (seed: number): BotLevel => HARD_TOP_ROTATION[(seed >>> 0) % HARD_TOP_ROTATION.length]!;
export const newPactRun = (seed: number, bot: number): PactRun => ({ v: PACT_RUN_VERSION, seed, bot, ps: newPact(seed) });

const STATUSES = ['held', 'used', 'out', 'lost'];
/** A stored run this build can play on with. */
export const isPactRun = (x: unknown): x is PactRun => {
  const r = x as PactRun | null;
  if (!r || typeof r !== 'object' || r.v !== PACT_RUN_VERSION || !Number.isSafeInteger(r.seed) || typeof r.bot !== 'number') return false;
  const ps = r.ps as PactState | undefined;
  return Array.isArray(ps?.offer) && ps.offer.length === 3 && ps.offer.every(isPowerId) && Array.isArray(ps.seats) && ps.seats.length === 2
    && ps.seats.every((s) => !!s && (s.power === null || ps.offer.includes(s.power)) && STATUSES.includes(s.status)
      && (s.guessed === null || (isPowerId(s.guessed?.named) && typeof s.guessed.right === 'boolean')));
};

/** What the bot says at the start of its turn: its pick, or a guess. Null: nothing. */
export type BotWord = { k: 'pick' | 'guess'; power: PowerId };
export const botWord = (ps: PactState, s: State, seat: Player, bot: number): BotWord | null => {
  if (mustPick(ps, s, seat)) return { k: 'pick', power: pactPick(viewFor(s, seat), tableSeen(ps, s, seat), botSeed(s.seed, bot as BotLevel, seat, 1001)) };
  if (s.phase === 'DRAW' && canGuess(ps, s, seat)) {
    const power = pactGuess(viewFor(s, seat), tableSeen(ps, s, seat));
    if (power) return { k: 'guess', power };
  }
  return null;
};
/** Whether the bot uses its power at this step, and on which tile. */
export const botUse = (ps: PactState, s: State, seat: Player): { key: string | null } | null =>
  canUse(ps, s, seat) ? pactUse(viewFor(s, seat), ps.seats[seat].power!, tableSeen(ps, s, seat)) : null;

/** The engine move a power looks like, for the parts of the page that read a move's shape. */
export const actionFor = (key: string | null): Action => (key === null ? { t: 'EndAct' } : { t: 'Sprout', card: -1, coord: parseKey(key) });

/**
 * A power as animation steps, in the board's own words: a tile grows on the rock or over the weak one,
 * a wall takes what stood there, and what it cuts off falls. The last step always sets the real board.
 */
export const powerSteps = (before: State, after: State, seat: Player, power: PowerId, key: string | null, strength: number): Step[] => {
  const steps: Step[] = [];
  const old = key === null ? null : before.board[key];
  if (key !== null && (power === 'bridge' || power === 'steal')) {
    steps.push({ k: 'grow', style: 'sprout', player: seat, tiles: [old ? { key, strength, replaced: true, replacedStrength: old.strength } : { key, strength, replaced: false }] });
  } else if (key !== null && old) steps.push({ k: 'remove', reason: 'fruit', keys: [key] });
  for (const cut of after.lastResolution?.severed ?? []) steps.push({ k: 'sever', player: cut.player, by: seat, keys: cut.coords.map(coordKey), origin: key ?? coordKey(cut.coords[0]!) });
  if (after.phase === 'GAME_OVER' && after.result) {
    if (after.result.winner !== null) steps.push({ k: 'strangle', loser: after.result.winner === 0 ? 1 : 0 });
    steps.push({ k: 'end', result: after.result });
  }
  steps.push({ k: 'sync', board: Object.fromEntries(Object.entries(after.board).map(([k, t]) => [k, t ? { ...t } : null])), scores: scores(after) });
  return steps;
};
