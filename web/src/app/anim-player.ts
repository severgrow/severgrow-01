// The animation player: the epoch-aware waits, the pause gate, fast-forward and settling a skipped step,
// auto-advance, the juice budget (moments), the frame watch and the smoother mode, and `pump()`, which
// plays the queued steps one by one. Moved out of main.ts unchanged and mounted where it used to run.
// `app` carries main.ts's functions and getters (setters where the player writes) for its live state;
// nothing here keeps a copy.
import type { Action, Card, Player, State, Tile } from '../../../src/engine/index.js';
import { IS_FUTA04 } from '../channel.js';
import type { Beat, Lesson } from '../lessons/lessons.js';
import { captionFor } from '../logic/anim.js';
import type { AnimQueue, Step } from '../logic/anim.js';
import { NOTHING_TO_PLAY, skipPlan } from '../logic/emptyturn.js';
import { effectBudget, moveTier, tierBanner } from '../logic/juice.js';
import type { Budget, Tier } from '../logic/juice.js';
import { PINNED } from '../logic/motion.js';
import { REPLAY_BEAT_MS } from '../logic/opponent.js';
import { perfStart, perfStep } from '../logic/perf.js';
import type { NoteEvent } from '../logic/playnotes.js';
import { scheduler } from '../logic/scheduler.js';
import type { Session } from '../logic/session.js';
import { speedFactor } from '../logic/settings.js';
import type { Settings } from '../logic/settings.js';
import { mark as markTiming } from '../logic/timing.js';
import { getOnlineSession } from '../online/duel-runtime.js';
import type { OutcomeLight } from '../player/atmosphere.js';
import type { DisplayEvent } from '../player/display-readout.js';
import { extrasOn, guardFrame } from '../player/frame-guard.js';
import { LESSON_BREATH_ID } from '../player/lesson-breath.js';
import { holdStars } from '../player/space-backdrop.js';
import type { BoardView } from '../ui/board.js';
import { discardArrival } from '../ui/discard-arrival.js';
import { anim, shakeFrames } from '../ui/effects.js';
import { vibrate } from '../ui/sound.js';
import type { Sound } from '../ui/sound.js';
import { $, BOT, HUMAN, store } from './shared.js';
import type { CoachProgress } from './shared.js';

/** `cut`: which cut of the move this is (0 = the first); only cuts count (juice pass 2, item 5). */
export type Moment = { tier: Tier; budget: Budget; banner: string | null; chain: number; first: boolean; cut: number };

/**
 * The shortest the gate stays shut for a LIVE enemy turn. A turn that grew nothing (a hidden draw
 * and a discard) has almost no steps; without this it would swap the board in one frame.
 */
const MIN_LIVE_REVEAL_MS = PINNED.liveReveal;

export type AnimPlayerHooks = {
  readonly animLog: (ev: string, data?: Record<string, number | string | boolean>) => void;
  readonly banner: (text: string, tone?: "you" | "bot" | "big" | "calm") => void;
  readonly blocking: () => boolean;
  readonly board: BoardView;
  botBusy: boolean;
  readonly busy: () => boolean;
  readonly caption: (text: string, key: string | null, tone: string) => void;
  readonly coach: CoachProgress;
  readonly countScores: (to: [number, number]) => void;
  currentStep: Step | null;
  readonly disarmRevealWatchdog: () => void;
  readonly displaySteps: WeakMap<Step, DisplayEvent>;
  dragThrowFrom: DOMRect | null;
  epoch: number;
  gameOverDismissed: boolean;
  readonly grewThisTurn: () => null | "sprout" | "fruit";
  readonly hiddenCards: Set<number>;
  readonly humanPlay: (a: Action, opts?: { auto?: boolean; flightFrom?: DOMRect; }) => void;
  readonly lessonActive: () => Lesson | null;
  readonly lessonBeatNow: Beat | null;
  readonly lessonOpponentCueOwnsDisplay: () => boolean;
  liveReveal: boolean;
  readonly motion: () => number;
  readonly motionOn: () => boolean;
  readonly myTurn: () => boolean;
  readonly note: (e: NoteEvent) => void;
  readonly outcomeLight: OutcomeLight | null;
  readonly outcomeSteps: WeakMap<Step, { tone: "good" | "bad"; strength: number; }>;
  readonly paintOnlineHudFromSession: () => void;
  paused: boolean;
  perfUnsub: (() => void) | null;
  readonly playStep: (step: Step, my: number) => Promise<void>;
  pumping: boolean;
  pumpRun: number;
  pumpWanted: boolean;
  readonly queue: AnimQueue;
  readonly quietAmbient: (on: boolean) => void;
  readonly removedTiles: WeakMap<Step, Map<string, Tile>>;
  readonly render: () => void;
  reopenGameOver: boolean;
  replayBeats: boolean;
  replaying: boolean;
  replaySignHeld: boolean;
  revealProgress: number;
  readonly revealStartedAt: number;
  readonly saveSettings: () => boolean;
  scars: { key: string; owner: Player; age: number; tile?: Tile }[];
  readonly scheduleBot: () => undefined;
  readonly session: Session | null;
  settings: Settings;
  shownDiscard: Card[];
  shownScores: [number, number];
  skippedFrom: State | null;
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly SMOOTH_KEY: "severgrow.smoother";
  readonly sound: Sound;
  readonly syncBreathHold: () => void;
  readonly theirsDim: { begin(): void; clear(): void; readonly active: boolean; };
  readonly thinking: boolean;
  throwHeld: Card | null;
  throwSwellHeld: boolean;
  readonly timeScale: () => number;
  readonly tutorialFreePlayActive: () => boolean;
  readonly waiters: Set<() => void>;
};

export function mountAnimPlayer(app: AnimPlayerHooks) {
  const {
    animLog, banner, blocking, board, busy, caption, countScores, disarmRevealWatchdog, displaySteps,
    grewThisTurn, hiddenCards, humanPlay, lessonActive, lessonOpponentCueOwnsDisplay,
    motion, motionOn, myTurn, note, outcomeSteps, paintOnlineHudFromSession,
    playStep, quietAmbient, removedTiles, render, saveSettings, scheduleBot, SMOOTH_KEY, sound,
    syncBreathHold, theirsDim, timeScale, tutorialFreePlayActive, waiters,
  } = app;

  /** Waits ms, but returns at once if the animations are skipped (epoch changes). */
  const wait = (ms: number, my = app.epoch) =>
    new Promise<void>((resolve) => {
      if (ms <= 0 || my !== app.epoch) return resolve();
      const done = () => {
        clearTimeout(t);
        waiters.delete(done);
        resolve();
      };
      const t = setTimeout(done, ms);
      waiters.add(done);
    });
  let unpauseWaiters: (() => void)[] = [];
  const whilePaused = () => new Promise<void>((resolve) => (app.paused ? unpauseWaiters.push(resolve) : resolve()));
  function setPaused(on: boolean) {
    if (app.paused === on) return;
    app.paused = on;
    document.body.classList.toggle('paused', on);
    syncBreathHold();
    if (!on) {
      const w = unpauseWaiters;
      unpauseWaiters = [];
      for (const r of w) r();
    }
  }
  let idleWaiters: (() => void)[] = [];
  const idle = () => new Promise<void>((resolve) => (app.queue.pending === 0 && !app.pumping ? resolve() : idleWaiters.push(resolve)));
  const flushIdle = () => {
    const w = idleWaiters;
    idleWaiters = [];
    for (const r of w) r();
  };

  /** Hold the swollen Throw pile for the flight its selection started. */
  function holdThrowSwell(): void {
    if (!IS_FUTA04) return;
    app.throwSwellHeld = true;
    document.getElementById('discard')?.classList.add('futa04-throw-target');
  }

  /** Let the Throw pile settle again. Safe to call anywhere, any number of times. */
  function releaseThrowSwell(): void {
    app.throwSwellHeld = false;
    document.getElementById('discard')?.classList.remove('futa04-throw-target');
  }

  /** Shows everything still queued at once and stops running effects. */
  function fastForward() {
    if (app.queue.pending === 0 && !app.pumping) return;
    animLog('fast-forward', { pending: app.queue.pending, pumping: app.pumping, epoch: app.epoch });
    disarmRevealWatchdog();
    app.epoch++;
    // A skipped flight never plays the boomerang; forget its take-off with the animations it belonged to.
    app.dragThrowFrom = null;
    app.throwHeld = null;
    releaseThrowSwell();
    app.replaying = false;
    app.liveReveal = false;
    quietAmbient(false);
    board.focus(null);
    for (const w of [...waiters]) w();
    // Finish our own one-off effects (never the endless CSS decorations like the root pulse, and
    // never the lesson's lit breath, which must outlive the move it sits on).
    for (const a of document.getAnimations()) {
      if (typeof CSSAnimation !== 'undefined' && a instanceof CSSAnimation) continue;
      if (a.id === LESSON_BREATH_ID) continue;
      const t = a.effect instanceof KeyframeEffect ? a.effect.target : null;
      if (!(t instanceof Element) || !t.closest('.l-fx, .l-tiles, .l-veins, .flyer, #board-wrap, #hand, .hud')) continue;
      try {
        a.finish();
      } catch {
        a.cancel();
      }
    }
    board.fx.replaceChildren();
    document.querySelectorAll('.flyer').forEach((f) => f.remove());
    for (const s of app.queue.skipAll()) settleStep(s, false);
    app.pumping = false;
    if (getOnlineSession()) {
      getOnlineSession()!.endReveal();
      theirsDim.clear();
      paintOnlineHudFromSession();
    }
    render();
    flushIdle();
    // A bot turn that was waiting on the animations carries on.
    if (app.botBusy && !app.thinking) {
      app.botBusy = false;
      scheduleBot();
    }
  }

  /** Book-keeping for a step that is shown (with or without animation). */
  function settleStep(s: Step, animated: boolean) {
    app.revealProgress++; // one step really landed: the reveal watchdog must not treat this as a stall
    markTiming('tile', { k: s.k, animated });
    const displayEvent = displaySteps.get(s);
    // A bot move's play fact must not replace a lesson's steady WAIT cue (see the helper).
    if (displayEvent && animated && !lessonOpponentCueOwnsDisplay()) app.smartCockpit?.event(displayEvent);
    displaySteps.delete(s);
    const cue = outcomeSteps.get(s);
    if (cue && animated) app.outcomeLight?.pulse(cue.tone, cue.strength);
    outcomeSteps.delete(s);
    if (s.k === 'draw' && s.card) hiddenCards.delete(s.card.id);
    // The Throw pile advances on the discard's arrival (and the closing sync catches up a skipped
    // flight to the true pile), never on the render that starts the throw.
    if (s.k === 'discard' || (s.k === 'fight' && !s.won)) app.shownDiscard = discardArrival(app.shownDiscard, s.card);
    if (s.k === 'draw' && s.from === 'discard') app.shownDiscard = app.shownDiscard.slice(0, -1);
    if (s.k === 'sync' && app.session) app.shownDiscard = [...app.session.view.discard];
    if (s.k === 'sever' || s.k === 'remove' || s.k === 'megaBomb') {
      // Futa04: cut-off tiles leave no scar / remnant art — board shows live tiles only.
      if (!IS_FUTA04) {
        const former = removedTiles.get(s);
        const keys = s.k === 'megaBomb' ? s.destroyed : s.keys;
        for (const key of keys) {
          const tile = former?.get(key);
          if (!tile && s.k !== 'sever') continue;
          app.scars = app.scars.filter(x => x.key !== key);
          app.scars.push({ key, owner: tile?.owner ?? (s.k === 'remove' ? HUMAN : s.player), age: 0, ...(tile ? { tile } : {}) });
        }
      } else {
        app.scars = [];
      }
      removedTiles.delete(s);
    }
    if (s.k === 'turn' && !IS_FUTA04) app.scars = app.scars.map((x) => ({ ...x, age: x.age + 1 })).filter((x) => x.age <= 1);
    if (s.k === 'sync') {
      if (animated) countScores(s.scores);
      else app.shownScores = [s.scores[HUMAN], s.scores[BOT]];
      app.smartCockpit?.score(s.scores[HUMAN],s.scores[BOT]);
    }
    if (!animated && s.k === 'sever') caption(captionFor(s, HUMAN)!, s.origin, s.player === HUMAN ? 'bad' : 'good');
  }
  /**
   * Step 2: nothing can grow this turn. With "Auto-skip when nothing to play" on, skip the Grow
   * step and go straight to throwing (an empty turn is two taps: draw, throw). Off, the moves row
   * shows why and a Continue button (renderControls).
   */
  function autoAdvance() {
    // The tutorial's free turn plays like a real game: once only "end" is left it goes on to Throw.
    if (!app.session || (app.coach.tutorial && !tutorialFreePlayActive()) || !myTurn() || blocking() || app.session.view.phase !== 'ACT') return;
    if (app.session.state === app.skippedFrom) return;
    // Levels 1-10: an explanation on screen is read first; dismissing it redraws and comes back here.
    if (lessonActive() && app.lessonBeatNow?.explain) return;
    if (skipPlan(app.session.legal, app.session.view.hand.length, app.settings.autoSkip).kind !== 'auto') return;
    const end = app.session.legal.find((a) => a.t === 'EndAct');
    if (!end) return;
    app.skippedFrom = app.session.state;
    // v0.8: after a sprout or a Fruit card the turn was not empty: go on to the throw quietly
    if (!grewThisTurn()) {
      note({ t: 'empty', at: Date.now() });
      caption(NOTHING_TO_PLAY, null, 'info');
    }
    // `auto`: like the board tap that skips an optional Bloom, this EndAct is the APP's own move to
    // Throw, not one the player made. Without the flag it became its own undo stop, so the first
    // Undo after a Grow returned to the position AFTER that Grow (and the `skippedFrom` guard then
    // stopped the auto-skip re-firing), which is exactly the owner's "Undo did nothing" report —
    // still present on any turn where nothing but EndAct is left.
    humanPlay(end, { auto: true });
  }

  // ---------- the juice budget ----------

  const moments = new WeakMap<Step, Moment>();

  /** Tags one action's steps with how big the moment is, and which effect in a chain each is. */
  function markMoment(steps: readonly Step[], before: State) {
    const tier = moveTier(steps, (k) => before.terrain[k] === 'rich');
    const budget = effectBudget(tier, app.settings.effects, app.settings.reduceMotion);
    // Part 2: a cut has its own banner in its payoff (logic/cut.ts), so the move's banner stays quiet
    // (a Fruit card shows its own "Fruited!" in its burst, mine only: the opponent's is calmer)
    const banner = budget.banner && !steps.some((s) => s.k === 'sever' || s.k === 'fruit' || s.k === 'megaBomb') ? tierBanner(steps) : null;
    let chain = 0;
    let first = true;
    let cut = 0;
    for (const st of steps) {
      if (st.k !== 'grow' && st.k !== 'sever' && st.k !== 'strangle' && st.k !== 'fruit' && st.k !== 'megaBomb' && st.k !== 'strengthen') continue;
      moments.set(st, { tier, budget, banner, chain, first, cut });
      if (st.k === 'sever') cut++;
      chain++;
      first = false;
    }
  }
  const momentOf = (st: Step): Moment => moments.get(st) ?? { tier: 'none', budget: effectBudget('none', 'normal', false), banner: null, chain: 0, first: false, cut: 0 };

  /** The big-moment build-up: a short beat (the board draws in), then the impact. */
  async function anticipate(m: Moment, f: number, my: number) {
    if (m.budget.anticipationMs <= 0 || !m.first) return;
    anim($('board-wrap'), [{ transform: 'scale(1)' }, { transform: 'scale(0.985)' }, { transform: 'scale(1)' }], { duration: (m.budget.anticipationMs + 120) * f, easing: 'ease-in-out' });
    await wait(m.budget.anticipationMs * f, my);
  }

  /** The impact of a big moment: shake, thud, banner, vibration, then a brief freeze (hit-stop). */
  async function impact(m: Moment, f: number, my: number) {
    const b = m.budget;
    if (b.shake > 0 && !IS_FUTA04) anim($('board-wrap'), shakeFrames(b.shake * motion()), { duration: 320 * Math.max(f, 0.5) });
    if (b.thud) sound.thud(m.tier === 'severe' ? 0.72 : 1);
    if (b.vibrate) vibrate(app.settings.vibration, b.vibrate);
    if (m.banner && m.first) banner(m.banner, 'big');
    if (b.hitStopMs > 0) await wait(b.hitStopMs * Math.max(f, 0.5), my);
  }

  /**
   * Part 4: Smoother mode. While moves animate, frame times are watched; under 50 fps for 3
   * seconds in a row, effects drop to Low (once per device) and a one-time note offers to undo it.
   */
  let perf = perfStart();
  let quietPerf = perfStart();
  let quietUnsub: (() => void) | null = null;
  function watchFrames() {
    // Futasaku: no note and no saved downgrade. Only a phone that REALLY struggles quietly loses the
    // decorative extras for this visit (player/frame-guard.ts, owner 2026-11-06).
    if (IS_FUTA04) {
      if (quietUnsub || !extrasOn() || app.settings.effects === 'low') return;
      let last = performance.now();
      quietUnsub = scheduler.subscribe(({ now }) => {
        quietPerf = guardFrame(quietPerf, now - last);
        last = now;
        // (the slow time carries over to the next animation: only frames that play moves are judged)
        if (!extrasOn() || !busy()) {
          quietUnsub?.();
          quietUnsub = null;
        }
      });
      return;
    }
    if (app.perfUnsub || perf.done || app.settings.effects === 'low' || store.get(SMOOTH_KEY)) return;
    let last = performance.now();
    app.perfUnsub = scheduler.subscribe(({ now }) => {
      const r = perfStep(perf, now - last);
      perf = r.state;
      last = now;
      if (r.drop || !busy()) {
        app.perfUnsub?.();
        app.perfUnsub = null;
        if (r.drop) smootherMode();
      }
    });
  }
  function smootherMode() {
    const before = app.settings.effects;
    app.settings = { ...app.settings, effects: 'low' };
    sound.setEffects('low');
    saveSettings();
    store.set(SMOOTH_KEY, '1');
    const note = $('smoother');
    note.hidden = false;
    $('smoother-undo').onclick = () => {
      app.settings = { ...app.settings, effects: before };
      sound.setEffects(before);
      saveSettings();
      note.hidden = true;
      render();
    };
    $('smoother-keep').onclick = () => (note.hidden = true);
  }
  /**
   * Steps that are an enemy ACTION: the in-game replay separates these with a quiet beat.
   *
   * A DRAW is deliberately NOT one (owner, 2026-11-12: the card dealt to the opponent at the end of a
   * replayed turn took too long and held up the hand-over). A draw is housekeeping, not something to
   * read: the quiet beat before it bought nothing and cost 160 ms at the very moment input reopens.
   * The deal keeps its own short beat (PINNED.oppDeal).
   */
  const replayActionStep = (s: Step): boolean =>
    s.k === 'grow' || s.k === 'sever' || s.k === 'remove' || s.k === 'strengthen'
    || s.k === 'fruit' || s.k === 'megaBomb' || s.k === 'discard';
  async function pump() {
    if (app.pumping) {
      app.pumpWanted = true;
      animLog('pump:wake', { pending: app.queue.pending, epoch: app.epoch });
      return;
    }
    app.pumping = true;
    const run = ++app.pumpRun;
    const my = app.epoch;
    /** Actions already played in THIS pump: the first needs no leading beat. */
    let actionsPlayed = 0;
    animLog('pump:enter', { pending: app.queue.pending, epoch: my });
    holdStars(true);
    watchFrames();
    try {
      for (;;) {
        app.pumpWanted = false;
        while (app.queue.pending > 0) {
          if (my !== app.epoch) return;
          await whilePaused();
          if (my !== app.epoch) return;
          if (timeScale() === 0) {
            animLog('pump:fast-forward', { epoch: my });
            fastForward();
            return;
          }
          const step = app.queue.peek()!;
          // A readable beat BETWEEN the enemy's actions (in-game replay only): a Bloom or a Blast
          // is one thing, then the next. Reduce motion and Speed off add nothing (motionOn()).
          if (app.replayBeats && !app.liveReveal && actionsPlayed > 0 && motionOn() && replayActionStep(step)) {
            await wait(REPLAY_BEAT_MS * Math.max(speedFactor(app.settings.speed), 0.35), my);
            if (my !== app.epoch) return;
          }
          const stepStarted = performance.now();
          // Published to the result gate: the board is still changing until this returns.
          app.currentStep = step;
          try {
            await playStep(step, my);
          } finally {
            app.currentStep = null;
          }
          if (replayActionStep(step)) actionsPlayed += 1;
          // Read-only timing for the motion audit (web/e2e/motion-audit.ts): what played, for how long.
          animLog('step', { k: step.k, ms: Math.round(performance.now() - stepStarted), n: step.k === 'grow' ? step.tiles.length : step.k === 'sever' || step.k === 'remove' ? step.keys.length : step.k === 'megaBomb' ? step.destroyed.length : 0, who: 'player' in step ? step.player : -1 });
        }
        if (my !== app.epoch) return;
        // A live enemy turn must be READABLE: even a turn that grew nothing (a hidden draw plus a
        // discard) holds the gate for a beat, so the board never swaps in a single frame.
        if (app.liveReveal && getOnlineSession()) {
          const left = MIN_LIVE_REVEAL_MS - (performance.now() - app.revealStartedAt);
          if (left > 0) {
            await wait(left, my);
            if (my !== app.epoch) return;
          }
        }
        // A push that landed while we were finishing (during the hold, or between the loop and here)
        // must still play. Without this the queue could hold steps and no pump would pick them up.
        if (!app.pumpWanted && app.queue.pending === 0) break;
      }
    } catch (error) {
      // A step failed mid-animation. Never leave the board half-applied and the gate shut: settle
      // whatever is left to the TRUE final board, and make the failure loud so it is diagnosable.
      animLog('pump:error', { message: String(error).slice(0, 300), pending: app.queue.pending, epoch: my });
      console.error('[FUTASAKU] the animation pump threw; settling to the final board', error);
      fastForward();
    } finally {
      if (app.pumpRun === run) {
        app.pumping = false;
        holdStars(false);
        app.currentStep = null;
        app.liveReveal = false;
        app.replaying = false;
        app.replayBeats = false;
        if (app.replaySignHeld) {
          app.replaySignHeld = false;
          app.smartCockpit?.led(null);
        }
        board.focus(null);
        animLog('pump:leave', {
          epoch: my,
          now: app.epoch,
          pending: app.queue.pending,
          revealing: !!getOnlineSession()?.isRevealing,
        });
        // The opponent's turn has fully played out (or was skipped): the player may act now.
        markTiming('replay:end', { queued: app.queue.pending });
        // The "not yours" dim belongs to the REPLAY, whichever mode started it (online reveal or the
        // in-game Replay of the bot's turn). `clear()` is idempotent, so an offline pump that never
        // dimmed costs nothing — and a begun dim can never outlive its replay.
        theirsDim.clear();
        if (getOnlineSession()) {
          getOnlineSession()!.endReveal();
          markTiming('input:open', { revealing: false });
          paintOnlineHudFromSession();
        }
        if (app.reopenGameOver) {
          app.reopenGameOver = false;
          app.gameOverDismissed = false;
        }
        disarmRevealWatchdog();
        render();
        flushIdle();
      } else {
        animLog('pump:stale-return', { epoch: my, now: app.epoch, run, current: app.pumpRun });
      }
    }
  }
  return {
    wait, setPaused, idle, holdThrowSwell, releaseThrowSwell, fastForward, settleStep, autoAdvance,
    markMoment, momentOf, anticipate, impact, pump,
  };
}
