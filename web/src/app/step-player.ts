// The reveal and step player: the reveal watchdog (the last-resort safety net that reopens input
// after a stalled or endless replay), the hand glow, heavy impacts, `playStep` (one animation step:
// draws, grows, throws, cuts, Blooms, Blasts...), the race bar and score breakdown, `playCut`, and the
// score count-up. Moved out of main.ts unchanged and mounted where it used to run. `app` carries
// main.ts's functions and getters (setters where a step writes) for its live state; nothing here
// keeps a copy.
import type { CampaignLevel } from '../../../src/campaign/index.js';
import { allNeighbors, coordKey, hexDistance, parseKey } from '../../../src/engine/index.js';
import type { Card, Player, State } from '../../../src/engine/index.js';
import { FRUIT, OPP } from '../../../src/strings.js';
import { IS_FUTA04 } from '../channel.js';
import { captionFor } from '../logic/anim.js';
import type { AnimQueue, Step } from '../logic/anim.js';
import { SCORE_BEAT, scorePopDelay, scoreProgress, sporesHome } from '../logic/candy.js';
import { cutPlan } from '../logic/cut.js';
import type { CutInput } from '../logic/cut.js';
import type { Beats } from '../logic/emptyturn.js';
import { hapticFor, settleFor } from '../logic/feedback.js';
import { chainShake, cutCountTicks, JUICE, leadChange, narrowWin } from '../logic/flourish.js';
import { boardGive, GIVE_MS, impactPlan } from '../logic/impact.js';
import type { ImpactKind } from '../logic/impact.js';
import { COMBO, comboStep, comboTracker, goodStep } from '../juice-plus/combo.js';
import { LEAD_POP, leadPopFrames, leadPopTarget } from '../juice-plus/lead-pop.js';
import { juicePlusOn } from '../switches.js';
import { effectBudget } from '../logic/juice.js';
import { strangleFinish } from '../logic/landmark.js';
import { FLOOD } from '../win-scene/plan.js';
import { HOME_SWAY, homesBeside } from '../logic/home-sway.js';
import { EASE, MOTION, PINNED } from '../logic/motion.js';
import { actorOf, involvedKeys, nudgeToward } from '../logic/opponent.js';
import { breakdownOf, raceShare, raceWords } from '../logic/race.js';
import { scheduler } from '../logic/scheduler.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { BLAST_FLOOR, blastBeat } from '../logic/blast-beat.js';
import { STRIKE_TIMING } from '../logic/strike.js';
import { showBlastDrop } from '../ui/blast-drop.js';
import { throwFlight } from '../logic/throw-pile.js';
import { redrawFollows } from '../logic/redraw-follows.js';
import { mark as markTiming } from '../logic/timing.js';
import { turnGlowMs, turnGlowPlan } from '../logic/turn-glow.js';
import { getOnlineSession } from '../online/duel-runtime.js';
import { extrasOn } from '../player/frame-guard.js';
import { pulseAmbientLight } from '../ui/ambient-light.js';
import type { Moments } from '../moments/mount.js';
import { centerOf, S } from '../ui/board.js';
import type { BoardView } from '../ui/board.js';
import { discardArrival } from '../ui/discard-arrival.js';
import { anim, heavyShakeFrames, shakeFrames } from '../ui/effects.js';
import { DRAW_PILE_GIVE, DRAW_PILE_GIVE_MS, drawFrames, drawPileGive, pileBody, STRENGTHEN_POP, STRENGTHEN_POP_MS, thudPile } from '../ui/feel.js';
import { enterSurface, INTERFACE_MOTION } from '../ui/interface-motion.js';
import { pulseLandmark } from '../ui/landmarks.js';
import type { Homes } from '../homes/mount.js';
import type { Calm } from '../calm/mount.js';
import type { WinScene } from '../win-scene/mount.js';
import { showLiveStrike } from '../ui/live-strike.js';
import { glintSeedStone, setSeedStoneStrength, settleStone } from '../ui/seedstone.js';
import { vibrate } from '../ui/sound.js';
import type { Sound } from '../ui/sound.js';
import { boardPan, boardPanOf, panOnScreen } from '../ui/stereo.js';
import { spinSelected, throwSpinKey } from '../ui/throw-boomerang.js';
import type { Moment } from './anim-player.js';
import { $, BOT, HUMAN } from './shared.js';
import type { BotPlan } from './shared.js';
import type { ReadableMoves } from '../readable/board-cues.js';
import type { FaceDown } from '../face-down/index.js';

/** Sequential grow: gap after each tile's land beat (legacy wave uses this as distance step). */
const BLOOM_STAGGER_MS = 80;
// Motion pass (owner, 2026-10-15): slow enough to see, fast enough to feel snappy. Measured with
// web/e2e/motion-audit.ts (median on screen, before → after): grow 1 tile 683 → ~500ms, grow 3
// tiles 1270 → ~900ms, strengthen 570 → ~420ms, Blast ≥ 640ms (was 430), turn hand-over 325 →
// 260ms, the opponent's hidden draw 125 → 200ms (it was a blink).
/** A multi-tile grow: the next tile starts when the previous one is this far through its pop. */
const GROW_OVERLAP = PINNED.growOverlap;
/** After the last tile of a grow has landed, how long it holds before the next step. */
const GROW_HOLD_MS = PINNED.growHold;
/** How heavily a tile lands. One lying face down lands like any middle card: its sound and its bounce tell nothing. */
const weightOf = (strength: number | undefined): number => (strength === 0 ? 5 : strength ?? 1);
const TURN_HANDOVER_MS = 260;
const OPP_DRAW_MS = 200;

export type StepPlayerHooks = {
  /** Face Down (/test only, web/src/face-down/): null everywhere else. */
  readonly faceDown: FaceDown | null;
  /** Readable moves (/test only, web/src/readable/): null everywhere else. */
  readonly readable: ReadableMoves | null;
  readonly animLog: (ev: string, data?: Record<string, number | string | boolean>) => void;
  readonly announceTurn: (player: Player, label?: string, soundDelay?: number) => void;
  readonly anticipate: (m: Moment, f: number, my: number) => Promise<void>;
  readonly banner: (text: string, tone?: "you" | "bot" | "big" | "calm") => void;
  readonly beatHome: (p: Player) => void;
  readonly bloomTuneNow: (player: Player, tiles: number) => number[];
  readonly board: BoardView;
  readonly botPlan: BotPlan | null;
  readonly campaignLevel: CampaignLevel | null;
  readonly caption: (text: string, key: string | null, tone: string) => void;
  readonly cardRects: Map<number, DOMRect>;
  /** The step the animation run is playing right now (anim-player.ts pump), or null. */
  readonly currentStep: Step | null;
  readonly cutFlash: (key: string, ms: number, alpha: number, radius: number, linkTo?: string | readonly string[]) => void;
  dragThrowFrom: DOMRect | null;
  readonly drift: (key: string, delay: number, f: number, n?: number) => void;
  readonly dust: (key: string, n: number, f: number, seed: number) => void;
  readonly epoch: number;
  readonly fastForward: () => void;
  readonly flash: (key: string, f: number, big: boolean, opts?: { ms?: number; dark?: boolean; radius?: number; ink?: string | undefined }) => void;
  readonly flinch: (key: string, origin: string, ms: number) => void;
  readonly floatCount: (ticks: readonly { at: number; n: number; }[], key: string, tone: string, f: number, payoffAt: number, stamp: boolean, alive: () => boolean) => void;
  readonly floatText: (text: string, key: string, tone: string, f: number, force?: boolean, stamp?: boolean) => void;
  readonly flourish: { fuse(origin: string, tiles: readonly { key: string; at: number; }[], f: number): void; blade(origin: string, f: number): void; surge(blade: string, who: Player, f: number): void; bloomPeak: (index: number, count: number) => number; bow(keys: readonly string[], f: number): void; gold(key: string, f: number, delay?: number): void; shove(key: string, by: Player, f: number, delay?: number): void; topRank(key: string, delay?: number): void; pressure(target: string, destroyed: readonly string[], blast: boolean, f: number, delay?: number): void; closing(home: string, around: readonly string[], beatMs: number, pull: number): boolean; victory(home: string, who: Player, f: number): void; cardsClick(ids: readonly number[], f: number): void; bloomReady: (ids: readonly number[] | null) => readonly number[]; blastReady: (ids: readonly number[] | null) => readonly number[]; homeShiver(home: Element | null | undefined, f: number): void; homePerk(home: Element | null | undefined, f: number, px?: number): void; goldHint(keys: readonly string[], f: number): void; homePulse(from: string, home: string, who: Player, f: number): void; edge(target: string, f: number): void; lead(kind: "taken" | "lost", f: number): void; tell(home: Element | null | undefined, f: number): void; homeSway(side: Player, tile: string, f: number, delay?: number): void; };
  readonly flyBack: (from: HTMLElement, to: HTMLElement, f: number, home?: boolean) => void;
  readonly flyCard: (c: Card, from: DOMRect, to: DOMRect, f: number, onLand?: () => void, boardTarget?: boolean, beatMs?: number) => number | undefined;
  readonly impact: (m: Moment, f: number, my: number) => Promise<void>;
  readonly impactDim: (amount: number, ms: number) => void;
  readonly liveReveal: boolean;
  readonly momentOf: (st: Step) => Moment;
  readonly motion: () => number;
  readonly motionOn: () => boolean;
  readonly myTurn: () => boolean;
  readonly oppDraw: (from: HTMLElement | DOMRect, seat: HTMLElement, f: number, quick?: boolean) => number;
  readonly oppSeat: () => HTMLElement | null;
  readonly oppThrow: (card: Card, seat: HTMLElement, pile: Element, f: number, quick?: boolean, onLand?: () => void, boardTarget?: boolean) => number;
  readonly paintDiscardTop: () => void;
  readonly paintOnlineHudFromSession: () => void;
  readonly paused: boolean;
  readonly posKey: (s: State) => string;
  pumping: boolean;
  pumpRun: number;
  pumpWanted: boolean;
  readonly queue: AnimQueue;
  quickShow: Beats | null;
  readonly quietAmbient: (on: boolean) => void;
  readonly releaseThrowSwell: () => void;
  readonly render: () => void;
  readonly renderRevealTile: () => void;
  revealProgress: number;
  revealWatchdog: number;
  readonly ring: (key: string, f: number, big: boolean) => void;
  readonly scar: (keys: readonly string[], f: number) => void;
  scoreUnsub: (() => void) | null;
  readonly session: Session | null;
  readonly settings: Settings;
  readonly settleStep: (s: Step, animated: boolean) => void;
  shownDiscard: Card[];
  shownScores: [number, number];
  readonly skinFeel: { landed(key: string, mine: boolean, delayMs?: number, draw?: boolean): void; };
  readonly homes: Pick<Homes, 'startle'>;
  readonly calm: Pick<Calm, 'gust'>;
  readonly surprises: Pick<import('../surprises/mount.js').Surprises, 'cut'>;
  readonly winScene: Pick<WinScene, 'on' | 'play' | 'rest'>;
  readonly moments: Pick<Moments, 'on' | 'bombBreak' | 'blastBreak' | 'closeIn' | 'cutBreak' | 'finishWave' | 'tint' | 'ink'>;
  readonly sound: Sound;
  readonly sparks: (key: string, who: "you" | "bot", delay: number, f: number, n?: number) => void;
  stallRelease: (() => void) | null;
  readonly stream: (from: readonly string[], to: string, f: number, n: number) => void;
  readonly theirsDim: { begin(): void; clear(): void; readonly active: boolean; };
  readonly throwBoomerang: (c: Card, from: DOMRect, boardPoint: { x: number; y: number; }, to: DOMRect, f: number, onLand?: () => void, opts?: { spin?: boolean; }) => number;
  throwHeld: Card | null;
  readonly timeScale: () => number;
  readonly wait: (ms: number, my?: number) => Promise<void>;
};

export function mountStepPlayer(app: StepPlayerHooks) {
  const {
    animLog, announceTurn, anticipate, banner, beatHome, bloomTuneNow,
    board, caption, cutFlash, drift, dust, fastForward, flash, flinch, floatCount, floatText, flourish,
    flyBack, flyCard, impact, impactDim, momentOf, motion, motionOn, myTurn,
    oppDraw, oppSeat, oppThrow, paintDiscardTop, paintOnlineHudFromSession, posKey,
    quietAmbient, releaseThrowSwell, render, renderRevealTile, ring, scar, settleStep, skinFeel, homes: characters, winScene, moments, sound,
    sparks, stream, theirsDim, throwBoomerang, timeScale, wait,
  } = app;

  /** Where the Throw pile was heard from at my last throw (stereo, ui/stereo.ts); theirs lands there too. */
  let lastThrowPan = 0;
  let revealWatchSeen = -1;
  let revealWatchSince = 0;
  let revealDeadline = 0;
  /** When the watchdog was parked because the game is paused or the tab is hidden (0 = not parked). */
  let revealPausedAt = 0;
  const REVEAL_STALL_MS = 6_000;
  /** The absolute budget beyond the replay's own designed length (owner's rule). */
  const REVEAL_BUDGET_GRACE_MS = 3_000;
  /**
   * A generous per-UNIT ceiling for the budget, above the Slow speed. A unit is one step, or one
   * TILE of a multi-tile grow (the slowest single thing the replay does). Measuring a big Slow Bloom
   * in tiles is what lets the budget be long enough that it can never cut a legitimate animation
   * short, while still being far shorter than a real stall.
   */
  const REVEAL_MAX_UNIT_MS = 1_000;

  // juice-plus 7: good moves in a row build up (juice-plus/combo.ts). One note per good
  // turn of mine, from the second in a row; the landing's own note is never moved.
  const combo = comboTracker();
  const comboAfter = (step: Step, delayS: number): void => {
    if (!juicePlusOn() || !app.session || !goodStep(step, HUMAN)) return;
    const note = comboStep(combo.good(app.session.state.turnNumber));
    if (note !== null && app.settings.sound) sound.combo(note, delayS + COMBO.delayS, COMBO.gain);
  };

  // AAA 8 (logic/home-sway.ts): a plant home sways once when a tile lands right beside it. Once per
  // home per step: a Bloom that lands three tiles around a home sways it on the first of them.
  const swayBeside = (key: string, delay: number, done: Set<Player>, f: number, by: Player): void => {
    const homes = homesBeside(key, [board.rootKey(HUMAN), board.rootKey(BOT)]);
    for (const i of homes) {
      const side = (i === 0 ? HUMAN : BOT) as Player;
      if (done.has(side)) continue;
      done.add(side);
      // an enemy tile beside a home with a character makes it start; anything else, the plant's sway
      if (side !== by && characters.startle(side, board.rootKey(side), key, 1, delay)) continue;
      flourish.homeSway(side, key, f, delay);
    }
  };

  /** The replay's own designed length (ms) from its work units, used for the absolute budget. */
  const estimateReplayMs = (units: number): number =>
    Math.max(1_500, Math.max(1, units) * REVEAL_MAX_UNIT_MS);

  /** One unit per step, but a multi-tile grow is one unit PER TILE: it is the slow sequential path. */
  const replayUnits = (steps: readonly Step[]): number =>
    steps.reduce((n, s) => n + (s.k === 'grow' ? Math.max(1, s.tiles.length) : 1), 0);

  function armRevealWatchdog(steps: readonly Step[] = []): void {
    disarmRevealWatchdog();
    const now = performance.now();
    const units = replayUnits(steps);
    revealWatchSeen = app.revealProgress;
    revealWatchSince = now;
    revealDeadline = now + estimateReplayMs(units) + REVEAL_BUDGET_GRACE_MS;
    app.revealWatchdog = window.setInterval(checkRevealStall, 1000);
    animLog('watch:arm', { progress: app.revealProgress, steps: steps.length, units, budget: Math.round(revealDeadline - now) });
    markTiming('gate:arm', { steps: steps.length, units, budget: Math.round(revealDeadline - now) });
  }
  function disarmRevealWatchdog(): void {
    revealDeadline = 0;
    revealPausedAt = 0;
    if (!app.revealWatchdog) return;
    clearInterval(app.revealWatchdog);
    app.revealWatchdog = 0;
  }

  /** Flush to the true final board, lift the gate, repaint. Shared by both guards. */
  function releaseGate(reason: string, detail: Record<string, unknown>): void {
    animLog('watch:release', { reason, ...detail });
    markTiming('gate:safety', { reason, ...detail });
    disarmRevealWatchdog();
    // A pump that never settles (or a queue that keeps refilling) must not be left owning the gate:
    // abandon it so a later reveal can pump at all, then flush the queue to the true board.
    app.pumpRun++;
    app.pumping = false;
    app.pumpWanted = false;
    fastForward();
    // A stuck dim would be worse than none: releaseGate can bypass fastForward's own clear, so the
    // safety release lifts it unconditionally here too (idempotent — a no-op when already lifted).
    theirsDim.clear();
    const os = getOnlineSession();
    if (os?.isRevealing) {
      os.endReveal();
      paintOnlineHudFromSession();
      render();
    }
    animLog('watch:recovered', { queued: app.queue.pending, revealing: !!os?.isRevealing });
    markTiming('input:open', { reason, recovering: true });
  }

  function checkRevealStall(): void {
    const os = getOnlineSession();
    if (!os || !os.isRevealing) {
      disarmRevealWatchdog();
      return;
    }
    // Paused or hidden: the replay is deliberately not advancing. Park the clocks (not a fault). The
    // paused time is ADDED BACK to the budget on resume, so a long pause cannot eat the real budget.
    if (app.paused || document.hidden) {
      const now = performance.now();
      if (!revealPausedAt) revealPausedAt = now;
      revealWatchSince = now;
      return;
    }
    if (revealPausedAt) {
      revealDeadline += performance.now() - revealPausedAt;
      revealPausedAt = 0;
      revealWatchSince = performance.now();
    }
    if (app.revealProgress !== revealWatchSeen) {
      revealWatchSeen = app.revealProgress;
      revealWatchSince = performance.now();
    }
    const stalledFor = Math.round(performance.now() - revealWatchSince);
    if (stalledFor >= REVEAL_STALL_MS) {
      const detail = { stalledFor, queued: app.queue.pending, pumping: app.pumping, epoch: app.epoch, progress: app.revealProgress };
      console.warn('[FUTASAKU] enemy-turn replay stalled; settling to the true final board', detail);
      releaseGate('no-progress', detail);
      return;
    }
    // The absolute budget: progress is happening, but the replay has run past its own length + 3s.
    const overrun = Math.round(performance.now() - revealDeadline);
    if (revealDeadline > 0 && overrun >= 0) {
      const detail = { overrun, queued: app.queue.pending, pumping: app.pumping, epoch: app.epoch, progress: app.revealProgress };
      console.warn('[FUTASAKU] enemy-turn replay overran its budget; settling to the true final board', detail);
      releaseGate('budget', detail);
      return;
    }
  }

  /**
   * TEST-ONLY injection: make the NEXT pump wait on a promise that only `releaseStall()` resolves.
   * It exists to prove the gate can never stay shut forever (the absolute budget releases it) and
   * that the board ends on the TRUE final state — with a deliberately hung step, not a guess.
   */
  let stallInject: Promise<void> | null = null;
  function injectStall(): void {
    stallInject = new Promise<void>((resolve) => {
      app.stallRelease = resolve;
    });
    animLog('test:stall-injected');
  }

  /**
   * My turn starts: a soft light passes over my hand. Each card carries its own ready-made glow
   * (#hand .card::before) and only its OPACITY animates, which the phone composites on the GPU. The
   * old version animated a drop-shadow filter on the whole hand, repainting every card every frame
   * for 0.9s, right at the turn hand-over (motion pass, owner 2026-10-15).
   *
   * 2026-11-20: the light now TRAVELS across the fan (logic/turn-glow.ts) instead of rising on every
   * card at once. Same 900 ms, same opacity-only layer: the last card's delay is taken out of its own
   * duration, so the sweep ends exactly where the old wash did and nothing waits on it. The wave is
   * three style writes (never one per card) and only when it is really my turn with motion on.
   */
  let handGlowTimer: ReturnType<typeof setTimeout> | undefined;
  function glowHand(ms: number): void {
    const hand = $('hand');
    clearTimeout(handGlowTimer);
    hand.classList.remove('turn-glow');
    // Reduce motion / Speed off: no light at all (it used to glow regardless — a joyful animation
    // must become NOTHING for a player who asked for stillness).
    const plan = turnGlowPlan(ms, hand.querySelectorAll('.card').length, motionOn());
    if (!plan) return;
    hand.style.setProperty('--turn-glow-ms', `${Math.round(ms)}ms`);
    hand.style.setProperty('--turn-glow-step', `${plan.stepMs}ms`);
    hand.style.setProperty('--turn-glow-tail', `${plan.tailMs}ms`);
    requestAnimationFrame(() => {
      hand.classList.add('turn-glow');
      handGlowTimer = setTimeout(() => hand.classList.remove('turn-glow'), ms + 50);
    });
  }

  /** Beta 0.8: the effect settings a heavy impact is planned with (logic/impact.ts). */
  const impactOptions = () => ({ effects: app.settings.effects, reduceMotion: app.settings.reduceMotion || motion() === 0, extras: extrasOn() });

  /** The board gives under a big moment and comes back, once (logic/impact.ts, boardGive). */
  function give(by: number, f: number) {
    if (by > 0) anim($('board-wrap'), [{ scale: '1' }, { scale: String(1 - by), offset: 0.24 }, { scale: '1' }], { duration: GIVE_MS * Math.max(f, 0.5), easing: EASE.out });
  }

  /**
   * Beta 0.8: the one heavy impact Bomb and Blast share: the board sinks a fraction and settles back
   * (the `scale` property, so it composes with the shake's `transform` and the opponent lean's
   * `translate`), Blast alone shakes, the light dips once, and a few specks of dust lift and settle.
   */
  function heavyImpact(kind: ImpactKind, key: string, size: number, f: number, tint?: string) {
    const ip = impactPlan(kind, size, impactOptions());
    // THE ROOM'S LIGHT answers the same impact (owner, 2026-11-14: the background has to take part in
    // big actions). An ADDITIONAL background response: the board's own settle, shake, dim and dust
    // above are untouched, and nothing here publishes a light tone.
    pulseAmbientLight(kind, {
      strength: kind === 'blast' ? Math.min(1, 0.4 + size * 0.05) : 0.5,
      reduced: app.settings.reduceMotion || motion() === 0,
      quiet: app.settings.effects === 'low',
      speed: f,
      tint,
    });
    app.calm.gust(key, kind === 'blast' ? 1 : 0.7);
    const wrap = $('board-wrap');
    const body = ip.bodyMs * Math.max(f, 0.5);
    if (ip.settle > 0) anim(wrap, [{ scale: '1' }, { scale: String(1 - ip.settle), offset: 0.2 }, { scale: String(1 + ip.settle * 0.12), offset: 0.58 }, { scale: '1' }], { duration: body, easing: EASE.out });
    if (ip.shakePx > 0) anim(wrap, heavyShakeFrames(ip.shakePx), { duration: MOTION.moment * Math.max(f, 0.5), easing: EASE.out });
    if (ip.dim > 0) impactDim(ip.dim, body);
    if (ip.dust > 0) dust(key, ip.dust, f, (app.session?.state.turnNumber ?? 0) * 31 + key.length);
  }

  async function playStep(step: Step, my: number) {
    if (stallInject) {
      const pending = stallInject;
      stallInject = null;
      await pending;
      if (my !== app.epoch) return;
    }
    const m = motion();
    // Overhaul item 19: the opponent's actions: the rest of the board dims a little, and the
    // view leans 1.5% toward the action (none with Reduce motion)
    const actor = actorOf(step);
    // Beta 0.8: the opponent's moves have the same weight as mine, about 10% slower to follow.
    const f = timeScale() * (actor === BOT ? PINNED.opponentPace : 1);
    const involved = involvedKeys(step);
    if (actor === BOT && involved.length) {
      board.focus(involved);
      if (m > 0) {
        const n = nudgeToward(involved, 200, 170);
        const w = $('board-wrap').getBoundingClientRect();
        anim($('board-wrap'), [{ translate: '0 0' }, { translate: `${(n.x * w.width).toFixed(1)}px ${(n.y * w.height).toFixed(1)}px`, offset: 0.4 }, { translate: '0 0' }], { duration: 900 * f, easing: 'ease-in-out' });
      }
    } else if (actor !== null) board.focus(null);
    app.readable?.step(step, app.queue.steps().slice(1), f);
    // Juice pass 2, item 18: the opponent's home lifts a hair as its move starts (the first step of the move only).
    if (IS_FUTA04 && actor === BOT && momentOf(step).first && (step.k === 'grow' || step.k === 'fruit' || step.k === 'megaBomb' || step.k === 'strengthen')) flourish.tell(board.homeEls[BOT], f);
    const show = () => {
      if (my !== app.epoch) return false;
      app.queue.next();
      settleStep(step, true);
      render();
      return true;
    };
    switch (step.k) {
      case 'draw': {
        // Measure the departing top before show() exposes the next card (or empties the pile).
        const sourcePile = step.from === 'deck' ? $('deck') : $('discard');
        const source = sourcePile.querySelector<HTMLElement>('.pile-card') ?? sourcePile;
        const sourceRect = source.getBoundingClientRect();
        if (!show()) return;
        if (step.player === HUMAN && step.card) {
          const hp = hapticFor('draw', app.settings);
          if (hp) vibrate(true, hp as number | number[]);
          const to = document.querySelector<HTMLElement>(`#hand [data-card="${step.card.id}"]`);
          const from = sourceRect;
          if (to) {
            const r = to.getBoundingClientRect();
            const dx = from.left + from.width / 2 - r.left - r.width / 2;
            const dy = from.top + from.height / 2 - r.top - r.height / 2;
            // Draw: out of the pile and into the hand with a 4% scale overshoot, then rest.
            const frames = IS_FUTA04
              ? m === 0 ? [{ opacity: 0 }, { opacity: 1 }]
                // 0.85: out of the pile tilted, unwinding into the hand (ui/feel.ts).
                : drawFrames(dx, dy, from.height / Math.max(r.height, 1), step.from !== 'deck')
              : m === 0 ? [{ opacity: 0 }, { opacity: 1 }] : [{ translate: `${from.left - r.left}px ${from.top - r.top}px`, scale: '0.7', rotate: '-8deg', opacity: 0.3 }, { translate: `${(from.left - r.left) * 0.45}px ${(from.top - r.top) * 0.45 - 46 * m}px`, scale: '0.95', rotate: '4deg', opacity: 1, offset: 0.55 }, { translate: '0 0', scale: '1', rotate: '0deg', opacity: 1 }];
            anim(to, frames, { duration: (IS_FUTA04 ? PINNED.humanDraw : 420) * f, fill:'backwards', easing: IS_FUTA04 ? EASE.spring : 'cubic-bezier(.3,.7,.3,1)' });
            // 0.85: the pile gives a little as it lets the card go.
            // Juice pass 2, item 17: the Draw pile's last cards leave it with a bigger give.
            if (IS_FUTA04 && m > 0) pileBody(step.from === 'deck' ? $('deck') : $('discard')).animate(step.from === 'deck' && (app.session?.view.deckCount ?? 99) <= JUICE.lastDraws ? drawPileGive(JUICE.lastDrawGive) : DRAW_PILE_GIVE, { duration: DRAW_PILE_GIVE_MS * f, easing: EASE.out });
          }
          sound.from(panOnScreen(sourceRect.left + sourceRect.width / 2, innerWidth), () => sound.draw(step.from !== 'deck'));
          await wait((IS_FUTA04 ? PINNED.humanDraw : 240) * f, my);
          // Juice pass 2, item 12: gold hexes I can take with this hand glint once as my Grow step opens.
          if (IS_FUTA04 && my === app.epoch && app.session && myTurn()) {
            const st = app.session.state;
            const gold = new Set<string>();
            for (const a of app.session.legal) if (a.t === 'Sprout' && st.terrain[coordKey(a.coord)] === 'rich' && !st.board[coordKey(a.coord)]) gold.add(coordKey(a.coord));
            flourish.goldHint([...gold].sort(), f);
          }
        } else {
          // The opponent's draw: a card back leaves its actual pile and settles on their seat. The
          // card stays face down; the seat is an anchor placed on layout, so nothing is measured
          // inside a frame. Keep the old deck-to-score cue as a fallback for a page without the
          // flight layer (the material lab).
          const seat = oppSeat();
          const ms = seat ? oppDraw(sourceRect, seat, f, !!app.quickShow) : 0;
          // 0.85: the pile gives as it lets the opponent's card go too (one rule for both seats).
          if (seat && IS_FUTA04 && m > 0 && !app.quickShow) pileBody(sourcePile).animate(DRAW_PILE_GIVE, { duration: DRAW_PILE_GIVE_MS * f, easing: EASE.out });
          if (seat) {
            if (app.settings.sound) sound.rustle();
            await wait(ms, my);
          } else {
            flyBack(sourcePile, document.querySelector<HTMLElement>('.score.bot')!, f);
            // A live reveal gives it a beat of its own instead of a blink.
            await wait(app.liveReveal ? 260 * f : app.quickShow ? app.quickShow.show.draw : OPP_DRAW_MS * f, my);
          }
        }
        return;
      }
      case 'grow': {
        const by = step.player;
        const mo = momentOf(step);
        const b = mo.budget;
        await anticipate(mo, f, my);
        const bloom = step.style === 'bloom';
        const pop = mo.tier === 'big' ? 1.6 : mo.tier === 'medium' ? 1.25 : 1;
        // Futa04: reveal multi-tile grows one hex at a time so opponent blooms (and cuts after)
        // stay readable — graceful, not hypnotic-fast.
        const sequential = IS_FUTA04 && step.tiles.length > 1 && m > 0 && !b.fadeOnly;
        if (sequential) {
          if (my !== app.epoch) return;
          app.queue.take();
          settleStep(step, true);
          let anchor: string | null = null;
          let anchorDist = Infinity;
          const home = parseKey(board.rootKey(by));
          // this Bloom's own tune: half climb the key, half play a tune of their own (owner, 2026-12-02)
          const tune = bloom ? bloomTuneNow(by, step.tiles.length) : [];
          const swayed = new Set<Player>();
          for (let i = 0; i < step.tiles.length; i++) {
            if (my !== app.epoch) return;
            const t = step.tiles[i]!;
            app.queue.placeGrowTile(by, t);
            app.revealProgress++; // a tile really landed: the reveal watchdog must not treat this as a stall
            renderRevealTile();
            // Stereo (ui/stereo.ts): each tile is heard from where it lands on the board.
            const pan = boardPan(board.boardKeys, t.key);
            if (bloom) sound.from(pan, () => sound.bloomTile(i, step.tiles.length, by === HUMAN, tune[i]));
            const d = hexDistance(home, parseKey(t.key));
            if (d < anchorDist) { anchorDist = d; anchor = t.key; }
            const tileEl = board.tile(t.key);
            const st = settleFor(weightOf(t.strength), app.session?.state.config.maxRank ?? 9);
            const frames: Keyframe[] = [
              { transform: 'scale(0.86)', opacity: 0 },
              // a Bloom's tiles land a touch bigger one after another (flourish 5, the crescendo)
              { transform: `scale(${bloom ? flourish.bloomPeak(i, step.tiles.length) : 1.02})`, opacity: 1, offset: 0.72 },
              { transform: 'translateY(1px) scale(1)', offset: 0.9 },
              { transform: 'translateY(0) scale(1)' },
            ];
            anim(tileEl, frames, { duration: MOTION.move * f, easing: EASE.spring, transformOrigin: 'center' } as KeyframeAnimationOptions);
            if (tileEl) {
              tileEl.classList.add('spring');
              setTimeout(() => tileEl.classList.remove('spring'), 900 * f);
            }
            if (t.replaced && m > 0) {
              // Juice pass 2, item 13: a win by exactly one rank sparks tighter (four sparks and the ring).
              const narrow = narrowWin(t.strength, t.replacedStrength);
              sparks(t.key, by === HUMAN ? 'bot' : 'you', 0, f, narrow ? 4 : Math.max(4, Math.round(b.particles / Math.max(step.tiles.length, 1))));
              if (narrow) ring(t.key, f, false);
              sound.from(pan, () => sound.sparks());
              flourish.shove(t.key, by, f);
            } else if (m > 0 && !b.fadeOnly) {
              ring(t.key, f, st.heavy);
            }
            if (st.heavy) flourish.topRank(t.key, MOTION.move * f * 0.6);
            const str = weightOf(t.strength);
            const maxRank = app.session?.state.config.maxRank ?? 9;
            if (st.heavy) sound.from(pan, () => sound.placeTop(str, maxRank, 0, by === HUMAN, t.replaced));
            else sound.from(pan, () => sound.place(str, maxRank, 0, by === HUMAN, t.replaced));
            skinFeel.landed(t.key, by === HUMAN, 0, !b.fadeOnly);
            if (!b.fadeOnly) swayBeside(t.key, MOTION.move * f * HOME_SWAY.startAt, swayed, f, by);
            if (app.session?.state.terrain[t.key] === 'rich') {
              sound.from(pan, () => sound.chime(0.08));
              if (!b.fadeOnly) flourish.gold(t.key, f);
            }
            const hp = hapticFor(st.heavy ? 'placeTop' : 'place', app.settings);
            if (hp && by === HUMAN) vibrate(true, hp as number | number[]);
            // Motion pass (2026-10-15): the next tile starts while this one is ~60% landed, so a
            // Bloom reads as one wave of distinct pops instead of a slow count (3 tiles: 1.27s → ~0.9s).
            await wait(i + 1 < step.tiles.length ? (bloom ? PINNED.bloomGap : GROW_OVERLAP) * MOTION.move * f : MOTION.move * f, my);
          }
          if (bloom && anchor && m > 0 && !b.fadeOnly) flash(anchor, f, false, { ink: moments.ink(by === HUMAN) });
          if (bloom && !b.fadeOnly) { flourish.bow(step.tiles.map((t) => t.key), f); if (IS_FUTA04) give(boardGive('bloom', step.tiles.length, impactOptions()), f); }
          // the run resolves: the Bloom's ring lands with the bow
          if (bloom) sound.from(boardPanOf(board.boardKeys, step.tiles.map((t) => t.key)), () => sound.bloom(step.tiles.length, by === HUMAN));
          comboAfter(step, 0);
          if (bloom && by === HUMAN) {
            const hp = hapticFor('bloomFinish', app.settings);
            if (hp) vibrate(true, hp as number | number[]);
          }
          if (b.float && by === HUMAN) floatText(`+${step.tiles.length}`, step.tiles[Math.floor(step.tiles.length / 2)]!.key, 'good', f);
          const cap = captionFor(step, HUMAN);
          if (cap && !(mo.banner && mo.first)) caption(cap, step.tiles[Math.floor(step.tiles.length / 2)]!.key, by === HUMAN ? 'good' : 'info');
          if (mo.tier === 'big') await impact(mo, f, my);
          await wait(GROW_HOLD_MS * f, my);
          return;
        }
        if (!show()) return;
        // Legacy / single-tile path: stagger wave for non-Futa04 blooms.
        const home = parseKey(board.rootKey(by));
        const firstDistance = Math.min(...step.tiles.map(tile => hexDistance(home,parseKey(tile.key))));
        const stagger = bloom ? BLOOM_STAGGER_MS * f : 0;
        const staggerCap = (MOTION.moment - MOTION.move) * f;
        let last = 0;
        let anchor: string | null = null;
        let anchorDist = Infinity;
        const swayed = new Set<Player>();
        step.tiles.forEach((t, i) => {
          const tileEl = board.tile(t.key);
          // Stereo (ui/stereo.ts): each tile is heard from where it lands on the board.
          const pan = boardPan(board.boardKeys, t.key);
          const d = hexDistance(home,parseKey(t.key));
          if (d < anchorDist) { anchorDist = d; anchor = t.key; }
          const delay = bloom ? Math.min((d - firstDistance) * stagger, staggerCap) : 0;
          last = Math.max(last, delay);
          const st = settleFor(weightOf(t.strength), app.session?.state.config.maxRank ?? 9);
          const frames: Keyframe[] =
            m === 0 || b.fadeOnly
              ? [{ opacity: 0 }, { opacity: 1 }]
              : IS_FUTA04
                ? [{ transform: 'scale(0.86)', opacity: 0 }, { transform: 'scale(1.02)', opacity: 1, offset: 0.72 }, { transform: 'translateY(1px) scale(1)', offset: 0.9 }, { transform: 'translateY(0) scale(1)' }]
                : step.style === 'sprout'
                  ? [{ transform: 'scale(0)' }, { transform: `scale(${1 + 0.32 * m}, ${1 + 0.18 * m})`, offset: 0.55 }, { transform: `scale(${1 - 0.06 * m}, ${1 + 0.04 * m})`, offset: 0.8 }, { transform: 'scale(1)' }]
                  : [{ transform: `translateY(${-st.drop * m}px) scale(0.15)`, opacity: 0 }, { transform: `translateY(0) scale(${1 + (0.05 + st.squash) * m * pop}, ${1 - st.squash * 0.5 * m})`, opacity: 1, offset: 0.62 }, { transform: `scale(${1 - 0.04 * m}, ${1 + 0.03 * m})`, offset: 0.84 }, { transform: 'scale(1)' }];
          anim(tileEl, frames, { duration: IS_FUTA04 ? MOTION.move * f : (step.style === 'sprout' ? 460 : st.ms) * f, delay, easing: IS_FUTA04 ? EASE.spring : 'cubic-bezier(.2,.8,.3,1.1)', transformOrigin: 'center' } as KeyframeAnimationOptions);
          if (m > 0 && !b.fadeOnly) {
            tileEl?.classList.add('spring');
            setTimeout(() => tileEl?.classList.remove('spring'), delay + 900 * f);
            if (!IS_FUTA04 && b.particles > 0 && by === HUMAN && !t.replaced) drift(t.key, delay + st.ms * 0.55 * f, f, st.heavy ? 3 : 1);
          }
          const hp = hapticFor(st.heavy ? 'placeTop' : 'place', app.settings);
          if (hp && by === HUMAN && (st.heavy || i === 0)) setTimeout(() => vibrate(true, hp as number | number[]), delay + st.ms * 0.6 * f);
          if (t.replaced) {
            if (m > 0) {
              sparks(t.key, by === HUMAN ? 'bot' : 'you', delay, f, narrowWin(t.strength, t.replacedStrength) ? 4 : Math.max(4, Math.round(b.particles / Math.max(step.tiles.length, 1))));
              setTimeout(() => sound.from(pan, () => sound.sparks()), delay);
              if (!b.fadeOnly) flourish.shove(t.key, by, f, delay);
            }
            if (m > 0 && !b.fadeOnly && !bloom) ring(t.key, f, st.heavy);
          } else if (IS_FUTA04 && !bloom) {
            if (m > 0 && !b.fadeOnly) ring(t.key, f, st.heavy);
          } else if (!IS_FUTA04 && mo.tier === 'big' && b.particles > 0) {
            sparks(t.key, by === HUMAN ? 'you' : 'bot', delay, f, Math.round(b.particles / step.tiles.length));
          }
          if (!bloom) {
            const str = weightOf(t.strength);
            const maxRank = app.session?.state.config.maxRank ?? 9;
            if (st.heavy) sound.from(pan, () => sound.placeTop(str, maxRank, delay / 1000, by === HUMAN, t.replaced));
            else sound.from(pan, () => sound.place(str, maxRank, delay / 1000, by === HUMAN, t.replaced));
            skinFeel.landed(t.key, by === HUMAN, delay, !b.fadeOnly);
          }
          if (app.session?.state.terrain[t.key] === 'rich') {
            sound.from(pan, () => sound.chime(delay / 1000 + 0.08));
            if (IS_FUTA04 && !b.fadeOnly) flourish.gold(t.key, f, delay);
          }
          if (IS_FUTA04 && st.heavy && !b.fadeOnly) flourish.topRank(t.key, delay + MOTION.move * f * 0.6);
          if (m > 0 && !b.fadeOnly) swayBeside(t.key, delay + MOTION.move * f * HOME_SWAY.startAt, swayed, f, by);
        });
        if (bloom && anchor && m > 0 && !b.fadeOnly) flash(anchor, f, false, { ink: moments.ink(by === HUMAN) });
        if (bloom) sound.from(boardPanOf(board.boardKeys, step.tiles.map((t) => t.key)), () => sound.bloom(step.tiles.length, by === HUMAN, stagger / Math.max(f, 0.01)));
        comboAfter(step, last / 1000);
        if (app.settings.eyeCandy && by === HUMAN && m > 0 && b.particles > 0) {
          const homeKeys = sporesHome(step.tiles.map((t) => t.key), board.rootKey(HUMAN));
          if (homeKeys.length) setTimeout(() => stream(homeKeys.map((s) => s.from), board.rootKey(HUMAN), f, Math.min(6, homeKeys.length + 2)), last + 380 * f);
        }
        if (b.float && by === HUMAN) floatText(`+${step.tiles.length}`, step.tiles[Math.floor(step.tiles.length / 2)]!.key, 'good', f);
        const cap = captionFor(step, HUMAN);
        if (cap && !(mo.banner && mo.first)) caption(cap, step.tiles[Math.floor(step.tiles.length / 2)]!.key, by === HUMAN ? 'good' : 'info');
        if (mo.tier === 'big') await impact(mo, f, my);
        // The tile has landed after MOTION.move; a short hold lets it register (was a 672ms wait).
        await wait(last + (IS_FUTA04 ? MOTION.move + GROW_HOLD_MS : 420) * f, my);
        return;
      }
      case 'fight':
      case 'faceup': {
        if (app.faceDown) await app.faceDown.play(step, f, my, show);
        else show();
        return;
      }
      case 'sever': {
        // Part 2: the cinematic cut, played from the pure plan (logic/cut.ts)
        const mine = step.player === HUMAN;
        const mo = momentOf(step);
        const victim = Object.values(app.queue.board).filter((t) => t && t.owner === step.player && !t.root).length;
        // the caption comes first, so it is there however the cut ends (played, skipped, interrupted)
        caption(captionFor(step, HUMAN)!, step.origin, mine ? 'bad' : 'good');
        // Juice pass 2, item 11: the victim's home shivers when a tile right beside it is lost.
        if (IS_FUTA04 && step.keys.some((k) => hexDistance(parseKey(k), parseKey(board.rootKey(step.player))) === 1)) flourish.homeShiver(board.homeEls[step.player], f);
        await playCut({ origin: step.origin, keys: step.keys, victimTiles: victim, mine }, mo.first || mo.chain === 0, mo.cut, f, my);
        if (my !== app.epoch) return;
        comboAfter(step, 0);
        show();
        return;
      }
      case 'megaBomb': {
        // Mega Bomb is its own disappearance, not a cut: no cutPlan, no ripple, no banner.
        // A fast-forwarded or abandoned step must not dim the board (moment-quiet). This branch
        // animates the doomed tiles before show() moves the queue on, so unlike the branches that
        // render first it guards with the plain epoch check (the one the sever branch uses).
        if (my !== app.epoch) return;
        const center = parseKey(step.target);
        const mine = step.player === HUMAN;
        quietAmbient(true);
        let lastRing = 0;
        for (const key of step.destroyed) lastRing = Math.max(lastRing, hexDistance(parseKey(key), center));
        const ip = impactPlan('blast', step.destroyed.length, impactOptions());
        // IT WAITS, THEN IT DROPS (owner, 2026-12-31; logic/blast-beat.ts): two Bombs hang over the tile while the light and
        // the music go down; the hit, a tenth of a second of nothing, then the land goes a ring at a time.
        const beat = blastBeat(lastRing, m === 0);
        const fallStart = IS_FUTA04 ? beat.fallAt(0) - beat.hit : 0;
        const ringMs = IS_FUTA04 ? PINNED.blastRing : 36;
        const hold = (IS_FUTA04 ? beat.hold - beat.hit : Math.max(BLAST_FLOOR, Math.min(840, lastRing * ringMs + MOTION.move * 1.15))) * f;
        if (IS_FUTA04 && beat.hit) {
          const at = board.screenPoint(step.target), next = board.screenPoint(coordKey(allNeighbors(center)[0]!));
          const clear = showBlastDrop({ x: at.x, y: at.y, r: Math.hypot(next.x - at.x, next.y - at.y) / Math.sqrt(3) }, beat, f, app.settings.effects !== 'low');
          if (app.settings.sound) { sound.hush((beat.hit + 700) * f); sound.from(boardPan(board.boardKeys, step.target), () => sound.blastRise(beat.drop * f, mine)); }
          await wait(beat.hit * f, my);
          if (my !== app.epoch) { clear(); return; }
        }
        // one dark pulse from the target, sized to the destroyed set (opacity ≤0.4, duration quick)
        flash(step.target, f, false, { dark: true, ms: MOTION.quick * 1.25 * f, radius: Math.min(4.4, lastRing + 1.15) });
        if (app.settings.sound) sound.from(boardPan(board.boardKeys, step.target), () => sound.megaBomb(mine));
        if (mine) vibrate(app.settings.vibration, IS_FUTA04 ? ip.buzzMs : 22);
        if (IS_FUTA04) heavyImpact('blast', step.target, step.destroyed.length, f);
        else if (m > 0 && step.destroyed.length >= 1) anim($('board-wrap'), shakeFrames(3), { duration: MOTION.move * Math.max(f, 0.5), easing: EASE.out });
        // Flourish 10, pressure: the tiles left standing around the Blast are pushed away from it.
        if (IS_FUTA04) flourish.pressure(step.target, step.destroyed, true, f, fallStart * f);
        // Juice pass 2, item 15: the side of the board nearest the Blast takes one soft light.
        if (IS_FUTA04 && app.settings.effects !== 'low') flourish.edge(step.target, f);
        // THE LAND IS THROWN OUTWARD, EACH TILE AS WHAT IT IS (moments/): a tile's own
        // material leaves away from the Blast as its ring falls, in place of the grey ash mote.
        const fallOf = (key: string) => (fallStart + Math.min(hexDistance(parseKey(key), center) * ringMs, 900)) * f;
        const thrown = IS_FUTA04 && moments.blastBreak(step.target, step.destroyed.map((key) => ({
          key, mine: !!board.tile(key)?.classList.contains('you'), delayMs: fallOf(key) + MOTION.move * 0.4 * f,
        })), app.settings.effects !== 'low');
        // destroyed tiles punch inward at their own centre, staggered by ring (after the impact's freeze)
        for (const key of step.destroyed) {
          const delay = fallOf(key);
          anim(board.tile(key), [
            { transform: 'scale(1)', opacity: 1 },
            { transform: 'scale(0.68)', opacity: 1, offset: 0.5 },
            { transform: 'scale(0)', opacity: 0.45 },
          ], { duration: MOTION.move * 1.1 * f, delay, easing: EASE.out, transformOrigin: 'center', fill: 'forwards' } as KeyframeAnimationOptions);
          // one soft ash mote per tile (Beta 0.8: was three; the impact's dust carries the rest)
          if (!thrown) drift(key, delay + MOTION.move * 0.4 * f, f, IS_FUTA04 ? 0 : 1);
        }
        // The PLANNED hold, published for the motion suite (a diagnostic, like every animLog mark).
        // Tests used to tax the wall clock to the end of the busy gate, which also counts this
        // runner's frame and pump-wake latency; the plan is what the product actually intends.
        animLog('megaBomb:hold', { ms: Math.round(hold + (IS_FUTA04 ? beat.hit * f : 0)), ring: lastRing });
        await wait(hold, my);
        quietAmbient(false);
        show();
        return;
      }
      case 'remove': {
        // Rot sinks into the tile. Fruit has its own burst; this is only the quiet disappearance.
        for (const k of step.keys) anim(board.tile(k), [{ transform: 'scale(1)', transformOrigin: 'center', opacity: 1 }, { transform: 'scale(0.86)', transformOrigin: 'center', opacity: 0 }], { duration: MOTION.move * f, easing: EASE.out, fill: 'forwards' });
        await wait(MOTION.move * f, my);
        show();
        return;
      }
      case 'strengthen': {
        // Level up: a quick pulse, a thin ring expanding, the number ticks up, a small solid thud.
        const mo = momentOf(step);
        const top = step.to >= (app.session?.state.config.maxRank ?? 9);
        if (!show()) return;
        const tileEl = board.tile(step.key);
        const num = tileEl?.querySelector('.tile-num');
        const stone = IS_FUTA04 ? tileEl?.querySelector<SVGGElement>('.seed-stone') ?? null : null;
        // The number brightens and ticks from → to over one "quick" beat; no bounce.
        if (m > 0 && !mo.budget.fadeOnly) anim(stone ?? num ?? tileEl, [{ opacity: 0.5 }, { opacity: 1 }], { duration: MOTION.quick * f, easing: EASE.out, fill: 'both' });
        if (step.down && m > 0 && !mo.budget.fadeOnly) settleStone(stone, MOTION.quick * f);
        // 2026-11-20: the tile under the number answers too (ui/feel.ts). Inside this step's own
        // hold; gone under Reduce motion / Speed off, like every other piece of this choreography.
        if (m > 0 && !mo.budget.fadeOnly) anim(tileEl, STRENGTHEN_POP, { duration: STRENGTHEN_POP_MS * f, easing: EASE.settle, transformOrigin: 'center' } as KeyframeAnimationOptions);
        if (m > 0 && !mo.budget.fadeOnly) ring(step.key, f, top);
        // Juice pass 2, item 14: one pulse runs home along the owner's network.
        if (IS_FUTA04 && !mo.budget.fadeOnly) flourish.homePulse(step.key, board.rootKey(step.player), step.player, f);
        if ((num || stone) && step.to > step.from) {
          const setShown = (value: number) => {
            if (stone) {
              setSeedStoneStrength(stone, value);
              if (value === step.to && m > 0) glintSeedStone(stone);
            } else if (num) num.textContent = String(value);
          };
          const n = step.to - step.from;
          for (let i = 1; i <= n; i++) setTimeout(() => setShown(step.from + i), (i * MOTION.quick * f) / n);
          setShown(step.from);
        }
        if (app.settings.sound) sound.from(boardPan(board.boardKeys, step.key), () => sound.strengthen(weightOf(step.to), step.player === HUMAN));
        if (top && mo.budget.particles > 0) sparks(step.key, step.player === HUMAN ? 'you' : 'bot', 120 * f, f, Math.min(8, mo.budget.particles));
        vibrate(app.settings.vibration && app.settings.effects !== 'low', 12);
        const cap = captionFor(step, HUMAN);
        if (cap) caption(cap, step.key, step.player === HUMAN ? 'good' : 'info');
        // the count-up takes MOTION.quick; then a short hold (was 560ms in all)
        await wait((MOTION.quick + 230) * f, my);
        return;
      }
      case 'fruit': {
        // v0.6 Fruit card: the card lifts and flies to the tile, the tile swells like a pod, then
        // bursts (a spore puff, a thud, "Fruited!"); the cut that follows is its own steps.
        // The opponent's version is calmer: no banner, a caption instead.
        const mo = momentOf(step);
        const b = mo.budget;
        const mine = step.player === HUMAN;
        const tileEl = board.tile(step.target);
        // Mine flies from my hand. Theirs has the same body as their throw: the Bomb turns face up on
        // their seat, holds a beat and arcs down onto the tile at card-to-tile size. (It used to fly
        // from their score pill, which the product header hides: a 0x0 box blew the card up ~37x.)
        const seat = mine ? null : oppSeat();
        // land on the hex itself (the tile's group can include art spilling past it, which made the
        // card grow as it came down): the card settles INTO the hex, smaller than it was on the seat
        const hex = document.querySelector(`#board .hex-cell[data-key="${step.target}"] > path.hex`) ?? tileEl;
        if (seat && hex) {
          const ms = oppThrow(step.card, seat, hex, f, !!app.quickShow, undefined, true);
          await wait(ms, my);
        } else {
          const from = mine ? app.cardRects.get(step.card.id) : undefined;
          const to = hex?.getBoundingClientRect();
          if (from && to && m > 0) {
            // THE REPLAY'S BEAT, IN THE GAME (owner, 2026-11-20: the recorded replay's Bomb "looks good
            // and that could be in the game reused"): the card lands whole on the tile with the strike
            // curve's overshoot, the tile starts answering it at the curve's own `burst` mark, and the
            // card fades out on the curve's `cardOut` instead of vanishing. The beat is a little
            // shorter than the flight + dead-air hold it replaces, so no turn gets longer. Older
            // channels keep their own 380ms beat: they do not read `logic/strike.ts`.
            const beat = IS_FUTA04 ? PINNED.bombBeat : 0;
            flyCard(step.card, from, to, f, undefined, true, beat);
            // The board's pre-burst flinch (`anticipate`, 112ms on a big moment) plays INSIDE the
            // landing, so the burst still goes off on the curve's own `burst` mark rather than
            // `anticipationMs` after it — otherwise the card would be nearly gone before the burst.
            const lead = IS_FUTA04 && mo.first ? mo.budget.anticipationMs * f : 0;
            await wait(Math.max(0, (IS_FUTA04 ? beat * STRIKE_TIMING.burst : 380) * f - lead), my);
          }
        }
        await anticipate(mo, f, my);
        // the card has just flown onto the tile: the strike adds the glow, not a second Bomb card
        if (IS_FUTA04 && !mine && my === app.epoch) showLiveStrike(board.fx, step, (MOTION.move + MOTION.quick) * f, m === 0, { cards: false });
        // THE BURST, AT THE CURVE'S OWN MARK (logic/strike.ts `burst`): the replay's order is card
        // lands → burst → the tile goes, and the burst is what the tile answers. It used to go off
        // after the pod had already finished swelling, so the two never read as one moment. On the
        // strike's channels the glow is on the strike's own clock too — lit by `burst` and gone by
        // `burstEnd`, exactly the replay's window — instead of outliving the card by half a beat.
        // THE TILE BREAKS AS WHAT IT IS (moments/): two thirds of the burst's sparks become
        // the struck tile's own material, thrown when the tile goes; the strike keeps the other third.
        // Never more pieces in all than the sparks alone were.
        const burst = b.particles > 0 ? Math.max(6, Math.round(b.particles / (mine ? 2 : 3))) : 0;
        const pieces = moments.on() ? Math.round(burst * 2 / 3) : 0;
        if (burst - pieces > 0) sparks(step.target, mine ? 'you' : 'bot', 0, f, burst - pieces);
        if (!IS_FUTA04 || mine) flash(step.target, f, false, IS_FUTA04 ? { ms: PINNED.bombBeat * (STRIKE_TIMING.burstEnd - STRIKE_TIMING.burst) * f } : {});
        if (app.settings.sound) sound.from(boardPan(board.boardKeys, step.target), () => sound.fruit(mine));
        {
          const hp = hapticFor('throw', app.settings);
          if (hp && mine) vibrate(true, hp as number | number[]);
        }
        // the pod swells (a plain fade with Reduce motion), then the Bomb lands heavy: the board
        // settles, the light dips, a little dust; the pod holds a beat (the freeze) before it goes.
        anim(tileEl, m === 0 || b.fadeOnly ? [{ opacity: 1 }, { opacity: 0.85 }] : [{ transform: 'scale(1)' }, { transform: `scale(${1 + 0.14 * m})`, offset: 0.7 }, { transform: `scale(${1 + 0.1 * m})` }], { duration: 300 * f, fill: 'forwards', easing: 'ease-out', transformOrigin: 'center' } as KeyframeAnimationOptions);
        await wait(300 * f, my);
        if (IS_FUTA04) {
          heavyImpact('bomb', step.target, 1, f, moments.tint(mine));
          if (!b.fadeOnly) flourish.pressure(step.target, [step.target], false, f);
          await wait(impactPlan('bomb', 1, impactOptions()).hitStopMs * f, my);
        }
        anim(tileEl, m === 0 || b.fadeOnly ? [{ opacity: 0.85 }, { opacity: 0 }] : [{ opacity: 1, transform: `scale(${1 + 0.1 * m})` }, { opacity: 0, transform: `scale(${1 + 0.35 * m})` }], { duration: 260 * f, fill: 'forwards', easing: 'ease-in', transformOrigin: 'center' } as KeyframeAnimationOptions);
        if (my === app.epoch) moments.bombBreak(step.target, mine, pieces, pieces > 0 && !b.fadeOnly);
        if (mine && b.banner) banner(FRUIT.banner, 'big');
        await impact(mo, f, my);
        const cap = captionFor(step, HUMAN);
        if (cap && !(mine && b.banner)) caption(cap, step.target, mine ? 'good' : 'bad');
        await wait(220 * f, my);
        show();
        return;
      }
      case 'discard': {
        // My card flies from my hand. The opponent's card has a body of its own: it turns face up
        // on their seat, holds for a beat and arcs into the Throw pile.
        //
        // THE PILE TOP CHANGES ON ARRIVAL (owner, 2026-10-20: "after throwing card ... it somewhat
        // flashes the previous card again even new card was just placed"). The flight ends with a
        // fade; if the pile only advanced after that fade, the fade uncovered the OLD top for a
        // moment between the card leaving and the pile repainting. So both flights hand the pile
        // over at their landing stop — before the fade — and the same card then fades over itself.
        const cap = captionFor(step, HUMAN);
        if (cap) caption(cap, null, 'info');
        // Exactly once, and idempotent: show()/settleStep writes the same value at the step's end.
        const land = () => {
          if (my !== app.epoch || !app.session) return;
          app.shownDiscard = discardArrival(app.shownDiscard, step.card);
          paintDiscardTop();
        };
        if (step.player === HUMAN) {
          // EVERY human throw gets the boomerang (owner, 2026-10-25): the swipe up, the drop on the
          // pile and the tap on the pile. It replaced the old fly-to-pile for only the swipe, which
          // is why the owner never saw it — he throws with the pile.
          //
          // A committed drag continues from the released ghost's box, never snapping back to the
          // hand for one frame. A pile tap has no release box, so it takes off from the card's hand
          // box: same flourish, different start. The box is consumed with the step.
          let from = app.cardRects.get(step.card.id);
          // a card held back while my move played through leaves the hand now, from where it rests
          if (app.throwHeld?.id === step.card.id) {
            app.throwHeld = null;
            const rest = document.querySelector<HTMLElement>(`#hand [data-card="${step.card.id}"]`);
            if (rest) from = rest.getBoundingClientRect();
          }
          if (app.dragThrowFrom) {
            from = app.dragThrowFrom;
            app.dragThrowFrom = null;
          }
          const flight = IS_FUTA04 ? throwFlight(motionOn()) : 'ordinary';
          let caughtHaptic = false;
          if (from) {
            const to = ($('discard').querySelector<HTMLElement>('.pile-card') ?? $('discard')).getBoundingClientRect();
            // Stereo (ui/stereo.ts): the throw is heard from the Throw pile, from the box just measured.
            const throwPan = panOnScreen(to.left + to.width / 2, innerWidth);
            lastThrowPan = throwPan;
            const source = document.querySelector<HTMLElement>(`#hand [data-card="${step.card.id}"]`);
            if (source) source.style.visibility = 'hidden';
            if (flight === 'boomerang') {
              // Settle over my home: the card visits the board as if it were about to be placed.
              let point = board.screenPoint(board.rootKey(HUMAN));
              if (!point.x && !point.y) {
                const r = $('board-wrap').getBoundingClientRect();
                point = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
              }
              // The flight is the card's own beat (`BOOMERANG.total` = PINNED.boomerang); the STEP
              // waits it out. The boomerang used to total 624 ms at interface speed and this await
              // followed it, so every human throw held the step 634 ms instead of ~406 ms (+228 ms).
              // `max()` is a floor for the flight, never a reason to stretch the beat: the unit test
              // pins the flight inside the wait, and `futa04-motion` measures the step itself.
              // 2026-11-08: the boomerang has its own beat (PINNED.boomerang) and the step waits it out:
              // a throw ends the turn and my own animation never blocks my input (0.8), so the only
              // thing that waits is the opponent's turn. 2026-11-12: the flick is shorter (500 -> 420),
              // so the wait is 420 ms at Normal speed. The pile thuds at the catch.
              const pileEl = $('discard');
              const catchAndThud = () => {
                land();
                thudPile(pileEl, f, motionOn(), INTERFACE_MOTION.easeOpen);
                // my card pats the pile as it is caught (measured 2026-12-02: my own throw was silent)
                if (app.settings.sound) sound.from(throwPan, () => sound.throw(true));
                // 0.85: felt at the catch, in sync with the thud (it used to buzz after the fade).
                const hp = hapticFor('throw', app.settings);
                if (hp) vibrate(true, hp as number | number[]);
                caughtHaptic = true;
              };
              const flightMs = throwBoomerang(step.card, from, point, to, f, catchAndThud, {
                // One throw in five turns a full circle (owner, 2026-11-20). Presentation only and
                // deterministic: the game, the turn and the card decide it, never Math.random.
                spin: app.session
                  ? spinSelected(throwSpinKey(app.session.state.seed, app.session.state.turnNumber, step.card.id))
                  : false,
              });
              await wait(Math.max(PINNED.throw * f, flightMs), my);
            } else if (flight === 'ordinary') {
              flyCard(step.card, from, to, f, () => { land(); if (app.settings.sound) sound.from(throwPan, () => sound.throw(true)); });
              await wait(IS_FUTA04 ? PINNED.throw * f : 320 * f, my);
            } else {
              // Reduce motion / Speed off: no lift, no spin, no flyer — the card is simply on the pile.
              land();
              if (app.settings.sound) sound.from(throwPan, () => sound.throw(true));
              await wait(0, my);
            }
          } else {
            await wait(320 * f, my);
          }
          // The flight is home: let the target settle. The held swell was part of the rect the
          // boomerang just landed on, so releasing it here cannot pull the landing out from under
          // the card.
          releaseThrowSwell();
          if (!caughtHaptic) {
            const hp = hapticFor('throw', app.settings);
            if (hp) vibrate(true, hp as number | number[]);
          }
        } else {
          const seat = oppSeat();
          if (seat) {
            // (no sound as their card turns face up: `rustle` is their DRAW now; the throw sounds on landing)
            const ms = oppThrow(step.card, seat, $('discard').querySelector<HTMLElement>('.pile-card') ?? $('discard'), f, !!app.quickShow, () => {
              land();
              // 0.85: the same pile thud as my catch.
              thudPile($('discard'), f, motionOn() && !app.quickShow, INTERFACE_MOTION.easeOpen);
            });
            await wait(ms, my);
            if (my !== app.epoch) return;
            // Their card lands on the same pile: heard from where my last throw measured it.
            if (app.settings.sound) sound.from(lastThrowPan, () => sound.throw(step.player === HUMAN));
          } else {
            // No flight layer (the material lab): keep the old pile-only beat.
            await wait(app.quickShow ? app.quickShow.show.discard : 320 * f, my);
          }
        }
        show();
        return;
      }
      case 'strangle': {
        const root = board.rootKey(step.loser);
        // Step 4: the Strangle finish (never over 2.0s at Normal): the surrounding tiles pulse
        // inward, a slow beat, then the volcano is smothered by moss while my tree blooms, or my
        // tree withers while the volcano roars. Tap or Skip jumps to the end state.
        const loserEl = board.homeEls[step.loser];
        const winnerEl = board.homeEls[step.loser === HUMAN ? BOT : HUMAN];
        const beats = strangleFinish({ speed: f, reduceMotion: app.settings.reduceMotion }, step.loser === HUMAN ? 'tree' : 'volcano');
        const rc = centerOf(root);
        // My land sets off under the last beat (win-scene/): the closing, the held breath and the home going keep their length.
        const landNext = step.loser !== HUMAN && !!app.session && winScene.on();
        // The room goes quiet while the ring closes, and stays quiet until the win or the loss is heard.
        if (app.settings.sound && beats.length) sound.hush(beats.reduce((n, b) => n + b.ms, 0) + 900 * f);
        if (beats.length && moments.on()) {
          // THE BOARD HOLDS ITS BREATH (moments/closing.ts): the rest of the board dims
          // around the surrounded home and the winner's land pours into it, inside these same beats.
          const winner = step.loser === HUMAN ? BOT : HUMAN;
          const turn = (k: string) => { const p = centerOf(k); return (Math.atan2(p.y - rc.y, p.x - rc.x) + Math.PI * 2.5) % (Math.PI * 2); };
          const ring = board.boardKeys
            .filter((k) => k !== root && hexDistance(parseKey(k), parseKey(root)) === 1 && app.queue.board[k]?.owner === winner)
            .sort((a, b) => turn(a) - turn(b));
          const ms = (...kinds: string[]) => beats.filter((b) => kinds.includes(b.k)).reduce((n, b) => n + b.ms, 0);
          moments.closeIn({
            home: root, byMe: winner === HUMAN, ring, cells: board.boardKeys,
            beats: { pulse: ms('pulse'), hold: ms('hold'), smother: ms('smother', 'wither'), bloom: ms('bloom', 'roar') },
            draw: effectBudget('big', app.settings.effects, app.settings.reduceMotion).particles > 0,
          });
        }
        for (const b of beats) {
          if (b.k === 'pulse') {
            // Juice pass 2, item 1: the surrounding tiles close in one after another (clockwise), inside
            // the same beat, with a rising buzz. It was one pulse of all six at once.
            const around = board.boardKeys.filter((k) => {
              const p = centerOf(k);
              return !!board.tile(k) && k !== root && Math.hypot(p.x - rc.x, p.y - rc.y) <= S * 1.9;
            });
            flourish.closing(root, around, b.ms, Math.max(m, 0.3));
            // one rising tap per closing tile, scheduled on the audio clock across the same beat
            around.forEach((_, i) => sound.closing(i, (i * b.ms * JUICE.closingShare) / Math.max(1, around.length - 1) / 1000));
            {
              const hp = hapticFor('strangle', app.settings);
              if (hp) vibrate(true, hp as number | number[]);
            }
            // (the closing taps above are the sound of this beat; `snap` is the "no" sound)
          } else if (b.k === 'smother' || b.k === 'wither') {
            loserEl?.classList.add('strangled');
            loserEl?.classList.remove('idle', 'danger', 'worried');
            give(boardGive('home', 1, impactOptions()), f);
            if (b.k === 'smother') sound.sigh();
            else sound.grind();
          } else if (b.k === 'bloom' || b.k === 'roar') {
            winnerEl?.classList.add('won');
            if (winnerEl) pulseLandmark(winnerEl, 'tapped');
          }
          await wait(landNext && b.k === 'bloom' ? Math.min(b.ms, FLOOD.underMs * f) : b.ms, my);
        }
        if (!beats.length) loserEl?.classList.add('strangled');
        await impact(momentOf(step), f, my);
        caption(captionFor(step, HUMAN)!, root, step.loser === HUMAN ? 'bad' : 'good');
        if (!landNext) await wait(400 * f, my);
        show();
        return;
      }
      case 'turn': {
        if (!show()) return;
        announceTurn(step.player, step.player === HUMAN && step.final ? 'Your last turn' : undefined);
        // Only the now-active home answers, with one existing heartbeat; the other stays still.
        beatHome(step.player);
        // My turn starts: a soft glow passes over my hand, card by card (logic/turn-glow.ts).
        if (step.player === HUMAN) glowHand(turnGlowMs(f));
        // an empty opponent turn starts at once (its quick beats are in its plan)
        const oppQuick = step.player === BOT && app.session && app.botPlan?.beats.quick && app.botPlan.keys[0] === posKey(app.session.state);
        const quick = oppQuick ? 0 : app.quickShow && step.player === HUMAN ? app.quickShow.show.turn : null;
        if (step.player === HUMAN) app.quickShow = null;
        await wait(quick ?? TURN_HANDOVER_MS * f, my);
        return;
      }
      case 'end': {
        if (!show()) return;
        const won = step.result.winner === HUMAN;
        // the motif: bright on a win, left hanging on a draw, softly falling on a loss
        // SPECIAL: a home surrounded, or a chapter's last level, plays the motif in octaves
        if (won) sound.win(step.result.reason === 'strangle' || (!!app.campaignLevel && app.campaignLevel.number % 10 === 0));
        else if (step.result.winner === null) sound.drawGame();
        else sound.lose();
        {
          const hp = hapticFor(won ? 'win' : 'lose', app.settings);
          if (hp) vibrate(true, hp as number | number[]);
        }
        // THE WINNER'S LAND TAKES THE BOARD (moments/): from the winner's home outward,
        // ring by ring, each of their tiles lifts its own material once. A win's old ring of sparks
        // steps aside for it; a loss, which showed nothing, gets the opponent's land rising.
        const winner = step.result.winner;
        const spend = effectBudget('big', app.settings.effects, app.settings.reduceMotion).particles;
        let taken = false;
        // MY LAND TAKES THE SCREEN (win-scene/): it stands in for the pieces, the rings and
        // the plain wait below. A loss keeps the finish it had.
        const scene = won && app.session && winScene.on()
          ? winScene.play({
            home: board.rootKey(HUMAN),
            mine: new Set(Object.entries(app.session.state.board).filter(([, t]) => t?.owner === HUMAN).map(([key]) => key)),
            keys: board.cellKeys,
            rocks: new Set(board.cellKeys.filter((key) => app.session?.state.terrain[key] === 'rock')),
          })
          : null;
        if (winner !== null && moments.on() && app.session) {
          const homeKey = board.rootKey(winner);
          const home = parseKey(homeKey);
          const land = Object.entries(app.session.state.board)
            .filter(([key, t]) => t?.owner === winner && key !== homeKey)
            // quick rings: the result card follows about 0.8 s after this step starts, and the far tiles
            // must have lifted by then
            .map(([key]) => ({ key, delayMs: (60 + hexDistance(home, parseKey(key)) * 45) * f }));
          taken = moments.finishWave(homeKey, won, land, spend > 0 && !scene);
        }
        if (scene) {
          await Promise.race([wait(scene.ms, my), scene.done]);
          winScene.rest();
          return;
        }
        if (won) {
          // A fuller flourish: soft flashes and a ring of sparks from my root (within the cap).
          // three soft rings, at most 3 a second (photosensitivity)
          for (let i = 0; i < 3; i++) setTimeout(() => flash(board.rootKey(HUMAN), f, false), i * 340 * Math.max(f, 1));
          if (spend && !taken) sparks(board.rootKey(HUMAN), 'you', 300 * f, f * 1.4, spend);
        }
        await wait(800 * f, my);
        return;
      }
      case 'sync': {
        // A settle redraws only when nothing else does at once: the run's closing redraw or a next
        // step that redraws first thing would replace it before it reached the screen
        // (logic/redraw-follows.ts; performance pass, 2026-12-05).
        if (my !== app.epoch) return;
        app.queue.next();
        settleStep(step, true);
        if (!redrawFollows({
          inPump: app.pumping && app.currentStep === step,
          next: app.queue.peek()?.k ?? null,
          pumpWanted: app.pumpWanted,
          liveReveal: app.liveReveal,
          paused: app.paused || !!stallInject,
          instant: timeScale() === 0,
        })) render();
        return;
      }
    }
  }

  /** Overhaul item 14: the tug-of-war bar follows the shown scores (so it moves with the count-up). */
  function setRace(s: readonly [number, number]) {
    const race = $('race');
    const share = raceShare(s[0], s[1]).toFixed(3);
    if (race.style.getPropertyValue('--share') !== share) race.style.setProperty('--share', share);
    race.setAttribute('aria-label', raceWords(s[0], s[1], OPP.Label));
  }

  /** Overhaul item 14: tap a score to see what it is made of (tap again or anywhere to close). */
  function showBreakdown(p: Player) {
    const pop = $('score-pop');
    if (!app.session || (!pop.hidden && pop.dataset.p === String(p))) {
      pop.hidden = true;
      return;
    }
    const b = breakdownOf(app.session.state, p);
    pop.dataset.p = String(p);
    pop.className = `score-pop ${p === HUMAN ? 'you' : 'bot'}`;
    pop.replaceChildren(
      Object.assign(document.createElement('b'), { textContent: p === HUMAN ? 'Your score' : `${OPP.Label} score` }),
      ...b.lines.map((t) => Object.assign(document.createElement('span'), { textContent: t })),
    );
    pop.hidden = false;
    enterSurface(pop);
  }

  /**
   * Part 2: plays one cut from its plan (logic/cut.ts): anticipation, hit-stop with a small local
   * flash and a micro zoom, the vein pulse, the snap and shake, the ripple of dying tiles (moss
   * withers, lava cools and crumbles), the scar, and the payoff. `quiet`: no payoff (Fruit).
   */
  async function playCut(c: CutInput, first: boolean, _chain: number, f: number, my: number, quiet = false) {
    const plan = cutPlan(c, { speed: f, reduceMotion: app.settings.reduceMotion || motion() === 0, effects: app.settings.effects }, first);
    document.documentElement.dataset.cutTier = plan.tier; // (read by the filmstrip tool: where the cut starts)
    const at = (ms: number, fn: () => void) => setTimeout(() => my === app.epoch && fn(), ms);
    const wrap = $('board-wrap');
    const P = board.screenPoint(c.origin);
    const W = wrap.getBoundingClientRect();
    const origin = `${(P.x - W.left).toFixed(0)}px ${(P.y - W.top).toFixed(0)}px`;
    const keys = new Set(c.keys);
    // Juice pass 2, item 4 (OWNER RULE CHANGE 2026-12-01): a Severe-or-bigger cut I make counts its
    // tiles as they fall (−1, −2 ... −N) on its ONE number. It was a single −N shown at the payoff.
    const counted = !quiet && !plan.calm && plan.tier !== 'small' && plan.stages[0]?.name !== 'fade' && app.settings.effects !== 'low';
    // the veins' blur glow draws a black box in Chrome while tiles animate under it; it is also the
    // costliest thing on the board, so it rests during the cut (the next redraw brings it back)
    document.querySelectorAll('svg.board .veins[filter]').forEach((g) => g.removeAttribute('filter'));
    // dim the ambient skin loops for the moment, so the cut reads
    quietAmbient(true);
    if (!quiet) sound.duck(plan.duckMs);
    // the home whose land is torn away feels it, harder for a big cut (homes/)
    if (!plan.calm && plan.stages[0]?.name !== 'fade') { const hurt = c.mine ? HUMAN : BOT; characters.startle(hurt, board.rootKey(hurt), c.origin, Math.min(1.5, 0.8 + 0.1 * c.keys.length), 90 * f); }
    for (const s of plan.stages) {
      switch (s.name) {
        case 'anticipation': {
          // Only Big and Huge lean the camera into the beat; Severe keeps its weight for the impact.
          if (plan.tier === 'big' || plan.tier === 'huge') anim(wrap, [{ scale: '1' }, { scale: '0.99' }, { scale: '1' }], { duration: s.dur + 80 * f, easing: 'ease-in-out', transformOrigin: origin } as KeyframeAnimationOptions);
          // the doomed links brighten and shorten a little toward the cut origin
          const doomed = board.veinsTouching(keys);
          for (const v of doomed) {
            v.classList.add('straining');
            anim(v, [{ opacity: 1, strokeDashoffset: '0' }, { opacity: 1, strokeDashoffset: '0.06' }], { duration: s.dur, easing: EASE.out, fill: 'forwards' });
          }
          if (doomed.length) setTimeout(() => doomed.forEach((v) => v.classList.remove('straining')), s.dur + 60);
          break;
        }
        case 'flash': {
          // the torn edge: the links that snapped. A Severe cut flashes the whole seam, so its
          // weight reads along the cut and not just at one hex.
          const seam = c.keys.filter((key) => hexDistance(parseKey(key), parseKey(c.origin)) === 1);
          const edge = plan.tier === 'severe' ? seam : seam.slice(0, 1);
          at(s.at, () => cutFlash(c.origin, plan.flash.ms, plan.flash.alpha, plan.flash.radius, edge));
          break;
        }
        case 'zoom':
          at(s.at, () => anim(wrap, [{ scale: '1' }, { scale: String(plan.zoom), offset: 0.35 }, { scale: '1' }], { duration: s.dur * 2, easing: EASE.out, transformOrigin: origin } as KeyframeAnimationOptions));
          break;
        case 'pulse':
          at(s.at, () => {
            for (const v of board.veinsTouching(keys)) {
              v.classList.add('snapping');
              anim(v, [{ opacity: 1 }, { opacity: 1, offset: 0.4 }, { opacity: 0.15, offset: 0.7 }, { opacity: 0 }], { duration: s.dur + 200 * f, fill: 'forwards' });
            }
          });
          break;
        case 'snap':
          at(s.at, () => {
            // THE ROOM'S LIGHT takes the cut's own red for one beat, on the same frame as the tear
            // (owner, 2026-11-14). Additional only: the cut's flash, shake and sound are untouched.
            pulseAmbientLight('cut', {
              strength: Math.min(1, 0.3 + c.keys.length * 0.09),
              reduced: app.settings.reduceMotion || motion() === 0,
              quiet: app.settings.effects === 'low',
              speed: f,
            });
            if (app.session) app.surprises.cut(app.session.state, c.keys.length, c.mine);
            if (c.keys.length > 2) app.calm.gust(c.keys[0]!, Math.min(1, 0.3 + c.keys.length * 0.09));
            // one cut family, recognisable at every size; losing tiles uses the duller, lower cutMe
            const cue: 'cutSmall' | 'cutMedium' | 'cutBig' | 'cutHuge' | 'cutMe' = c.mine ? 'cutMe'
              : plan.tier === 'huge' ? 'cutHuge' : plan.tier === 'big' ? 'cutBig' : plan.tier === 'severe' ? 'cutMedium' : 'cutSmall';
            sound[cue]();
            // Juice pass 2, item 5: each further cut of one move shakes a quarter harder (never past the Huge ceiling).
            if (plan.shakePx > 0) anim(wrap, shakeFrames(chainShake(plan.shakePx, _chain, 6)), { duration: MOTION.move * Math.max(f, 0.5), easing: EASE.out });
            // Flourish 2, the blade: the tile that made a Severe-or-bigger cut answers it. A Small cut stays still.
            if (!plan.calm && plan.tier !== 'small' && app.settings.effects !== 'low') flourish.blade(c.origin, f);
            // Severe: the tiles that survive beside the tear flinch toward it and dim a touch.
            if (plan.tier === 'severe' && plan.shakePx > 0) {
              const cutKeys = new Set(c.keys);
              const neighbours = new Set<string>();
              for (const key of c.keys) {
                for (const nb of allNeighbors(parseKey(key))) {
                  const k = coordKey(nb);
                  const tile = app.queue.board[k];
                  if (tile && !tile.root && !cutKeys.has(k)) neighbours.add(k);
                }
              }
              for (const k of neighbours) flinch(k, c.origin, s.dur);
            }
            const hp = plan.haptic && hapticFor(plan.haptic, app.settings);
            if (hp && !quiet) vibrate(true, hp as number | number[]);
          });
          break;
        case 'crumble':
          at(s.at, () => {
            if (!quiet) sound.sad();
          });
          break;
        case 'payoff':
          if (!quiet)
            at(s.at, () => {
              // one floating −N for the whole cut, never a number per tile (never with Reduce motion)
              const major = !plan.calm && (plan.tier === 'big' || plan.tier === 'huge') && app.settings.effects !== 'low';
              // Flourish 4, the stamp: a Big/Huge cut's number lands instead of drifting in.
              // (a 3+ tile cut I make shows its number as the running count below instead)
              if (plan.stages[0]?.name !== 'fade' && !counted) floatText(plan.float, c.origin, c.mine ? 'bad' : 'good', f, true, major);
              // Flourish 3, the surge: the cutter's own network answers a Big/Huge cut with one wave.
              if (major && plan.stages[0]?.name !== 'fade') flourish.surge(c.origin, HUMAN, f);
              if (plan.banner) banner(plan.banner, c.mine ? 'calm' : 'big');
            });
          break;
        default:
          break;
      }
    }
    // the ripple: each tile darkens, flattens to 0.9 on Y, then drops away from the surviving
    // network (a fold along the link for small cuts). Not a random fade, not confetti.
    const fading = plan.stages[0]?.name === 'fade';
    const originPt = centerOf(c.origin);
    // moments: each cut-off tile lets go of its own set's material as it falls, in
    // place of the grey motes (never added to them)
    const broke = !fading && moments.on()
      && moments.cutBreak(c.origin, plan.tiles.map((t) => ({ key: t.key, delayMs: t.at + t.dur * 0.2 })), c.mine, app.settings.effects !== 'low');
    for (const t of plan.tiles) {
      const tileEl = board.tile(t.key);
      const lava = app.queue.board[t.key]?.owner === BOT;
      if (!tileEl) continue;
      const p = centerOf(t.key);
      const len = Math.hypot(p.x - originPt.x, p.y - originPt.y) || 1;
      const ax = ((p.x - originPt.x) / len) * 5;
      const ay = ((p.y - originPt.y) / len) * 5;
      const frames: Keyframe[] =
        fading
          ? [{ opacity: 1 }, { opacity: 0 }]
          : plan.tier === 'small'
            ? [{ opacity: 1, transform: 'scale(1, 1)' }, { opacity: 0.85, transform: 'scaleX(1.06) scaleY(0.5)', offset: 0.55 }, { opacity: 0, transform: 'scaleX(1.1) scaleY(0.12)' }]
            : [{ opacity: 1, transform: 'scale(1, 1)' }, { opacity: lava ? 0.85 : 0.8, transform: 'scale(1, 0.9)', offset: 0.4 }, { opacity: 0, transform: `scale(${lava ? 0.85 : 0.86}, 0.64) translate(${ax}px, ${ay + 3}px)` }];
      at(t.at, () => tileEl.classList.add('withering'));
      anim(tileEl, frames, { duration: t.dur, delay: t.at, fill: 'forwards', easing: EASE.out, transformOrigin: 'center' } as KeyframeAnimationOptions);
      if (plan.motes && !broke) drift(t.key, t.at + t.dur * 0.5, f, plan.motes);
    }
    // Flourish 1, the fuse: on a Severe-or-bigger cut I make, the tear runs down the branch a link
    // ahead of each falling tile. My own losses and Small cuts keep their quiet form.
    if (!fading && !plan.calm && plan.tier !== 'small' && app.settings.effects !== 'low') flourish.fuse(c.origin, plan.tiles, f);
    if (counted) {
      const payoffAt = plan.stages.find((s) => s.name === 'payoff')?.at ?? plan.total;
      floatCount(cutCountTicks(plan.tiles), c.origin, 'good', f, payoffAt, plan.tier === 'big' || plan.tier === 'huge', () => my === app.epoch);
    }
    // the chain reaction: as each ring of their tiles starts to fall, one pop a step higher (and a
    // light tick once the cut's own buzz is over); logic/cut.ts decides when, and when not
    if (!quiet) for (const pop of plan.pops) at(pop.at, () => {
      animLog('cascade', { step: pop.step, buzz: pop.buzz });
      sound.cascadePop(pop.step);
      const hp = pop.buzz && hapticFor('cascade', app.settings);
      if (hp) vibrate(true, hp as number);
    });
    // after the wave: a faint scar on the cut edge for ~400ms (not on Futa04 — no leftovers)
    if (plan.scar && !IS_FUTA04) at(Math.max(0, ...plan.tiles.map((t) => t.at + t.dur)), () => scar(c.keys, f));
    await wait(plan.total, my);
    quietAmbient(false);
  }
  function countScores(to: [number, number]) {
    const target: [number, number] = [to[HUMAN], to[BOT]];
    const start: [number, number] = [...app.shownScores];
    if (start[0] === target[0] && start[1] === target[1]) return;
    // Juice pass 2, items 16 / 11 / 19: the lead changing hands. The display rises (taken) or dips
    // (lost), the new leader's home perks up, and taking it buzzes once (Effects High only).
    // juice-plus 13: the number that takes the lead pops as its count lands
    let leadPop: 'score-you' | 'score-bot' | null = null;
    if (IS_FUTA04 && app.session && app.session.state.phase !== 'GAME_OVER') {
      const lead = leadChange(start, target);
      if (juicePlusOn() && motion() !== 0 && !app.settings.reduceMotion) leadPop = leadPopTarget(lead ?? null, start);
      if (lead) {
        flourish.lead(lead, timeScale());
        flourish.homePerk(board.homeEls[lead === 'taken' ? HUMAN : BOT], timeScale());
        // the chime is for taking the lead FROM them: the first tile of a match (1-0) is not that
        if (lead === 'taken' && app.settings.sound && start[1] > 0) sound.lead();
        const hp = lead === 'taken' && hapticFor('leadTaken', app.settings);
        if (hp) vibrate(true, hp as number | number[]);
      }
    }
    const t0 = performance.now();
    const dur = SCORE_BEAT.countMs * Math.max(timeScale(), 0.3);
    app.scoreUnsub?.();
    app.scoreUnsub = scheduler.subscribe(({ now }) => {
      const k = scoreProgress((now - t0) / dur);
      app.shownScores = [Math.round(start[0] + (target[0] - start[0]) * k), Math.round(start[1] + (target[1] - start[1]) * k)];
      $('score-you').textContent = String(app.shownScores[0]);
      $('score-bot').textContent = String(app.shownScores[1]);
      setRace(app.shownScores);
      if (k >= 1) {
        app.scoreUnsub?.();
        app.scoreUnsub = null;
      }
    });
    // The digits have arrived: one small click on the number that changed, not a bounce. It starts
    // `popLead` BEFORE the count lands, so the click is the number snapping into place rather than a
    // second event after the count has already stopped (2026-11-20). It also rises a hair: transform
    // only, on the compositor, and no extra time.
    const pop: Keyframe[] = [
      { transform: 'translateY(0) scale(1)' },
      { transform: `translateY(-${SCORE_BEAT.popRisePx}px) scale(${SCORE_BEAT.popScale})`, offset: 0.55 },
      { transform: 'translateY(0) scale(1)' },
    ];
    const popDelay = scorePopDelay(dur);
    // juice-plus 13: the number that takes the lead snaps in with the bigger lead pop instead
    const click = (id: 'score-you' | 'score-bot') => anim($(id), id === leadPop ? leadPopFrames() : pop, { duration: id === leadPop ? LEAD_POP.ms : SCORE_BEAT.popMs, delay: popDelay, easing: EASE.settle });
    if (target[0] !== start[0]) click('score-you');
    if (target[1] !== start[1]) click('score-bot');
  }
  return {
    armRevealWatchdog, disarmRevealWatchdog, injectStall, playStep, setRace, showBreakdown, countScores,
  };
}
