/**
 * HAND ENDLESS LOOPS BACK TO THE GRAPHICS LAYER (performance pass, 2026-12-13).
 *
 * A browser can run a `scale`, `translate`, `rotate` or `transform` animation without the page only
 * when nothing else on that element gets in its way. Chromium counts two things as in the way of an
 * endless CSS loop (a card's pulse, the hand's breath):
 *  1. a script animation of one of those properties that is running on the same element (the hand's
 *     settle slides each card with `translate`), and
 *  2. a script animation that has FINISHED but still belongs to the element, which it does until
 *     the browser happens to clean it up, some unknown time later.
 * A loop that begins in either situation is drawn by the page, and stays there for its whole life.
 * One loop on the page is enough to make the page restyle EVERY animated element on every frame.
 * Measured 2026-12-13 (390x844, 4x CPU): for about four seconds after each deal, ~60 style passes
 * and 320-440 ms of style work a second, for seven cards gently pulsing.
 *
 * Two small cures, neither visible:
 *  - a finished one-shot that holds nothing lets go of its element at once (`letGoWhenDone`, used by
 *    every animation made with `anim()`), so a loop that begins afterwards starts where it should;
 *  - when a group of one-shots has ended, each endless loop under the same root is set to the time
 *    it already has (`handBackLoopsAfter`). The browser then starts it again where it is, and this
 *    time nothing stands in the way. A resting loop (idle sleep, a hidden page) is not running and
 *    is left as it is.
 *
 * A third (same day, found before Music went live): the hand-back after a slide runs ONCE, and on a
 * busy phone the cards' pulse often begins a moment after it. Recorded at 4x CPU: the slides ended,
 * the hand-back found no loop yet, the pulse began 60 to 125 ms later and was drawn by the page (37
 * to 92 style passes in 2 s, in 2 to 4 deals of 6, in the build that was live too). So:
 *  - a loop that BEGINS under a watched root is handed back in the frame after it begins
 *    (`handBackLoopsThatBegin`): one listener on the root, which the browser calls only when an
 *    animation begins there. No timer; nothing runs while the hand only waits.
 */

type Loop = {
  playState: string;
  pending?: boolean;
  currentTime: number | null | CSSNumberish;
  effect: { getTiming(): { iterations?: number } } | null;
  finished?: Promise<unknown>;
};
type Root = { getAnimations?: (options?: { subtree?: boolean }) => readonly unknown[] };
type Listening = Root & { addEventListener?: (type: string, run: () => void, options?: { passive: boolean }) => void };
type Frame = (run: () => void) => void;

/**
 * FINISHED ANIMATIONS ARE TAKEN OFF THE PAGE'S CLOCK (2026-12-29). Apple's engine keeps every script
 * animation the page has ever played for as long as it belongs to the page's timeline: about 1,300
 * a game were still there after a forced clean-up, some holding the picture they had moved. An
 * animation with no timeline is let go. It is not done at the moment it finishes, because taking
 * the timeline away also renews its `finished` promise and its state: the last few stay as they
 * are, for whoever is still reading them, and the older ones go as new ones finish. No timer.
 */
const KEPT_ON_THE_CLOCK = 32;
type Timed = { finished?: Promise<unknown>; effect?: unknown; timeline?: unknown; replaceState?: string };
const over: { animation: Timed; holds: boolean }[] = [];
/** Is nothing on the page still showing what this one holds? */
const unseen = ({ animation, holds }: { animation: Timed; holds: boolean }): boolean =>
  !holds || animation.replaceState === 'removed' || (animation.effect as { target?: Element | null } | null)?.target?.isConnected === false;
const offTheClock = (animation: Timed, holds: boolean): void => {
  over.push({ animation, holds });
  if (over.length < KEPT_ON_THE_CLOCK * 2) return;
  const older = over.splice(0, over.length - KEPT_ON_THE_CLOCK), still = older.filter((one) => !unseen(one));
  for (const one of older) if (!still.includes(one)) try { one.animation.effect = null; one.animation.timeline = null; } catch { /* a browser that will not: no harm */ }
  over.unshift(...still.slice(-KEPT_ON_THE_CLOCK));
};

/** A one-shot whose fill does not hold its last frame shows nothing once it has finished: it then
 *  gives up its element (its effect is removed; its state and its `finished` promise stay as they
 *  are). Every one-shot leaves the page's clock a little later (above). Returns the animation. */
export const letGoWhenDone = <A extends Timed | null>(animation: A, fill: string | undefined): A => {
  const finished = animation?.finished;
  if (!animation || !finished || typeof finished.then !== 'function') return animation;
  const holds = fill === 'forwards' || fill === 'both';
  finished.then(() => {
    if (!holds) try { animation.effect = null; } catch { /* a browser that will not: no harm */ }
    offTheClock(animation, holds);
  }, () => offTheClock(animation, false)); // cut short: it shows nothing
  return animation;
};

const loopsOf = (root: Root): Loop[] => (typeof root.getAnimations === 'function' ? (root.getAnimations({ subtree: true }) as Loop[]) : []);
const endless = (loop: Loop): boolean => loop.effect?.getTiming().iterations === Infinity;

/** What is under the root right now, read in one go: the endless loops that could be handed back
 *  (each with the time it has), and the one-shots still moving. READ ONLY: on a CSS animation a read
 *  makes the browser bring styles up to date first, so a write between two reads costs a whole
 *  restyle each time. Everything is read here, and written afterwards. */
const look = (root: Root): { loops: { loop: Loop; at: number }[]; moving: Promise<unknown>[] } => {
  const loops: { loop: Loop; at: number }[] = [];
  const moving: Promise<unknown>[] = [];
  for (const animation of loopsOf(root)) {
    if (animation.playState !== 'running' || animation.effect === null) continue;
    if (!endless(animation)) { if (animation.finished) moving.push(animation.finished); continue; }
    if (animation.pending) continue;
    const at = animation.currentTime;
    if (typeof at === 'number') loops.push({ loop: animation, at });
  }
  return { loops, moving };
};

const write = (loops: readonly { loop: Loop; at: number }[]): number => {
  for (const { loop, at } of loops) loop.currentTime = at;
  return loops.length;
};

/** Returns how many loops were handed back. */
export const handBackLoops = (root: Root): number => write(look(root).loops);

/** How many times a hand-back waits again for one-shots that began meanwhile. */
const MAX_WAITS = 4;

const waves = new WeakMap<object, number>();
const nextFrame = (run: () => void): void => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else setTimeout(run, 16);
};

/** A newer hand-back for the same root takes over from an older one that is still waiting: a hand
 *  that settles twice in a row, or whose pulse begins while it settles, is handed back once.
 *  `inFrame` looks in the next frame: if a one-shot is still moving under the root it waits for it
 *  (`after`) and looks again, otherwise it hands the loops back. */
const takeOver = (root: Root, frame: Frame) => {
  const wave = (waves.get(root) ?? 0) + 1;
  waves.set(root, wave);
  const current = () => waves.get(root) === wave;
  const inFrame = (waitsLeft: number, first?: () => void): void => frame(() => {
    first?.();
    if (!current()) return;
    const now = look(root);
    if (waitsLeft > 0 && now.moving.length) after(now.moving, waitsLeft - 1);
    else write(now.loops);
  });
  const after = (ended: readonly Promise<unknown>[], waitsLeft: number): void => {
    void Promise.allSettled(ended).then(() => { if (current()) inFrame(waitsLeft); });
  };
  return { inFrame, after };
};

/** Hand the loops under `root` back once these one-shots have ended (finished or cut short), in the
 *  frame AFTER the last one ends: in the frame it ends, the browser still counts it as moving and a
 *  hand-back is wasted. If another one-shot is still moving under the root by then, it waits for
 *  that one too. A newer call for the same root takes over, so a hand that settles twice in a row
 *  hands back once. */
export const handBackLoopsAfter = (oneShots: readonly (Pick<Animation, 'finished'> | null)[], root: Root, frame: Frame = nextFrame): void => {
  const running = oneShots.filter((a): a is Pick<Animation, 'finished'> => a !== null);
  if (!running.length) return;
  takeOver(root, frame).after(running.map((a) => a.finished), MAX_WAITS);
};

const watched = new WeakSet<object>();
const beginning = new WeakSet<object>();

/** From now on, hand back every loop that BEGINS under `root`, in the frame after it begins (and
 *  after any one-shot still moving there, as above). Loops that begin together share one frame and
 *  one look. Asking again for the same root does nothing, so a part that is drawn again and again
 *  may simply ask each time. */
export const handBackLoopsThatBegin = (root: Listening, frame: Frame = nextFrame): void => {
  if (typeof root.addEventListener !== 'function' || watched.has(root)) return;
  watched.add(root);
  root.addEventListener('animationstart', () => {
    if (beginning.has(root)) return;
    beginning.add(root);
    takeOver(root, frame).inFrame(MAX_WAITS, () => { beginning.delete(root); });
  }, { passive: true });
};
