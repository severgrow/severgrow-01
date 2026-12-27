/**
 * IDLE SLEEP (owner, 2026-12-05: "idle sleep — yeah"). A phone left on the table with the game open
 * kept its endless decoration going for ever: the hand's breathing wave, the draw pile's glow, the
 * board's glints and warm pass, the dust. Measured (2026-12-06, 390×844, board on my turn, 25 s with
 * no touch): 25 endless animations still running.
 *
 * After IDLE_SLEEP_MS with no touch, key, wheel or mouse move, every endless DECORATIVE loop that has
 * itself run that long (one that began later, say my turn came round untouched, waits for its own
 * IDLE_SLEEP_MS) finishes the beat it is on and rests in that beat's own pose (nothing jumps, nothing freezes half-lit). The
 * first touch brings each back at the moment its old rhythm would begin a beat, so a staggered wave
 * stays staggered. Loops that CARRY INFORMATION never rest (AWAKE_LOOPS): the LED's scrolling text,
 * waiting dots, a key that is working, the live clock's last seconds, a recording dot.
 *
 * The Planet keeps its own rest (45 s, world view), and the hidden-tab pause (hidden-pause.ts) keeps
 * owning hidden pages; this gate decides nothing while the page is hidden.
 *
 * Engine facts this relies on (measured in Chromium and WebKit, 2026-12-06): an endless CSS or script
 * animation given a finite `iterations` finishes and HOLDS its end with `fill: forwards`; given
 * `Infinity` back, it would jump to wherever its old start time says, so the wake puts its time
 * back to the held end itself. Chromium draws every frame for about 40 ms before a finite animation
 * ends and restyles every animated element on each one (measured 2026-12-06, board, 4x CPU: 4–6
 * frames for each loop finishing its beat), so each beat is ended in one step just before that
 * (FINISH_LEAD_MS): one frame per loop instead.
 */

export const IDLE_SLEEP_MS = 20_000;
/** A loop with more of its beat than this left holds still where it is instead (the background dust
 *  has 46–72 s beats; a slow drift held still does not read as a freeze, and finishing would keep the
 *  page painting for up to a minute). */
export const LONGEST_FINISH_MS = 6_000;
/** How early a beat is ended in one step: past Chromium's 40 ms of drawing before an animation ends,
 *  and under four frames of the beat's very end, where the loops ease to rest. */
export const FINISH_LEAD_MS = 60;

/** Endless loops that carry information: they never rest. */
export const AWAKE_LOOPS: ReadonlySet<string> = new Set([
  // The LED's scrolling text: the message itself.
  'smart-led-scroll', 'smart-led-hot-scroll', 'smart-led-bloom-scroll',
  // The Bloom key's recipe slides: which pictures make a Bloom.
  'futa04-recipe-projector',
  // A wait in progress: if these stopped, the game would look stuck.
  'futasaku-wait-dot', 'tp-dot', 'dot', 'live-bolt-wait', 'world-working',
  // The live clock's last five seconds.
  'live-vignette-breathe',
  // A recording in progress.
  'rp-rec',
  // The duel bar's scrolling lane (a script animation, by id).
  'duel-ticker',
]);

/** Endless decorative loops and nudges: they rest after IDLE_SLEEP_MS without a touch. Sorted on
 *  purpose (web/tests/idle-sleep.test.ts fails on a loop that is in neither list). */
export const RESTING_LOOPS: ReadonlySet<string> = new Set([
  // The hand, the piles and the step cues.
  'hand-breath-a4', 'hand-breath-a5', 'hand-breath-a6', 'hand-breath-a7', 'hand-breath-a8',
  'futa04-card-breathe', 'futa04-draw-pile-breathe', 'futa04-draw-pile-glow', 'futa04-bloom-corners',
  'futa04-bloom-ready', 'ready', 'cue-glow', 'cue-pip', 'gd-halo', 'gd-lift', 'gd-ring', 'guide-bob',
  'undo-nudge-pulse', 'free-play-bulb-blink',
  // The idle re-prompt (the LED rests lit on its word; a touch starts the blink again).
  'idle-urgency-draw', 'idle-urgency-grow', 'idle-urgency-grow-hand', 'idle-urgency-throw',
  // Lessons, coach and the first tips.
  'lesson-beat-breath', 'tutorial-next-blink', 'tutorial-glow-pulse', 'tutorial-pointer-tap',
  'tutorial-pointer-tap-hard', 'coach-breathe', 'coach-pool', 'demo-fill', 'demo-finger', 'demo-finger-bend',
  'ghost-breathe',
  // The board: light, glints, roots, veins, homes and ambience.
  'futasaku-warm-pass', 'glow-breathe', 'pulse', 'flicker', 'breathing', 'breathe', 'weak-pulse',
  'root-beat', 'joined-home-breathe', 'territory-heartbeat', 'territory-light', 'amb-pulse', 'amb-glint', 'amb-bubble',
  'amb-ember', 'amb-sway', 'tr-sway', 'tr-glow', 'tr-float', 'lm-constrict', 'lm-sway', 'lm-leaf',
  'lm-smoke', 'lm-breathe', 'lm-ember', 'lm-tremble', 'lm-rumble', 'lava-breathe', 'lava-heat',
  'lava-streaks', 'lava-rafts', 'smoke-rise', 'shimmer',
  // Skin effects.
  'skin-flow', 'skin-sway', 'skin-pulse', 'skin-drift', 'skin-rise', 'skin-fall', 'skin-glow',
  'skin-breathe', 'skin-firefly', 'skin-lava', 'skin-ember', 'skin-tile-smoke', 'skin-vine', 'skin-wander',
  'skin-bob', 'skin-wing', 'skin-spin', 'skin-flame', 'skin-lick', 'skin-soot', 'skin-spark',
  // Background dust and drifting light.
  'v075-dust', 'drift',
  // Menu and Planet lamps, rings and weather (the lamp or ring stays lit; only its breath rests).
  'menu-territory-waiting', 'world-lamp', 'world-ring-breath', 'world-collect-glow', 'world-mist',
  'world-mist-far', 'world-glint', 'world-halo', 'world-border', 'world-spore',
  // Experimental mode (/test only).
  'target-invite',
]);

/** The part of the Web Animations API this module touches. */
type Timing = { delay?: number; duration?: number | string; iterations?: number; iterationStart?: number; fill?: string; direction?: string };
export type SleepyAnimation = {
  playState: string;
  currentTime: number | null | CSSNumberish;
  /** Empty while paused or after the animation was removed. */
  startTime?: number | null | CSSNumberish;
  playbackRate?: number;
  id?: string;
  animationName?: string;
  effect: {
    getTiming(): Timing;
    getComputedTiming(): { currentIteration?: number | null; endTime?: number | CSSNumberish };
    updateTiming(timing: Partial<Timing>): void;
  } | null;
  pause(): void;
  play(): void;
  finish(): void;
};

export const loopName = (a: Animation | SleepyAnimation): string => {
  const css = (a as { animationName?: string }).animationName;
  return typeof css === 'string' && css ? css : (a as { id?: string }).id ?? '';
};

/** Endless, running now, at normal speed, and not one of the loops that carry information. */
export const restsWhenIdle = (animation: Animation | SleepyAnimation): boolean => {
  const a = animation as SleepyAnimation;
  if (a.playState !== 'running' || !a.effect) return false;
  if ((a.playbackRate ?? 1) !== 1) return false;
  return a.effect.getTiming().iterations === Infinity && !AWAKE_LOOPS.has(loopName(a));
};

type Rest =
  | { kind: 'paused' }
  | { kind: 'beat'; fill: string; delay: number; duration: number; beats: number; alternate: boolean; local: number; at: number };

const time = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** Let the loop finish the beat it is on, then hold that beat's end. A loop that has not begun its
 *  first beat (or an unusual one) is simply paused. */
const settle = (a: SleepyAnimation, now: number): Rest => {
  const effect = a.effect!;
  const timing = effect.getTiming();
  const local = time(a.currentTime);
  const duration = time(timing.duration);
  const iteration = effect.getComputedTiming().currentIteration;
  const left = local === null || duration === null || typeof iteration !== 'number'
    ? Infinity : (timing.delay ?? 0) + (iteration + 1) * duration - local;
  if (duration === null || duration <= 0 || left > LONGEST_FINISH_MS || (timing.iterationStart ?? 0) !== 0) {
    a.pause();
    return { kind: 'paused' };
  }
  effect.updateTiming({ iterations: (iteration as number) + 1, fill: 'forwards' });
  return {
    kind: 'beat', fill: timing.fill ?? 'auto', delay: timing.delay ?? 0, duration, beats: (iteration as number) + 1,
    alternate: (timing.direction ?? 'normal').startsWith('alternate'), local: local as number, at: now,
  };
};

/** The page time at which a settled beat ends. */
const beatEnd = (rest: Extract<Rest, { kind: 'beat' }>): number => rest.at + rest.delay + rest.beats * rest.duration - rest.local;

/** How long a rested loop waits for its old rhythm to begin a beat (an alternating loop waits for a
 *  beat that goes the same way as the one it will play). */
const msToNextBeat = (rest: Extract<Rest, { kind: 'beat' }>, now: number): number => {
  const local = rest.local + (now - rest.at);
  let beat = Math.ceil((local - rest.delay) / rest.duration - 1e-9);
  if (rest.alternate && (beat - rest.beats) % 2 !== 0) beat++;
  return Math.max(0, rest.delay + beat * rest.duration - local);
};

let resumed: (() => void) | null = null;
/** Told whenever a rested loop goes on: the shared beat (decor-beat.ts) puts it back on its grid. */
export const onLoopResumed = (fn: (() => void) | null): void => { resumed = fn; };

/** Give the loop its endless timing back, from the exact time it holds (no jump). */
const resume = (a: SleepyAnimation, rest: Rest): void => {
  if (a.playState === 'idle' || !a.effect) return;
  resumed?.();
  if (rest.kind === 'paused') { if (a.playState === 'paused') a.play(); return; }
  const held = time(a.currentTime);
  a.effect.updateTiming({ iterations: Infinity, fill: rest.fill });
  if (held !== null) a.currentTime = held;
};

type Options = {
  doc?: Document; win?: Window; now?: () => number; idleMs?: number;
  /** Told once when the page starts resting and once when it wakes: motion that is not a looping
   *  animation (the star background's chain of slides) stops and goes on with it. */
  onRest?: ((resting: boolean) => void) | undefined;
};

/** Mount the gate on the real page. Returns the unmount function (tests and remounts). */
export const mountIdleSleep = (options: Options = {}): (() => void) => {
  const doc = options.doc ?? document;
  const win = options.win ?? doc.defaultView ?? window;
  if (typeof doc.getAnimations !== 'function') return () => undefined;
  const now = options.now ?? (() => performance.now());
  const idleMs = options.idleMs ?? IDLE_SLEEP_MS;
  const resting = new Map<SleepyAnimation, Rest>();
  const returning = new Map<SleepyAnimation, number>();
  const finishing = new Map<SleepyAnimation, number>();
  let asleep = false;
  let lastInput = now();
  let timer: number | null = null;

  const arm = (ms: number) => {
    if (timer !== null || doc.hidden) return;
    timer = win.setTimeout(tick, ms);
  };
  const disarm = () => {
    if (timer !== null) win.clearTimeout(timer);
    timer = null;
  };
  const tick = () => {
    timer = null;
    if (doc.hidden) return;
    const quiet = now() - lastInput;
    if (!asleep && quiet < idleMs) { arm(idleMs - quiet); return; }
    sleep();
  };
  const sleep = () => {
    if (!asleep) { asleep = true; options.onRest?.(true); }
    // A loop still waiting for its beat stays resting.
    for (const pending of returning.values()) win.clearTimeout(pending);
    returning.clear();
    const at = now();
    const clock = time(doc.timeline?.currentTime);
    let wait = Infinity;
    for (const animation of doc.getAnimations() as unknown as SleepyAnimation[]) {
      if (resting.has(animation) || !restsWhenIdle(animation)) continue;
      // Every loop gets IDLE_SLEEP_MS of its own: one that began after the last touch waits until it
      // has had them (one that has not started yet counts as just begun).
      const began = time(animation.startTime);
      const age = clock === null ? Infinity : began === null ? 0 : clock - began;
      if (age < idleMs) { wait = Math.min(wait, idleMs - age); continue; }
      const rest = settle(animation, at);
      resting.set(animation, rest);
      if (rest.kind === 'beat') finishing.set(animation, win.setTimeout(() => finishEarly(animation, rest), Math.max(0, beatEnd(rest) - FINISH_LEAD_MS - at)));
    }
    if (wait < Infinity) arm(wait);
  };
  /** End the beat in one step. A hidden page (the hidden-tab pause holds it), a loop someone else
   *  paused or removed, or one given other timing is left alone. Reads only what does not make the
   *  browser restyle the page first: on a CSS animation `playState` and `getTiming()` both do
   *  (measured in Chromium, 2026-12-06), which would cost a restyle of every animated element. */
  const finishEarly = (animation: SleepyAnimation, rest: Rest) => {
    finishing.delete(animation);
    if (doc.hidden || !asleep || resting.get(animation) !== rest || rest.kind !== 'beat') return;
    if (time(animation.startTime) === null || !animation.effect) return;
    const endTime = time(animation.effect.getComputedTiming().endTime);
    const local = time(animation.currentTime);
    if (endTime === null || local === null || local >= endTime) return;
    try { animation.finish(); } catch { /* it cannot end early: it ends by itself */ }
  };
  const stopFinishing = () => {
    for (const pending of finishing.values()) win.clearTimeout(pending);
    finishing.clear();
  };
  const wake = () => {
    asleep = false;
    stopFinishing();
    options.onRest?.(false);
    const at = now();
    for (const [animation, rest] of resting) {
      if (returning.has(animation)) continue;
      if (rest.kind === 'beat' && animation.playState === 'finished') {
        returning.set(animation, win.setTimeout(() => {
          returning.delete(animation);
          resting.delete(animation);
          resume(animation, rest);
        }, msToNextBeat(rest, at)));
        continue;
      }
      resting.delete(animation);
      resume(animation, rest);
    }
  };
  const onInput = () => {
    lastInput = now();
    if (asleep) { disarm(); wake(); }
    arm(idleMs);
  };
  // Something new began while the page rests (my turn came round, a lamp lit): it gets its own
  // IDLE_SLEEP_MS before it rests too (sleep() checks each loop's age and comes back when the next
  // one comes of age). CSS loops announce themselves; nothing ticks meanwhile.
  const onStart = () => { if (asleep) arm(idleMs); };
  const onVisibility = () => {
    if (doc.hidden) { disarm(); return; }
    lastInput = now();
    arm(idleMs);
  };
  const inputs = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const;
  const listen = { capture: true, passive: true } as const;
  for (const type of inputs) win.addEventListener(type, onInput, listen);
  doc.addEventListener('animationstart', onStart, listen);
  doc.addEventListener('visibilitychange', onVisibility, { passive: true });
  win.addEventListener('pageshow', onVisibility, { passive: true });
  arm(idleMs);
  return () => {
    for (const type of inputs) win.removeEventListener(type, onInput, listen);
    doc.removeEventListener('animationstart', onStart, listen);
    doc.removeEventListener('visibilitychange', onVisibility);
    win.removeEventListener('pageshow', onVisibility);
    disarm();
    stopFinishing();
    for (const pending of returning.values()) win.clearTimeout(pending);
    returning.clear();
    for (const [animation, rest] of resting) resume(animation, rest);
    resting.clear();
    if (asleep) { asleep = false; options.onRest?.(false); }
  };
};
