// Asks the bot for a move in a Web Worker, so the page stays responsive while it
// thinks. Falls back to the main thread if workers are not available or fail.
import type { Action, View } from '../../../src/engine/index.js';
import { chooseBotAction } from '../../../src/bots/versions.js';
import type { BotLevel as Level } from '../../../src/bots/levels.js';
import { isFaceDown } from '../../../src/facedown/index.js';
import type { Advice, CoachInput } from '../../../src/playtest/coach.js';
import { bulbMoves } from '../logic/bulb-moves.js';
import type { BulbMoves } from '../logic/bulb-moves.js';

/** The bot on this thread, where a worker is missing. Face Down's own opponent is fetched only then. */
const here = (view: View, level: Level, seed: number, done: (a: Action) => void): void => {
  if (!isFaceDown(view)) return void setTimeout(() => done(chooseBotAction(view, level, seed)), 0);
  void import('../../../src/bots/facedown.js').then((m) => done(m.chooseFace(view, seed)));
};

type Job = { view: View; level: Level; seed: number; resolve: (a: Action) => void };
let worker: Worker | null = null;
let failed = false;
let nextId = 1;
const jobs = new Map<number, Job>();
/** Coach advice asked ahead of time (logic/advice-memo.ts). Without a worker: undefined, the page works it out. */
const advices = new Map<number, (a: Advice | null | undefined) => void>();
/** The moves the bulb talks about (bulb/mount.ts). */
const bulbs = new Map<number, { work: () => BulbMoves; resolve: (m: BulbMoves) => void }>();

const fallBack = () => {
  failed = true;
  worker?.terminate();
  worker = null;
  for (const [id, job] of jobs) {
    jobs.delete(id);
    here(job.view, job.level, job.seed, job.resolve);
  }
  for (const [id, resolve] of advices) {
    advices.delete(id);
    resolve(undefined);
  }
  for (const [id, b] of bulbs) {
    bulbs.delete(id);
    b.resolve(b.work());
  }
};

const getWorker = (): Worker | null => {
  if (failed) return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('../bot.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; action: Action } | { id: number; advice: Advice | null } | { id: number; bulb: BulbMoves }>) => {
      if ('advice' in e.data) {
        advices.get(e.data.id)?.(e.data.advice);
        advices.delete(e.data.id);
        return;
      }
      if ('bulb' in e.data) {
        bulbs.get(e.data.id)?.resolve(e.data.bulb);
        bulbs.delete(e.data.id);
        return;
      }
      jobs.get(e.data.id)?.resolve(e.data.action);
      jobs.delete(e.data.id);
    };
    worker.onerror = fallBack;
    return worker;
  } catch {
    failed = true;
    return null;
  }
};

/**
 * Make the worker now, so the bot's first move does not also pay for downloading and starting it
 * (performance pass, 2026-12-05). Called when an offline match begins, while its opening plays.
 * Asks nothing; harmless where workers are missing.
 */
export const warmBot = (): void => {
  if (typeof Worker === 'undefined') return;
  getWorker();
};

/** The bot's move at `level`, with the game's seeded randomness (see botSeed). */
export const askBot = (view: View, level: Level, seed: number): Promise<Action> =>
  new Promise((resolve) => {
    const w = getWorker();
    if (!w) {
      here(view, level, seed, resolve);
      return;
    }
    const id = nextId++;
    jobs.set(id, { view, level, seed, resolve });
    w.postMessage({ id, view, level, seed });
  });

/**
 * The coach's advice worked out in the worker (the same pure function the page runs: see
 * logic/advice-memo.ts). Undefined where there is no worker: the page then works it out itself.
 */
export const askAdvice = (input: CoachInput, choice: number): Promise<Advice | null | undefined> =>
  new Promise((resolve) => {
    const w = getWorker();
    if (!w) return resolve(undefined);
    const id = nextId++;
    advices.set(id, resolve);
    w.postMessage({ id, advice: { input, choice } });
  });

/** The moves the bulb talks about, worked out in the same worker; on this thread where there is none. */
export const askBulb = (view: View, seed: number, card: number | null): Promise<BulbMoves> =>
  new Promise((resolve) => {
    const work = () => bulbMoves(view, seed, card);
    const w = getWorker();
    if (!w) return void setTimeout(() => resolve(work()), 0);
    const id = nextId++;
    bulbs.set(id, { work, resolve });
    w.postMessage({ id, bulb: { view, seed, card } });
  });
