// PACT on /test (docs/PACT.md, Phase 3): a test player for browser checks of a PACT match. It plays
// my seat the way a strong player chasing their own pact would: the shipped PACT bot's move
// (src/bots/pact) at level 9, fed from the page's own autosave and PACT run (the same pure tracker
// the page uses), so a check meets punches, breaks, calls and both endings in a real match.
// Nothing here touches the page's code: it reads the save, works the move out in Node and plays it
// through the test hook (`__severgrow.playFor`).
import type { Page } from 'playwright-core';
import { legalActions, newMatch, viewFor } from '../../../src/engine/index.js';
import type { Action, State } from '../../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../../src/bots/levels.js';
import { pactAction } from '../../../src/bots/pact/index.js';
import { PactTracker } from '../../src/pact-mode/run.js';
import type { PactRun } from '../../src/pact-mode/run.js';

/** The page's keys, unprefixed (the channel prefixes them inside the page). */
export const SAVE = 'severgrow.save.v7';
export const RUN = 'severgrow.pact.run.v1';
const LEVEL = 9;

export type Plate = { face: 'up' | 'sealed'; gold: boolean; status: string; pact: string | null };
export type Snapshot = {
  picked: boolean;
  ask: 'pick' | 'answer' | null;
  open: boolean;
  plates: [Plate | null, Plate | null];
  calls: { caller: 0 | 1; right: boolean; points: number }[];
  raises: { seat: 0 | 1; answer: 'call' | 'stand' | null }[];
  can: { call: boolean; raise: boolean };
  ended: 'score' | 'strangle' | null;
  moving: boolean;
  bonus: [number, number];
};

export const snapshot = (p: Page) => p.evaluate('(() => window.__severgrow.pact())()') as Promise<Snapshot | null>;
export const state = (p: Page) => p.evaluate('(() => window.__severgrow.state())()') as Promise<State | null>;
export const storedRun = async (p: Page): Promise<PactRun | null> => JSON.parse((await p.evaluate(`localStorage.getItem('${RUN}')`)) as string ?? 'null') as PactRun | null;
const storedActions = async (p: Page): Promise<Action[] | null> => {
  const raw = (await p.evaluate(`localStorage.getItem('${SAVE}')`)) as string | null;
  const save = raw ? JSON.parse(raw) as { actions?: Action[] } : null;
  return save?.actions ?? null;
};

/** Settled: a match on screen, no animation queued, and the plates are not mid-moment. */
export const settled = (p: Page, timeout = 120_000) =>
  p.waitForFunction('(() => { const g = window.__severgrow; const s = g.state(); const k = g.pact(); return !!s && !g.busy() && (s.phase === "GAME_OVER" || !k || !k.moving); })()', undefined, { timeout });

/** The plain player (`plain`): the first Bloom, else a Grow, else on through the turn. */
export const plainMoves = (legal: readonly Action[]): Action[] => {
  const pick = (t: Action['t']) => legal.find((a) => a.t === t);
  return [pick('Bloom'), pick('Sprout'), pick('EndAct'), pick('Discard'), pick('Draw'), ...legal].filter((a): a is Action => !!a);
};

/**
 * One move for my seat when it is mine to make (false: not my move yet). The move comes from the
 * PACT bot chasing my pick; if the save has not caught up with the screen yet, a plain legal move
 * is played instead (first a Grow, then the rest), so a check never stalls on timing. `plain` plays
 * only plain moves: a weak player, whom the bot soon Strangles.
 */
export const playMine = async (p: Page, st: State, cache: { tracker: PactTracker | null }, plain = false): Promise<boolean> => {
  if (st.phase === 'GAME_OVER' || st.actor !== 0) return false;
  // the table is waiting for my pick or my answer: no move until it has it
  if ((await snapshot(p))?.ask) return false;
  const run = plain ? null : await storedRun(p);
  const actions = plain ? null : await storedActions(p);
  let move: Action | null = null;
  if (run && actions) {
    if (!cache.tracker || cache.tracker.run.seed !== run.seed || cache.tracker.run.words.length !== run.words.length) cache.tracker = new PactTracker(run, newMatch(run.seed));
    const { state: at } = cache.tracker.sync(actions, { quiet: true });
    if (at.turnNumber === st.turnNumber && at.actor === 0 && at.phase === st.phase && at.hands[0].length === st.hands[0].length) {
      const v = viewFor(at, 0);
      const seed = botSeed(at.seed, LEVEL, at.turnNumber, actions.length);
      const seen = cache.tracker.botSeen(0);
      move = seen ? pactAction(v, LEVEL, seed, seen) : chooseLevelAction(v, LEVEL, seed);
    }
  }
  const legal = legalActions(viewFor(st, 0));
  const pick = (t: Action['t']) => legal.find((a) => a.t === t);
  const order = plain ? plainMoves(legal) : [move, pick('Sprout'), pick('Bloom'), pick('EndAct'), pick('Discard'), pick('Draw'), ...legal].filter((a): a is Action => !!a);
  for (const a of order) if (await p.evaluate(`(() => window.__severgrow.playFor(${JSON.stringify(a)}, 0))()`)) return true;
  return false;
};
