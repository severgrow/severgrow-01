// THE STARTER'S HALF of the planet's early ground (sphere-warm.ts tells the whole story).
//
// This file and warm-entry.ts are all the page's starter is made of, and it imports nothing at run
// time: a starter that waited for a shared file ran 2.5 s later, with the game's own code, and
// handed its answer over in the busiest moment of start-up (measured 2026-12-14). The build writes
// the two into the document itself. So the answer is left in one named place on the page, and the
// game picks it up when the globe mounts.
/** The one place the answer is left. sphere-warm.ts reads the same name (pinned by a test). */
export const GROUND_SLOT = '__futasakuGround';
/**
 * `answer`: the worker's message, once it has arrived and until the game takes it. It is kept
 * UNREAD: reading `data` is what unpacks the ground (14 ms, and several megabytes of memory), and
 * that belongs to the moment the globe mounts, not to the game's start-up.
 * `unwanted`: the game has its ground (taken from here, or built by itself): a message that
 * arrives after that is let go at once.
 */
export type GroundSlot = { answer: { readonly data: unknown } | null; unwanted: boolean };
/** The three things asked of a worker here (a real `Worker` has them). */
export type WarmWorker = Pick<Worker, 'onmessage' | 'onerror' | 'terminate'>;

/**
 * How long an answer nobody has taken is kept. The globe takes it within a second of the game being
 * ready; where no globe ever mounts, 1.6 MB of packed ground would otherwise stay for the life of
 * the page. Long enough for the slowest connection the game is played on.
 */
export const UNTAKEN_ANSWER_KEPT_MS = 300_000;
type Later = (run: () => void, ms: number) => void;

/**
 * Start the worker and leave its answer in the slot. Once per page; false when it was already
 * asked or the worker could not start (then there is no slot, and the globe builds its own ground).
 * The worker is ended as soon as it has answered or failed: nothing is left running, and one timer,
 * set when the answer arrives, lets an untaken answer go.
 */
export const startGround = (scope: object, start: () => WarmWorker, later: Later = (run, ms) => { setTimeout(run, ms); }): boolean => {
  const page = scope as Record<string, unknown>;
  if (page[GROUND_SLOT]) return false;
  let worker: WarmWorker;
  try { worker = start(); } catch { return false; }
  const slot: GroundSlot = { answer: null, unwanted: false };
  page[GROUND_SLOT] = slot;
  const end = () => { worker.onmessage = null; worker.onerror = null; worker.terminate(); };
  worker.onmessage = (event) => {
    try {
      if (slot.unwanted) return;
      slot.answer = event;
      later(() => { if (slot.answer === event) { slot.answer = null; slot.unwanted = true; } }, UNTAKEN_ANSWER_KEPT_MS);
    } finally { end(); }
  };
  worker.onerror = end;
  return true;
};

/**
 * ONLY WHILE THE PAGE IS WAITING FOR ITS FILES. On a slow connection the processor has seconds
 * with nothing to do, and the worker's sums are free. On a fast one (or a return visit, with the
 * files saved) the game starts at once, a worker would run beside it and compete with it, and
 * the game was ready 0.05 s LATER for it (measured 2026-12-14). So the starter looks once, this
 * long after it ran (it runs when the document and its stylesheets are in): has the game's main
 * script arrived? If it has, nothing is started and the
 * globe builds its ground exactly as it always did.
 */
export const STILL_WAITING_AFTER_MS = 400;
export type WaitingHooks = {
  /** Has the game's main script arrived (or can that not be told)? */
  readonly gameArrived: () => boolean;
  readonly later: Later;
};
export const startGroundWhileWaiting = (scope: object, start: () => WarmWorker, hooks: WaitingHooks): void => {
  hooks.later(() => { if (!hooks.gameArrived()) startGround(scope, start, hooks.later); }, STILL_WAITING_AFTER_MS);
};
