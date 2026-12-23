// PACT on /test (docs/PACT.md section 13): a test player for browser checks of a PACT match. My seat is
// played by one of the game's own practice bots, worked out in Node from the position on screen and
// played through the test hook (`__severgrow.playFor`); nothing here touches the page's code.
import type { Page } from 'playwright-core';
import { legalActions, viewFor } from '../../../src/engine/index.js';
import type { Action, State } from '../../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../../src/bots/levels.js';
import type { PactRun } from '../../src/pact-mode/run.js';
import type { PactSnapshot } from '../../src/pact-mode/mode.js';

/** The page's keys, unprefixed (the channel prefixes them inside the page). */
export const SAVE = 'severgrow.save.v7';
export const RUN = 'severgrow.pact.run.v1';
export const HELP = 'severgrow.pact.help.v3';
/** My seat's practice bot: strong enough for a whole match, quick enough to work out in Node. */
export const MY_LEVEL = 6;

export const snapshot = (p: Page) => p.evaluate('(() => window.__severgrow.pact())()') as Promise<PactSnapshot | null>;
export const state = (p: Page) => p.evaluate('(() => window.__severgrow.state())()') as Promise<State | null>;
export const storedRun = async (p: Page): Promise<PactRun | null> => JSON.parse((await p.evaluate(`localStorage.getItem('${RUN}')`)) as string ?? 'null') as PactRun | null;

/** Settled: a match on screen, no animation queued, and no moment is playing at the table. */
export const settled = (p: Page, timeout = 120_000) =>
  p.waitForFunction('(() => { const g = window.__severgrow; const s = g.state(); const k = g.pact(); return !!s && !g.busy() && (s.phase === "GAME_OVER" || !k || !k.moving); })()', undefined, { timeout });

/** My seat's move for a position. */
export const myMove = (s: State): Action => chooseLevelAction(viewFor(s, 0), MY_LEVEL, botSeed(s.seed, MY_LEVEL, s.turnNumber, s.history?.length ?? 0));

/** One move for my seat when it is mine to make (false: not my move yet, or the table is asking me). */
export const playMine = async (p: Page, st: State): Promise<boolean> => {
  if (st.phase === 'GAME_OVER' || st.actor !== 0 || (await snapshot(p))?.ask) return false;
  for (const a of [myMove(st), ...legalActions(viewFor(st, 0))]) if (await p.evaluate(`(() => window.__severgrow.playFor(${JSON.stringify(a)}, 0))()`)) return true;
  return false;
};
