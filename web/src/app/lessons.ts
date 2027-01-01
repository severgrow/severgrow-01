// Levels 1-10, the lessons: which lesson is on screen, its stages, plate and answers, the guide and
// the onboarding guide, the HUD, the match intel sheet, the lesson repeat key and the debug notes.
// Moved out of main.ts unchanged and mounted where it used to run, so its listeners and observers are
// added in the same order. `app` carries main.ts's functions and getters (setters where a lesson
// writes) for its live state; nothing here keeps a copy.
import { playtestNote } from '../playtest/note.js';
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import type { CampaignLevel } from '../../../src/campaign/index.js';
import { coordKey } from '../../../src/engine/index.js';
import type { Action, Card, Player, State, View } from '../../../src/engine/index.js';
import type { Advice } from '../../../src/playtest/coach.js';
import { CAMPAIGN, HELP, LESSON, OPP } from '../../../src/strings.js';
import { CHANNEL, FEATURES, IS_FUTA04 } from '../channel.js';
import { tapAnswer } from '../lessons/answer.js';
import { SMALL_HOMES } from '../lessons/authored.js';
import { IDLE_STEPS_MS, createIdleWatch, paceSteps, stagedSteps } from '../lessons/idle.js';
import { skipPlan } from '../logic/emptyturn.js';
import { LESSON_META_KEY, encodeLessonMeta } from '../lessons/lesson-save.js';
import { litTarget, litTargetAndQuiet, tapOf } from '../lessons/lesson-view.js';
import { lessonVoiceFor } from '../lessons/lesson-voice.js';
import { goalReachable, lessonBeat, lessonIsFree, lessonLocked, isTeaching, lessonOffersBloom, lessonSpares, openingDisplay, presentedLessonBeat, revealFor, showsBloomExample, suggestMove } from '../lessons/lessons.js';
import type { Beat, Lesson } from '../lessons/lessons.js';
import { LESSON_MASTERY_KEY, displayTier, encodeMastery, firstOf, firstsKnown, helloSeen, recordFirst, recordHello } from '../lessons/mastery.js';
import type { ActionKind, LessonTier, Mastery, PowerKind } from '../lessons/mastery.js';
import { debugLines, isDebug } from '../logic/debug.js';
import { finalTurns } from '../logic/endgame.js';
import { guideTarget } from '../logic/guide.js';
import { STUCK_MS, hintFor, hintWeight, isRoutineHint } from '../logic/hint.js';
import type { Hint } from '../logic/hint.js';
import type { HintCtx } from '../logic/hint.js';
import { howToReferenceHtml } from '../logic/howto-reference.js';
import { intelTips, nearestRule, ruleCards } from '../logic/intel-guide.js';
import { kindOf, targetHexes } from '../logic/interaction.js';
import { matchIntel, openingPublicDiscard } from '../logic/match-intel.js';
import { EASE, MOTION } from '../logic/motion.js';
import { guideKey, onboardGuide, revealTierFor } from '../logic/onboarding.js';
import { NOTES_KEY, emptyNotes, noteEvent, notesSummary } from '../logic/playnotes.js';
import type { NoteEvent, Notes } from '../logic/playnotes.js';
import { scoreFitKey } from '../logic/score-fit-key.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { throwPileAction } from '../logic/throw-pile.js';
import { say, sayHtml } from '../logic/mouse-words.js';
import { moveCards } from '../names.js';
import { getOnlineSession, isOnlineDuel } from '../online/duel-runtime.js';
import { matchModeWord } from './desk-window.js';
import type { DeskWindow } from './desk-window.js';
import type { GlassSurface, IntelGuide, IntelTabId } from '../player/glass-surface.js';
import { lightLessonRanks } from '../player/lesson-rank-light.js';
import { stagedTakes, sumFor, supervise } from '../first-games/plan.js';
import type { Leave } from '../first-games/plan.js';
import { realWords, stagedWords } from '../first-games/words.js';
import { stagedTurn } from '../lessons/staged.js';
import { sum } from '../logic/tap-why.js';
import type { FirstGames } from '../first-games/mount.js';
import type { BoardView } from '../ui/board.js';
import { setData } from '../ui/dom-update.js';
import { anim, cardFace, suitClass } from '../ui/effects.js';
import { INTERFACE_MOTION, enterSurface } from '../ui/interface-motion.js';
import type { Sound } from '../ui/sound.js';
import { $, HUMAN, store } from './shared.js';
import type { CoachProgress, DrawUi } from './shared.js';
import type { FaceDown } from '../face-down/index.js';
import { rulesFor } from '../logic/match-rules.js';

/**
 * How long a lesson explanation must stay up before a dismissing tap may take it away (owner,
 * 2026-10-21: "make sure the window can't be skipped for 3s — always shows for at least 3s").
 * It applies to DISMISSAL only: a tap on the lit target is a MOVE and still acts on the first tap.
 */
const LESSON_READ_MS = 3000;

export type LessonsHooks = {
  /** Face Down (/test only, web/src/face-down/): null everywhere else. */
  readonly faceDown: FaceDown | null;
  readonly banner: (text: string, tone?: "you" | "bot" | "big" | "calm") => void;
  readonly blitzMatch: boolean;
  /** The bulb that answers on the board (bulb/mount.ts); null where it is not switched on. */
  readonly bulb: import('../bulb/mount.js').Bulb | null;
  readonly board: BoardView;
  readonly busy: () => boolean;
  readonly campaignLevel: CampaignLevel | null;
  /** The desk window (app/desk-window.ts): its small line and its match, painted in the same pass. */
  readonly deskWindow: DeskWindow | null;
  readonly cardPinned: boolean;
  readonly coach: CoachProgress;
  readonly currentAdvice: () => Advice | null;
  readonly currentMatchLabel: () => string;
  draw: DrawUi;
  readonly DRAW0: DrawUi;
  finalShown: boolean;
  readonly fitHudNames: () => void;
  readonly futa04Help: ReturnType<typeof import('../player/help.js').mountHelp> | null;
  readonly gameLevel: BotLevel;
  readonly gameOverDismissed: boolean;
  readonly glassSurface: GlassSurface | null;
  readonly guidanceOff: () => boolean;
  guideGoal: Action | null;
  readonly handSettled: boolean;
  readonly hideOnboardingWindow: () => void;
  readonly hintCtx: (v: View) => HintCtx;
  intelState: State | null;
  lessonAnswerSeq: number;
  lessonAnswerText: string;
  lessonBeatNow: Beat | null;
  readonly lessonBreath: ReturnType<typeof import('../player/lesson-breath.js').mountLessonBreath> | null;
  lessonEscalated: boolean;
  lessonExplainAt: number;
  lessonExplainId: string;
  lessonFloorAcks: number;
  lessonHelloNow: PowerKind | null;
  lessonHelloTimer: number;
  lessonHoldingScore: boolean;
  lessonIdle: boolean;
  lessonIdleStage: 0 | 1 | 2 | 3;
  lessonMastery: Mastery;
  readonly lessonNow: Lesson | null;
  lessonPowerSeen: Set<PowerKind>;
  lessonRepeatOpen: boolean;
  readonly lessonSeen: Set<string>;
  lessonShownKey: string;
  lessonStageUntil: number;
  lessonTierKind: ActionKind | null;
  lessonTierShown: LessonTier;
  lessonWrongInStep: number;
  readonly motionOn: () => boolean;
  readonly myTurn: () => boolean;
  readonly noteFreePlayBulbInteraction: () => void;
  readonly onboardingActive: () => boolean;
  readonly openSheet: HTMLElement | null;
  readonly pregameHold: boolean;
  readonly render: () => void;
  readonly renderHand: (v: View, advice: Advice | null) => (() => void) | null;
  readonly session: Session | null;
  readonly setRace: (s: readonly [number, number]) => void;
  readonly settings: Settings;
  readonly sheet: (id: string | null) => void;
  shownScores: [number, number];
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly sound: Sound;
  readonly startCampaignLevel: (level: CampaignLevel) => void;
  readonly theirHomeState: (v: View, legal: readonly Action[]) => { theirOpen: number; canWinNow: boolean; };
  readonly thinking: boolean;
  readonly timeScale: () => number;
  readonly tutorialFreePlayActive: () => boolean;
  readonly tutorialReplay: boolean;
  readonly watching: { level: Level; pause: number } | null;
};

export function mountLessons(app: LessonsHooks) {
  const {
    banner, board, busy, currentAdvice, currentMatchLabel, guidanceOff, hideOnboardingWindow, motionOn,
    myTurn, noteFreePlayBulbInteraction, onboardingActive, render, renderHand, setRace, sheet, sound,
    startCampaignLevel, theirHomeState, timeScale, tutorialFreePlayActive,
  } = app;
  // State that only this module uses (it was main.ts's; nothing else read or wrote it).
  /** Which side the header capsule last showed (for its cross-fade). */
  let lastTurnKey = '';
  let lessonAnswerTimer = 0;
  /** The staged games' own screen part (first-games/): fetched when the first of them starts. */
  let firstGames: FirstGames | null = null;
  let firstGamesAsked = false;
  /** A sum the display holds after a tap on a tile the card cannot take. */
  let wrongSum: string | null = null;
  let wrongSumTimer = 0;
  /** How long the player's last steps took, ms, and when the one now waiting began (levels 4-10 of the new start). */
  let pace: number[] = [];
  let stepAt = 0;
  /** A staged game's step left to the player first (first-games/plan.ts), and whether a wrong tap has asked for the light. */
  let leave: Leave | null = null;
  let helped = false;
  /** The step the idle count was last started for (history length and phase of my turn). */
  let lessonIdleStep = '';
  let lessonShownBeatId = '';
  let lessonStageTimer = 0;
  /** the final-turns cue plays once, when the endgame shade comes on */
  let finalSoundOn = false;
  /** The score bar's last fitted widths (app/layout.ts, fitHudNames). */
  let lastScoreFit = '';

  /** Acknowledge a tap the reading floor refused: one quiet pulse of the caption, never words. */
  function lessonAckFloor() {
    app.lessonFloorAcks++;
    if (app.settings.reduceMotion) return;
    const plate = document.getElementById('lesson-plate');
    // A pulse on the caption itself: it says the tap landed, and that the sentence is staying. No
    // layout, no new CSS, and reduce-motion opts out.
    plate?.animate?.(
      [{ opacity: 1 }, { opacity: 0.55 }, { opacity: 1 }],
      { duration: 220, easing: 'ease-out' },
    );
  }
  /** Only » is left this Grow and auto-skip is on: autoAdvance ends it without a tap. */
  function lessonEndsByItself(): boolean {
    return !!app.session && app.session.view.phase === 'ACT' && myTurn()
      && skipPlan(app.session.legal, app.session.view.hand.length, app.settings.autoSkip).kind === 'auto';
  }
  const lessonIdleWatch = createIdleWatch((stage) => {
    app.lessonIdleStage = stage;
    app.lessonIdle = stage > 0;
    // Idle can reveal a lesson hint. It never redraws the match behind that hint.
    if (!app.session || document.hidden || $('game').hidden || !lessonActive() || guidanceOff() && !lessonActive()?.script ||
      !myTurn() || busy() || lessonStageActive() || app.lessonBeatNow?.explain || app.lessonRepeatOpen || app.openSheet) return;
    const before = app.lessonBeatNow?.lit;
    renderLessonGuide();
    const after = app.lessonBeatNow?.lit;
    const oldCard = before?.t === 'card' ? before.id : null;
    const newCard = after?.t === 'card' ? after.id : null;
    if (oldCard !== newCard) renderHand(app.session.view, currentAdvice());
  }, globalThis, () => { const l = lessonActive(); return l?.script ? stagedSteps(leave) : l?.quick ? paceSteps(l.level, pace) : IDLE_STEPS_MS; });

  // ---------- levels 1-10: the lessons ----------
  // Levels 1-10 ARE the tutorial (owner, FUTASAKU /3). Each opens from an authored position
  // (lessons/authored.ts), plays a gentle scripted opponent (lessons/opponent.ts) and is guided by
  // beats read from the live game (lessons/lessons.ts). Words go only in the glass window or the
  // LED; the map itself only ever gets a small ring where a tap landed.

  /** The lesson of the match on screen, or null (any other level, mode, the Tutorial, online). */
  function lessonActive(): Lesson | null {
    if (!app.lessonNow || !app.session || !app.campaignLevel || app.campaignLevel.number !== app.lessonNow.level) return null;
    if (app.coach.tutorial || isOnlineDuel() || app.watching) return null;
    return app.lessonNow;
  }

  /**
   * While a lesson's opponent plays, the lesson's live status line ("WAIT") owns the display.
   *
   * A bot move's own play fact (`OPP +3`, `CUT-2`, `+2` for its Bloom) is board feedback, not a
   * second instruction: it used to overwrite the WAIT line, and because the lesson's paint key had
   * not changed it was never put back, so the sign sat silent for the rest of their turn. One steady
   * cue is the rule (the same one the lesson's other action lines follow). The result still speaks:
   * that event is handled by the finish path after `phase === 'GAME_OVER'`, which this excludes.
   */
  function lessonOpponentCueOwnsDisplay(): boolean {
    return isTeaching(lessonActive()) && !!app.session && app.session.state.actor !== HUMAN && app.session.state.phase !== 'GAME_OVER';
  }

  /** Levels 1-4 never show a Bloom in any form: no button, no glow, no bracket, no gold pile. */
  function bloomsShown(): boolean {
    const l = lessonActive();
    return !l || lessonOffersBloom(l);
  }

  function saveLessonMeta() {
    if (!app.lessonNow) return;
    // A tutorial replay never writes the campaign lesson notes: which explanations the player has
    // already read belongs to the level they are actually working on (owner, 2026-10-24).
    if (app.tutorialReplay) return;
    store.set(LESSON_META_KEY, encodeLessonMeta({ level: app.lessonNow.level, version: app.lessonNow.version, seen: [...app.lessonSeen] }));
  }

  function saveLessonMastery() {
    // A one-time hint is over once shown, in a replayed lesson too (it used to stay lit there until a move).
    app.lessonPowerSeen = new Set(app.lessonMastery.hellos);
    // ...but a replay never touches the saved record the campaign lessons read for their pace.
    if (app.tutorialReplay) return;
    store.set(LESSON_MASTERY_KEY, encodeMastery(app.lessonMastery));
  }

  /** A new level starts with its own runtime state; the learned counts persist across levels. */
  function resetLessonRuntime() {
    app.lessonIdle = false;
    app.lessonIdleStage = 0;
    lessonIdleWatch.stop();
    app.lessonWrongInStep = 0;
    app.lessonEscalated = false;
    app.lessonTierShown = 'silent';
    app.lessonTierKind = null;
    lessonShownBeatId = '';
    app.lessonHelloNow = null;
    clearTimeout(app.lessonHelloTimer);
    app.lessonHelloTimer = 0;
    app.lessonStageUntil = 0;
    clearTimeout(lessonStageTimer);
    lessonStageTimer = 0;
  }

  /** ~1.2 s: the level number and name, skippable by a tap; the board is not live yet. */
  function startLessonStage() {
    if (!app.lessonNow || !app.campaignLevel) return;
    app.lessonStageUntil = performance.now() + 1200;
    app.lessonShownKey = '';
    clearTimeout(lessonStageTimer);
    lessonStageTimer = window.setTimeout(() => {
      app.lessonStageUntil = 0;
      lessonStageTimer = 0;
      app.lessonShownKey = '';
      render();
      // The safety net starts when the board becomes live, not during the intro.
      lessonArmIdle();
    }, 1200);
    render();
  }

  function lessonStageActive(): boolean {
    return !!app.lessonNow && performance.now() < app.lessonStageUntil;
  }

  function skipLessonStage(): boolean {
    if (!lessonStageActive()) return false;
    app.lessonStageUntil = 0;
    clearTimeout(lessonStageTimer);
    lessonStageTimer = 0;
    app.lessonShownKey = '';
    render();
    lessonArmIdle();
    return true;
  }

  /** A Bloom or a Blast is being placed: its tiles are the next touch. */
  function lessonPlacing(): 'bloom' | 'blast' | null {
    if (!app.session) return null;
    const kind = app.session.sel.kind ?? '';
    if (kind.startsWith('bloom-mega')) return 'blast';
    if (kind.startsWith('bloom-') || app.draw.shape.length) return 'bloom';
    return null;
  }

  function lessonCtx() {
    const pending = app.session?.pending;
    // Keep the hello currently on screen visible until the next action, even though it is already
    // remembered; every other render is silent about it.
    const powerSeen = new Set(app.lessonPowerSeen);
    if (app.lessonHelloNow) powerSeen.delete(app.lessonHelloNow);
    return {
      card: app.session?.sel.card ?? null,
      placing: lessonPlacing(),
      laid: app.draw.desk.phase === 'live' ? [app.draw.desk.start] : app.draw.shape,
      throwPending: pending?.t === 'Discard' ? pending.card : null,
      seen: app.lessonSeen as ReadonlySet<string>,
      powerSeen: powerSeen as ReadonlySet<PowerKind>,
      firsts: firstsKnown(app.lessonMastery),
    };
  }

  let lessonRepeat: { text: string; example: 'bloom' | null } | null = null;
  let lessonRepeatCuePending = false;
  let lessonRepeatCueUntil = 0;
  let lessonRepeatCueTimer = 0;

  function paintLessonRepeatCue(key: HTMLElement | null) {
    if (key && lessonRepeatCuePending) {
      lessonRepeatCuePending = false;
      lessonRepeatCueUntil = performance.now() + 2000;
      clearTimeout(lessonRepeatCueTimer);
      lessonRepeatCueTimer = window.setTimeout(() => paintLessonRepeatCue(null), 2000);
    }
    for (const control of [$('tool-undo'), $('tool-replay')]) {
      control.classList.toggle('lesson-replay-nudge', control === key && performance.now() < lessonRepeatCueUntil);
    }
  }

  function resetLessonRepeat() {
    lessonRepeat = null;
    app.lessonRepeatOpen = false;
    lessonRepeatCuePending = false;
    lessonRepeatCueUntil = 0;
    clearTimeout(lessonRepeatCueTimer);
    paintLessonRepeatCue(null);
  }

  function rememberLessonExplanation(id: string) {
    const beat = app.lessonBeatNow;
    if (beat?.id !== id || !beat.explain || !beat.line) return;
    lessonRepeat = {
      text: beat.line,
      example: showsBloomExample(id) ? 'bloom' : null,
    };
    lessonRepeatCuePending = true;
  }

  function canRepeatLesson(): boolean {
    return !!lessonRepeat && !!lessonActive() && !guidanceOff() && !app.openSheet &&
      !busy() && !lessonStageActive() && app.session?.state.phase !== 'GAME_OVER';
  }

  function toggleLessonRepeat() {
    if (!app.lessonRepeatOpen && !canRepeatLesson()) return;
    app.lessonRepeatOpen = !app.lessonRepeatOpen;
    if (app.lessonRepeatOpen) {
      lessonRepeatCueUntil = 0;
      clearTimeout(lessonRepeatCueTimer);
    }
    app.lessonShownKey = '';
    render();
  }

  const LESSON_REPEAT_LABEL = 'Replay lesson instruction';

  /** An explanation was read: it never shows again in this level (kept across a refresh). */
  /** A first-time sentence of the course is said once on this device, whichever game it came up in. */
  function rememberFirst(id: string) {
    const first = firstOf(id);
    if (!first) return;
    app.lessonMastery = recordFirst(app.lessonMastery, first);
    saveLessonMastery();
  }

  function lessonMarkSeen(id: string) {
    if (app.lessonSeen.has(id)) return;
    rememberLessonExplanation(id);
    rememberFirst(id);
    app.lessonSeen.add(id);
    saveLessonMeta();
    app.lessonShownKey = '';
    render();
  }

  /**
   * The same, for the tap that is ALSO the move. The seen set is updated at once (so the game's own
   * render already drops the sentence), but the repaint waits until the gesture has been delivered:
   * a render inside pointerdown would replace the tapped card or pile before the game reads it, and
   * the move would be lost. So: flush on the click that ends this gesture, never before.
   */
  let lessonSeenFlush = 0;
  function lessonMarkSeenAfterTap(id: string) {
    if (!app.lessonSeen.has(id)) {
      rememberLessonExplanation(id);
      rememberFirst(id);
      app.lessonSeen.add(id);
      saveLessonMeta();
    }
    app.lessonShownKey = '';
    if (lessonSeenFlush) return;
    const flush = () => {
      if (!lessonSeenFlush) return;
      window.clearTimeout(lessonSeenFlush);
      lessonSeenFlush = 0;
      document.removeEventListener('pointerup', after, true);
      document.removeEventListener('pointercancel', after, true);
      document.removeEventListener('click', after, true);
      render();
    };
    const after = () => {
      if (!lessonSeenFlush) return;
      // Next task, so the game's own click handler has already run on the node we must not replace.
      window.setTimeout(flush, 0);
    };
    document.addEventListener('pointerup', after, true);
    document.addEventListener('pointercancel', after, true);
    document.addEventListener('click', after, true);
    // A gesture that never ends (a cancelled pointer, a keyboard activation) still closes the box.
    lessonSeenFlush = window.setTimeout(flush, 600);
  }

  /**
   * The safety net: 6 s WHISPER, 12 s GUIDE, 20 s the light guide. Any input resets all three. The
   * watch reports the stage; render turns it into at least that tier for the current move.
   */
  function lessonArmIdle() {
    if (app.lessonIdle) {
      app.lessonIdle = false;
      app.lessonIdleStage = 0;
    }
    if (!lessonActive()) { lessonIdleWatch.stop(); return; }
    lessonIdleWatch.reset();
  }

  /** A second wrong tap on this step raises the tier until the step changes or a move is made. */
  function lessonWrongTap() {
    if (app.session) playtestNote({ what: 'wrong', phase: app.session.state.phase });
    app.lessonWrongInStep++;
    if (app.lessonWrongInStep < 2 || app.lessonEscalated) return;
    app.lessonEscalated = true;
    app.lessonShownKey = '';
    render();
  }

  /** One short answer to a tap: on the display (never in the info box), a ring at the spot. */
  function lessonSay(text: string, x: number | null, y: number | null) {
    app.lessonAnswerSeq++;
    if (x !== null && y !== null && !app.settings.reduceMotion) {
      const ring = document.createElement('div');
      ring.className = 'lesson-tap-ring';
      ring.setAttribute('aria-hidden', 'true');
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      document.body.append(ring);
      window.setTimeout(() => ring.remove(), 650);
    }
    app.lessonAnswerText = text;
    app.lessonShownKey = '';
    clearTimeout(lessonAnswerTimer);
    lessonAnswerTimer = window.setTimeout(() => {
      app.lessonAnswerText = '';
      app.lessonShownKey = '';
      render();
    }, 2200);
    // Priority 40 clears the lesson's quiet mode, so an answer is always read.
    app.smartCockpit?.event({ message: text.toUpperCase(), priority: 40, duration: 1800 });
    render();
  }

  /**
   * Every tap during a lesson is read once, before the game sees it. An explanation moves on with a
   * tap anywhere — and a tap ON the lit thing both reads the sentence and performs the move on the
   * same gesture (owner, 2026-10-20: "the first tap with this window open - if tapped on the
   * highlighted item works first time - no double taps needed"). A tap that cannot do anything gets
   * its answer. In levels 1-3 (locked) a tap that is not the lit one does not reach the game at all;
   * from level 4 on the game takes every legal tap (a different legal move is the player's choice)
   * and only the answer is added.
   */
  let lessonVeto = false;

  /**
   * A tap on an explanation's lit thing that would really do something: the lit target itself or one
   * of its quiet alternatives, and the same answer the game gives on the next tap (no refusal).
   * A home, a rock or the display that is only being explained is not a move: that tap dismisses.
   */
  function lessonTapMoves(beat: Beat, target: Element, e: Event, locked: boolean): boolean {
    if (!app.session) return false;
    const selectors = litTargetAndQuiet(beat.lit, SMALL_HOMES).selectors;
    if (!selectors.length || !target.closest(selectors.join(', '))) return false;
    const pe = e as PointerEvent;
    const keyAt = () => (Number.isFinite(pe.clientX) ? board.keyAtClient(pe.clientX, pe.clientY) : null);
    const tap = tapOf(target as never, keyAt);
    if (tap.t === 'other') return false;
    return tapAnswer(app.session.state, app.session.sel.card, tap, beat.lit, locked, !!lessonPlacing()) === null;
  }

  function lessonDecide(e: Event): boolean {
    const lesson = lessonActive();
    if (!lesson || !app.session || app.openSheet || app.session.state.phase === 'GAME_OVER') return false;
    const target = e.target as Element | null;
    if (!target?.closest?.('#game')) return false;
    // The caption is pointer-events:none, so a tap over it arrives at the board beneath: nothing
    // in the lesson's info box can swallow a tap (there are no buttons in it).
    if (target.closest('#hud, #hud-menu, #futasaku-glass, #gameover, .sheet, #scrim, [data-lesson-repeat]')) return false;
    if (app.lessonRepeatOpen) {
      toggleLessonRepeat();
      return true;
    }
    if (lesson.script) return stagedDecide(e, target);
    const guided = !guidanceOff();
    const beat = app.lessonBeatNow;
    const free = lessonIsFree(lesson) || !isTeaching(lesson);
    const lockedNow = lessonLocked(lesson, app.session.state) && guided;
    if (guided && beat?.explain) {
      // The lit thing is the move: one tap reads the sentence AND plays it. Never the dwell guard
      // here — that guard exists for a tap meant for the move that just happened, and this tap is
      // aimed at the thing the lesson is pointing at now.
      if (lessonTapMoves(beat, target, e, lockedNow)) {
        lessonMarkSeenAfterTap(beat.id);
        return false;
      }
      // A FREE lesson (level 9) is a real game: its one line must never hold a tap. The sentence
      // closes AND the same tap reaches the game, so the first Draw is never swallowed by the box.
      if (free) {
        lessonMarkSeenAfterTap(beat.id);
        return false;
      }
      // THE READING FLOOR (owner, 2026-10-21): the explanation is up for at least 3 s before a
      // DISMISSING tap can take it away. Taps that are not a move are swallowed inside that floor, so
      // a sentence cannot be lost to a stray finger. Deliberately scoped to DISMISSAL only — the lit
      // target above still plays the move on one tap, because the owner also requires that (making
      // the lit thing wait would recreate the "my first tap did nothing" bug). The old floor was
      // 650 ms, which only stopped a tap aimed at the move that had just happened.
      if (performance.now() - app.lessonExplainAt < LESSON_READ_MS) {
        // A refused dismissal must still be ACKNOWLEDGED. A swallowed tap with no feedback is the
        // "my first tap did nothing" smell the owner reported in the same breath, and the random-tap
        // robustness check caught it: the tap changed nothing and said nothing. A single quiet pulse
        // of the caption says "I felt that, the sentence stays a moment" without adding words.
        lessonAckFloor();
        return true;
      }
      lessonMarkSeen(beat.id);
      return true;
    }
    const pe = e as PointerEvent;
    const keyAt = () => (Number.isFinite(pe.clientX) ? board.keyAtClient(pe.clientX, pe.clientY) : null);
    const tap = tapOf(target as never, keyAt);
    const x = Number.isFinite(pe.clientX) && pe.clientX ? pe.clientX : null;
    const y = Number.isFinite(pe.clientY) && pe.clientY ? pe.clientY : null;
    // My own move still settling: the game fast-forwards on a tap, as everywhere. Nothing to answer.
    if (busy() && app.session.state.actor === HUMAN) return false;
    if (!myTurn()) {
      if (tap.t === 'other') return false;
      lessonSay(LESSON.theirTurnNow, x, y);
      return lessonLocked(lesson, app.session.state);
    }
    const locked = lockedNow;
    if (tap.t === 'other') {
      // A control that is not the lit one (Undo, sort, Bloom) does not react in the locked levels.
      if (locked && target.closest('button') && !(beat?.lit.t === 'bloom' && target.closest('#smart-bloom'))) {
        lessonSay(LESSON.tapLit, x, y);
        return true;
      }
      return false;
    }
    // The Throw pile throws the waiting card; with none waiting it would do nothing, so say why.
    const throwsNothing = tap.t === 'discard' && app.session.state.phase === 'DISCARD'
      && !throwPileAction(app.session.state.phase, app.session.pending, app.session.legal);
    let showRanks: (() => void) | undefined;
    const answer = throwsNothing ? LESSON.pickFirst : tapAnswer(
      app.session.state, app.session.sel.card, tap, guided ? beat?.lit ?? null : null, locked, !!lessonPlacing(),
      guided ? (card, key) => {
        if (motionOn() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          showRanks = () => lightLessonRanks(card, key);
        }
      } : undefined,
    );
    if (!answer) return false;
    lessonSay(answer, showRanks ? null : x, showRanks ? null : y);
    lessonWrongTap();
    showRanks?.();
    return locked;
  }
  function lessonCapture(e: Event) {
    if (!lessonActive()) return;
    if (lessonStageActive()) {
      // A tap skips the intro. The pause menu is the one control that must ALSO act on that tap:
      // the tutorial gate keeps it reachable for exactly this reason (leaving a level), and eating
      // the press made it cost two taps. The stage still skips, then the button's own click runs.
      if (e.type === 'pointerdown' && (e.target as Element | null)?.closest?.('#hud-menu')) {
        skipLessonStage();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (e.type === 'pointerdown') {
        lessonVeto = true;
        skipLessonStage();
      } else if (e.type === 'click') {
        lessonVeto = false;
      }
      return;
    }
    lessonArmIdle();
    const stop = () => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };
    if (e.type === 'pointerdown') {
      lessonVeto = lessonDecide(e);
      if (lessonVeto) stop();
      return;
    }
    // A keyboard click has no pointer before it: it is decided on its own.
    if (e.type === 'click' && (e as MouseEvent).detail === 0) {
      if (lessonDecide(e)) stop();
      return;
    }
    if (lessonVeto) stop();
    if (e.type === 'click') lessonVeto = false;
  }
  for (const name of ['pointerdown', 'pointerup', 'click', 'touchend'] as const) {
    document.addEventListener(name, lessonCapture, { capture: true, passive: false });
  }

  /** Mark the last three Draw cards with a steady amber count in lessons. */
  function syncLessonPile(st: State | null) {
    const low = !!st && !!lessonActive() && st.deck.length > 0 && st.deck.length <= 3 && st.phase !== 'GAME_OVER';
    $('deck').classList.toggle('lesson-pile-low', low);
  }

  let lessonPlateTimer = 0;

  /**
   * ONE info box for lessons: a caption floating over the felt. It holds an explanation sentence
   * only — no title, no mission, no buttons. `pointer-events:none` (CSS) lets every tap through.
   */
  function lessonPlate(): HTMLElement {
    let plate = document.getElementById('lesson-plate');
    if (plate) return plate;
    plate = document.createElement('div');
    plate.id = 'lesson-plate';
    plate.hidden = true;
    plate.setAttribute('role', 'status');
    // One box: the sentence, then (on the Bloom lesson only) a small static example inside it.
    plate.innerHTML = '<p class="lesson-copy"></p><div class="lesson-example" hidden aria-hidden="true"></div>';
    document.body.append(plate);
    window.addEventListener('resize', () => placeLessonPlate(), { passive: true });
    return plate;
  }

  /** The owner-approved Bloom example: a set (same number, three suits) and a run (three in order). */
  const BLOOM_EXAMPLE_SET: readonly Card[] = Object.freeze([
    { id: -501, suit: 0, rank: 3 }, { id: -502, suit: 1, rank: 3 }, { id: -503, suit: 2, rank: 3 },
  ]);
  const BLOOM_EXAMPLE_RUN: readonly Card[] = Object.freeze([
    { id: -511, suit: 0, rank: 3 }, { id: -512, suit: 0, rank: 4 }, { id: -513, suit: 0, rank: 5 },
  ]);
  /** The same face the hand draws with, only smaller. No new art. */
  const lessonExampleFace = (c: Card) =>
    `<span class="card lesson-example-card ${suitClass(c)}" aria-hidden="true">${cardFace(c)}</span>`;
  const lessonExampleRow = (cards: readonly Card[], cls: string) =>
    `<span class="lesson-example-row ${cls}">${cards.map(lessonExampleFace).join('')}</span>`;

  /**
   * Put the static example under the sentence — never a second overlay, never an animation. The run
   * row is dropped when the box would grow past a third of the screen, so the map keeps its room.
   */
  function setLessonExample(kind: 'bloom' | null) {
    const plate = lessonPlate();
    const box = plate.querySelector<HTMLElement>('.lesson-example');
    if (!box) return;
    const on = kind === 'bloom';
    box.hidden = !on;
    if (!on) {
      box.replaceChildren();
      delete box.dataset.kind;
      plate.classList.remove('example-tight');
      return;
    }
    if (box.dataset.kind !== 'bloom') {
      box.innerHTML = lessonExampleRow(BLOOM_EXAMPLE_SET, 'lesson-example-set')
        + lessonExampleRow(BLOOM_EXAMPLE_RUN, 'lesson-example-run');
      box.dataset.kind = 'bloom';
    }
    const run = box.querySelector<HTMLElement>('.lesson-example-run');
    if (run) run.hidden = false;
    // Fit decides again on every new beat: placeLessonPlate() calls fitLessonExample().
    plate.classList.remove('example-tight');
    const budget = Math.min(220, Math.round(innerHeight * 0.34));
    if (plate.offsetHeight > budget && run) {
      run.hidden = true; // one compact row still shows the set
      plate.classList.add('example-tight');
    }
  }

  type PlateEl = HTMLElement & {
    _avoid?: readonly string[];
    _lessonBox?: { left: number; right: number; top: number; bottom: number; width: number; height: number };
  };
  type Spot = { l: number; t: number; r: number; b: number };

  /** The plate may use this much room at the viewport's side, and this gap from the header. */
  const PLATE_MARGIN = 8;
  const PLATE_GAP = 6;
  const PLATE_MAX_WIDTH = 420;
  /** Controls the caption must never sit on, whatever the light is doing. */
  const PLATE_KEEP_CLEAR = ['#hud', '#hud-menu', '#hud-window', '#hud-brand', '#deck', '#discard', '#hand', '#smart-led', '#smart-bloom-button', '#moves', '#smart-context', '#dock'] as const;

  function hideLessonPlate() {
    const plate = document.getElementById('lesson-plate') as PlateEl | null;
    if (plate) {
      plate.hidden = true;
      delete plate._lessonBox;
      const example = plate.querySelector<HTMLElement>('.lesson-example');
      if (example) { example.hidden = true; example.replaceChildren(); delete example.dataset.kind; }
      plate.classList.remove('example-tight');
      setLessonRestart(plate, false);
    }
    unwatchPlateSettle();
  }

  /**
   * The camera eases after a beat, so a plate placed on the geometry of that instant can be left
   * beside where the lit thing finally lands. The board's own viewBox is the camera: one observer,
   * debounced, re-places the plate once the camera stops. It never measures per frame (only after a
   * quiet spell), leaves nothing behind when the plate hides, and is the event-driven form of the
   * "correct once the camera has settled" call that has always followed a new sentence.
   */
  let plateWatch: MutationObserver | null = null;
  let plateSettle = 0;
  function watchPlateSettle() {
    const svg = document.getElementById('board');
    if (!svg || plateWatch) return;
    plateWatch = new MutationObserver(() => {
      if (plateSettle) clearTimeout(plateSettle);
      plateSettle = window.setTimeout(() => {
        plateSettle = 0;
        const plate = document.getElementById('lesson-plate');
        if (plate && !(plate as HTMLElement).hidden) placeLessonPlate();
      }, 120);
    });
    plateWatch.observe(svg, { attributes: true, attributeFilter: ['viewBox'] });
  }
  function unwatchPlateSettle() {
    if (plateSettle) clearTimeout(plateSettle);
    plateSettle = 0;
    plateWatch?.disconnect();
    plateWatch = null;
  }

  /** A box for an element that is actually on screen, or null. */
  const plateBox = (el: Element | null): Spot | null => {
    if (!el) return null;
    // A painted tile may overhang its rule cell or carry a temporary SVG effect. The
    // caption follows the fixed hex geometry so those decorative bounds cannot send it
    // to an unrelated part of the screen during Grow and Bloom.
    const target = el.matches('.hex-cell') ? el.querySelector(':scope > path.hex') ?? el : el;
    const r = target.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return null;
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  };
  /** A home is drawn taller than its tile: when it is what the caption points at, its picture is part
   *  of the light, so "This is your home" never lies across the tree it means. At most one tile up. */
  const withHomeArt = (spot: Spot, el: Element | null): Spot => {
    const key = el?.matches('.hex-cell') ? el.getAttribute('data-key') : null;
    const art = key ? document.querySelector(`#board .landmark[data-key="${key}"] .lm-art`)?.getBoundingClientRect() : null;
    if (!art || art.height < 4) return spot;
    return { ...spot, t: Math.min(spot.t, Math.max(art.top, spot.t - (spot.b - spot.t))) };
  };
  const boxesOverlap = (a: Spot, b: Spot) =>
    a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

  /**
   * Put the wide caption in an empty gap: under the header, clear of the hexes and of every cockpit
   * control, and never on the lit thing. Where the map leaves no gap at all (a short phone), take the
   * gap with the fewest hexes under it — still never on the light, a control, or the header.
   *
   * This runs when the words change, on resize and once after the camera settles, never per frame.
   */
  function placeLessonPlate() {
    const plate = document.getElementById('lesson-plate') as PlateEl | null;
    if (!plate || plate.hidden) return;
    const hud = document.querySelector('#game > .hud');
    if (!hud) return;
    const vw = innerWidth;
    const vh = innerHeight;
    const sideLayout = document.documentElement.dataset.layout === 'side';
    // Desktop (owner, 2026-11-11: "make the lesson windows be bigger, adjusting to any screen"): the box
    // and its words grow with the window in the side layout (1x at 1280x800, up to 1.8x); phones keep 1x.
    const scale = sideLayout ? Math.max(1, Math.min(1.8, Math.min(vw / 1280, vh / 800) * 1.25)) : 1;
    plate.style.setProperty('--plate-scale', scale.toFixed(3));
    const width = Math.round(Math.max(0, Math.min(PLATE_MAX_WIDTH * scale, vw - 2 * PLATE_MARGIN)));
    plate.style.width = `${width}px`;
    const h = Math.ceil(plate.offsetHeight);

    const hexes: Spot[] = [];
    for (const el of document.querySelectorAll('#board .hex-cell')) {
      const spot = plateBox(el);
      if (spot) hexes.push(spot);
    }
    const lit: Spot[] = [];
    for (const sel of plate._avoid ?? []) {
      const el = document.querySelector(sel);
      const spot = plateBox(el);
      if (spot) lit.push(withHomeArt(spot, el));
    }
    const controls: Spot[] = [];
    for (const sel of PLATE_KEEP_CLEAR) {
      const spot = plateBox(document.querySelector(sel));
      if (spot) controls.push(spot);
    }
    const dock = plateBox(document.getElementById('dock'));
    const topMin = Math.max(PLATE_MARGIN, Math.round(hud.getBoundingClientRect().bottom + PLATE_GAP));
    const topMax = Math.max(topMin, Math.min(vh - h - PLATE_MARGIN, (dock ? dock.t - PLATE_GAP : vh) - h));
    const xMax = Math.max(PLATE_MARGIN, vw - width - PLATE_MARGIN);
    const centre = Math.round((vw - width) / 2);
    const xs = [...new Set([clamp(centre, PLATE_MARGIN, xMax), PLATE_MARGIN, xMax])];
    // The edges of every box define the only vertical intervals worth testing: the plate either sits
    // above a box or below it, so the candidate tops are exactly those edges (plus the two extremes).
    const ys = new Set<number>([topMin, topMax]);
    for (const spot of [...hexes, ...lit, ...controls]) {
      ys.add(clamp(Math.round(spot.t - h - 2), topMin, topMax));
      ys.add(clamp(Math.round(spot.b + 2), topMin, topMax));
    }
    // Follow the action: a spot's distance from the plate's centre to the nearest lit centre is the
    // preference, with fewer covered hexes and then centred x breaking a near-tie. Hard rules are
    // unchanged (the light and every cockpit control are rejected before this). The side layout
    // (desktop) and a beat with no light keep the old "fewest hexes, then highest" order.
    const followLit = !sideLayout && lit.length > 0;
    const distToLit = (x: number, y: number) => {
      const cx = x + width / 2;
      const cy = y + h / 2;
      let d = Infinity;
      for (const s of lit) d = Math.min(d, Math.hypot(cx - (s.l + s.r) / 2, cy - (s.t + s.b) / 2));
      return d;
    };
    let best: { x: number; y: number; hexes: number; dist: number } | null = null;
    for (const y of ys) {
      for (const x of xs) {
        const r = { l: x, t: y, r: x + width, b: y + h };
        if (lit.some((s) => boxesOverlap(r, s))) continue;
        if (controls.some((s) => boxesOverlap(r, s))) continue;
        const covered = hexes.reduce((n, s) => n + (boxesOverlap(r, s) ? 1 : 0), 0);
        const dx = Math.abs(x + width / 2 - vw / 2);
        const dist = followLit ? distToLit(x, y) : 0;
        if (!best) {
          best = { x, y, hexes: covered, dist };
          continue;
        }
        const better = followLit
          ? dist < best.dist - 0.5
            || (Math.abs(dist - best.dist) <= 0.5
              && (covered < best.hexes || (covered === best.hexes && dx < Math.abs(best.x + width / 2 - vw / 2))))
          : covered < best.hexes
            || (covered === best.hexes && (y < best.y || (y === best.y && dx < Math.abs(best.x + width / 2 - vw / 2))));
        if (better) best = { x, y, hexes: covered, dist };
      }
    }
    // Desktop (owner, 2026-11-11: "Make it centered with the hand and cockpit - the window with
    // lessons. And make it centred vertically as well so it's above the cockpit"): the plate's home is
    // the middle of the cockpit and hand's column, half-way down the free space above the cockpit.
    // It takes that home whenever the search's hard rules allow it there (never over the light or a
    // control, and no more unlit hexes than the search's own best).
    if (sideLayout) {
      const group = ['#futa04-box', '#hand'].map((sel) => plateBox(document.querySelector(sel))).filter((b): b is Spot => !!b);
      if (group.length) {
        const gl = Math.min(...group.map((b) => b.l)), gr = Math.max(...group.map((b) => b.r));
        const cockpitTop = Math.min(...group.map((b) => b.t));
        const hx = clamp(Math.round((gl + gr) / 2 - width / 2), PLATE_MARGIN, xMax);
        const hy = clamp(Math.round(topMin + (cockpitTop - PLATE_GAP - topMin - h) / 2), topMin, Math.max(topMin, cockpitTop - PLATE_GAP - h));
        const r = { l: hx, t: hy, r: hx + width, b: hy + h };
        const covered = hexes.reduce((n, sp) => n + (boxesOverlap(r, sp) ? 1 : 0), 0);
        if (!lit.some((sp) => boxesOverlap(r, sp)) && !controls.some((sp) => boxesOverlap(r, sp)) && (!best || covered <= best.hexes)) {
          best = { x: hx, y: hy, hexes: covered, dist: 0 };
        }
      }
    }
    // No free gap at all: never cover the lit target, even if that means sitting over a control or
    // a few unlit hexes. Above the light first, then below it.
    const fallbackY = (() => {
      if (!lit.length) return topMin;
      const above = Math.min(...lit.map((s) => s.t)) - h - 2;
      const below = Math.max(...lit.map((s) => s.b)) + 2;
      if (above >= topMin && above <= topMax) return above;
      if (below >= topMin && below <= topMax) return below;
      return clamp(above, topMin, topMax);
    })();
    const x = best?.x ?? clamp(centre, PLATE_MARGIN, xMax);
    const y = best?.y ?? fallbackY;
    // A box already on screen that must move (the camera settled, the window was resized) does not
    // jump or slide there: it appears again, faded in, at its new place (owner, 2026-11-23).
    const prev = plate._lessonBox;
    const moved = !!prev && (Math.abs(prev.left - Math.round(x)) > 6 || Math.abs(prev.top - Math.round(y)) > 6);
    plate.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    if (moved) enterSurface(plate, { travel: INTERFACE_MOTION.travel, scale: 1 });
    plate._lessonBox = { left: Math.round(x), top: Math.round(y), right: Math.round(x) + width, bottom: Math.round(y) + h, width, height: h };
    fitLessonExample();
  }

  /**
   * On a tall phone the caption lives in the free gap, never over a hex. The Bloom example is the
   * only thing that can make it too tall, so it gives way: the run row goes first ("if it fits"),
   * then the whole example, and the sentence always stays. Never runs per frame — only when the
   * words change, on resize and once after the camera settles.
   */
  let fittingExample = false;
  function fitLessonExample() {
    if (fittingExample) return;
    const plate = document.getElementById('lesson-plate') as PlateEl | null;
    if (!plate || plate.hidden || !plate._lessonBox || innerHeight < 800) return;
    const example = plate.querySelector<HTMLElement>('.lesson-example');
    if (!example || example.hidden) return;
    const covers = () => {
      const box = plate._lessonBox!;
      const spot: Spot = { l: box.left, t: box.top, r: box.right, b: box.bottom };
      for (const el of document.querySelectorAll('#board .hex-cell')) {
        const hex = plateBox(el);
        if (hex && boxesOverlap(spot, hex)) return true;
      }
      return false;
    };
    if (!covers()) return;
    fittingExample = true;
    try {
      const run = example.querySelector<HTMLElement>('.lesson-example-run');
      if (run && !run.hidden) run.hidden = true;
      placeLessonPlate();
      if (covers()) {
        // No room even for the set: keep the sentence, drop the example's markup entirely, so the
        // box is exactly what it was before this lesson had an example.
        example.hidden = true;
        example.replaceChildren();
        delete example.dataset.kind;
        plate.classList.add('example-tight');
        placeLessonPlate();
      }
    } finally {
      fittingExample = false;
    }
  }

  /**
   * START AGAIN: the one button the box ever holds, and only while the lesson cannot finish (owner,
   * 2026-10-22). It exists in the DOM only then, so the box is otherwise information only.
   */
  function setLessonRestart(plate: HTMLElement, on: boolean) {
    let btn = plate.querySelector<HTMLButtonElement>('.lesson-restart');
    if (!on) { btn?.remove(); return; }
    if (btn) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn primary lesson-restart';
    btn.textContent = LESSON.startAgain;
    btn.addEventListener('click', restartStuckLesson);
    plate.append(btn);
  }

  /** The same level from its opening, in place: no menu, no start sheet. */
  function restartStuckLesson() {
    if (!lessonActive() || !app.campaignLevel) return;
    hideLessonPlate();
    startCampaignLevel(app.campaignLevel);
  }

  /** Put the explanation in the box. `lift` is what the box must never cover (the lit target). */
  function showLessonPlate(text: string, lift: readonly string[], example: 'bloom' | null = null, restart = false) {
    const plate = lessonPlate();
    const wasHidden = plate.hidden;
    const copy = plate.querySelector<HTMLElement>('.lesson-copy');
    const said = say(text);
    const fresh = !copy || copy.textContent !== said;
    plate.hidden = false;
    if (copy && fresh) copy.textContent = said;
    // ONE BEAT WHEN THE WORDS CHANGE (0.8s polish): the caption used to pop into place in one frame
    // while every other surface in the game becomes present. It now rises 4px and fades on the shared
    // arrival — translate + opacity only, so it is compositor work, and its placement (`transform`,
    // written by placeLessonPlate) is a different property and is untouched. The words are legible
    // from the first frame of the fade, so no beat waits on this. Reduce motion: instant.
    if (wasHidden || fresh) enterSurface(plate, { travel: INTERFACE_MOTION.travel, scale: 1 });
    setLessonExample(example);
    setLessonRestart(plate, restart);
    (plate as PlateEl)._avoid = lift;
    placeLessonPlate();
    watchPlateSettle();
    // The camera eases for a moment after a beat. Correct once when it has settled.
    clearTimeout(lessonPlateTimer);
    lessonPlateTimer = window.setTimeout(placeLessonPlate, 400);
  }

  /** Quiet the other Draw pile when a locked lesson is pointing at one specific pile. */
  function publishLessonBeat(beat: Beat | null, locked = false): void {
    app.lessonBeatNow = beat;
    const target = beat?.lit.t;
    setData(document.documentElement, 'lessonDraw',
      locked && app.session?.state.phase === 'DRAW' && (target === 'deck' || target === 'discard') ? target : '');
  }

  /** The first games' screen part (the light, the hand, the words), for the bulb: here now, or once it is fetched. */
  const lessonScreen = (): Promise<FirstGames | null> => (firstGames ? Promise.resolve(firstGames) : fetchFirstGames().then(() => firstGames, () => null));
  /** What the bulb asks a lesson: its level and the move it is about; null in every other match. */
  function lessonForBulb(): { level: number; move: Action | null } | null {
    const lesson = app.session ? lessonActive() : null;
    return lesson && (lesson.script || lesson.quick) ? { level: lesson.level, move: suggestMove(lesson, app.session!.state) } : null;
  }
  /** The bulb's answer went away: the lesson paints its own light again. */
  function lessonRepaint(): void { app.lessonShownKey = ''; if (app.session) render(); }

  let fetchingFirst: Promise<void> | null = null;
  function fetchFirstGames(): Promise<void> {
    if (firstGamesAsked) return fetchingFirst ?? Promise.resolve();
    firstGamesAsked = true;
    return fetchingFirst = import('../first-games/mount.js').then((m) => {
      firstGames = m.mountFirstGames({ game: $('game'), follow: (cut) => app.glassSurface?.follow(cut), lively: () => motionOn() && !app.settings.reduceMotion, knock: () => sound.illegal() });
      app.lessonShownKey = '';
      render();
    }, () => { firstGamesAsked = false; });
  }

  /**
   * A STAGED GAME (levels 1-3 of the new start): no words, no box. The light says where, the hand of dots shows
   * how, the display does the sum or holds the score (docs/game/FIRST-GAMES.md).
   */
  /** The player reads the rules. They stand in the same glass the lesson lights with, so the lesson rests until they close. */
  const reading = (st: State): boolean => app.glassSurface?.mode() === 'intel' && !app.openSheet && !app.pregameHold && st.phase !== 'GAME_OVER';

  function renderStagedGame(lesson: Lesson, st: State): void {
    const glass = app.glassSurface!;
    hideLessonPlate();
    if (!firstGames) return void fetchFirstGames();
    const waiting = !app.handSettled || lessonStageActive();
    const read = reading(st);
    if (app.pregameHold || app.openSheet || st.phase === 'GAME_OVER' || waiting || read) {
      publishLessonBeat(null);
      app.lessonBreath?.clear();
      if (!read) glass.hide();
      firstGames.clear();
      if (!waiting && !app.pregameHold) firstGames.hush();
      app.lessonShownKey = '';
      if (app.lessonHoldingScore) { app.lessonHoldingScore = false; app.smartCockpit?.holdScore?.(false); }
      app.smartCockpit?.quiet?.(waiting);
      app.smartCockpit?.led?.(waiting ? openingDisplay(lesson, st, app.lessonSeen) : null);
      return;
    }
    const mine = st.actor === HUMAN && !busy();
    let beat = lessonBeat(lesson, st, lessonCtx());
    if (beat?.id === 'end' && lessonEndsByItself()) beat = null;
    const stepKey = mine ? `${st.history?.length ?? 0}|${st.phase}|${beat?.id ?? ''}` : '';
    if (stepKey && stepKey !== lessonIdleStep) {
      lessonIdleStep = stepKey;
      const turn = stagedTurn(st, HUMAN);
      leave = beat ? supervise({ level: lesson.level, turn, id: beat.id }) : null;
      helped = false;
      lessonArmIdle();
    }
    if (!mine) lessonIdleStep = '';
    // Left to the player: the lights stay on; first the thing to touch glows, then the dark and the hand show it (or at
    // once after a wrong tap).
    const shown = mine && !!beat && (!leave || helped || app.lessonIdleStage >= 2);
    const glows = shown || (mine && !!beat && app.lessonIdleStage >= 1);
    publishLessonBeat(beat, shown);
    const move = mine ? suggestMove(lesson, st) : null;
    const lit = glows ? litTarget(beat!.lit, SMALL_HOMES) : { selectors: [] as string[], shape: 'none' as const };
    app.lessonBreath?.sync(lit.selectors, lit.shape, lit.selectors.length > 0 && motionOn() && !app.settings.reduceMotion);
    const words = stagedWords(lesson.level, st, mine ? beat?.id ?? null : null, helped || app.lessonIdleStage >= (leave ? 2 : 1));
    firstGames.show({
      beat: shown ? beat : null, move, state: st, level: lesson.level, wake: app.lessonIdleStage,
      light: st.actor !== HUMAN ? 'theirs' : !mine ? 'settle' : shown && lit.selectors.length ? 'mine' : beat ? 'free' : 'settle', ...(words ? { say: words.text } : {}),
    });
    firstGames.words(words);
    // The display: hello until the first card, then a sum while there is one to do, then the score.
    const word = openingDisplay(lesson, st, app.lessonSeen) ?? (mine ? wrongSum ?? sumFor(move, st) : null);
    const key = JSON.stringify(['staged', lesson.level, mine, beat?.id, shown, glows, lit.selectors, word, app.settings.reduceMotion]);
    if (key === app.lessonShownKey) return;
    app.lessonShownKey = key;
    app.smartCockpit?.quiet?.(true);
    if (!word !== app.lessonHoldingScore) { app.lessonHoldingScore = !word; app.smartCockpit?.holdScore?.(!word); }
    if (word) app.smartCockpit?.led?.(word);
    if (!lit.selectors.length) { glass.hide(); return; }
    glass.tutorial('', 0, lit.selectors, {
      shape: lit.shape, lesson: true, inCockpit: true, tier: 'guide', stepKey: `staged:${lesson.level}:${beat!.id}`,
      reduceMotion: app.settings.reduceMotion, arrow: false,
    });
  }

  /** A tap in a staged game: only the lit thing answers. Any other touch shakes its head and is shown the way. */
  function stagedDecide(e: Event, target: Element): boolean {
    // my own move still settling: the game hurries it on, as everywhere
    if (busy() && app.session!.state.actor === HUMAN) return false;
    if (!myTurn() || !firstGames) return true;
    const pe = e as PointerEvent;
    const tap = tapOf(target as never, () => (Number.isFinite(pe.clientX) ? board.keyAtClient(pe.clientX, pe.clientY) : null));
    const beat = app.lessonBeatNow, move = suggestMove(lessonActive()!, app.session!.state);
    if (beat && stagedTakes(beat.lit, tap, app.session!.sel.card)) return false;
    if (tap.t === 'card' && lessonSpares(lessonActive()!, app.session!.state).includes(tap.id)) return false; // any card nothing needs
    // The key is what is lit (it presses the recipe's own hidden button, `data-kind`); its cards do the same (app/input.ts).
    if (beat?.lit.t === 'bloom' && (target.closest('#smart-bloom-button, #moves button[data-kind]') || (tap.t === 'card' && move && 'cards' in move && move.cards.includes(tap.id)))) return false;
    if (tap.t === 'other' && !target.closest('button')) return false;
    // a card held over a tile it cannot take: the display does the sum
    const st = app.session!.state;
    const held = st.hands[0].find((c) => c.id === app.session!.sel.card);
    const tile = tap.t === 'hex' ? st.board[tap.key] : null;
    clearTimeout(wrongSumTimer);
    wrongSum = held && held.suit !== null && tile && !tile.root && held.rank <= tile.strength ? sum(held.rank, tile.strength) : null;
    if (wrongSum) wrongSumTimer = window.setTimeout(() => { wrongSum = null; render(); }, 1800);
    if (app.session) playtestNote({ what: 'wrong', phase: app.session.state.phase });
    firstGames.no(tap.t === 'hex' ? document.querySelector(`#board .hex-cell[data-key="${tap.key}"]`) : target);
    if (leave && !helped) { helped = true; render(); } else if (wrongSum) render();
    return true;
  }

  function renderLessonGuide(): void {
    if (app.bulb?.on()) return; // the bulb's answer is up: the lesson stands still under it
    const lesson = lessonActive()!;
    const st = app.session!.state;
    const level = lesson.level;
    const reveal = revealFor(lesson);
    setData(document.documentElement, 'onboard', String(reveal));
    setData(document.documentElement, 'lesson', String(level));
    const bulb = document.getElementById('futa04-help-button');
    if (bulb) {
      if (reveal === 1 && !app.bulb) bulb.style.setProperty('filter', 'brightness(0.45) saturate(0.6)', 'important');
      else bulb.style.removeProperty('filter');
    }
    syncLessonPile(st);
    if (!app.glassSurface) return;
    if (lesson.script) return renderStagedGame(lesson, st);
    if (lesson.quick) void fetchFirstGames(); else firstGames?.clear();
    // The header stays the menu and the logo; the words are chosen below.
    // `pregameHold`: the Who-starts ceremony owns the screen. A lesson (level 10 onwards, the only
    // levels that have both) must not paint its window or its light over the cards — the send-off
    // comes after the ceremony, when the hold is released and this function is repainted.
    const read = reading(st);
    if (app.pregameHold || guidanceOff() || app.openSheet || st.phase === 'GAME_OVER' || read) {
      publishLessonBeat(null);
      app.lessonBreath?.clear();
      hideLessonPlate();
      app.smartCockpit?.quiet?.(false);
      if (!app.lessonHoldingScore) app.smartCockpit?.led?.(null);
      firstGames?.clear();
      if (!app.pregameHold) firstGames?.hush();
      if (app.lessonShownKey) {
        app.lessonShownKey = '';
        if (!read) app.glassSurface.hide();
      }
      return;
    }
    if (app.lessonRepeatOpen && lessonRepeat) {
      app.lessonBreath?.clear();
      app.glassSurface.hide();
      showLessonPlate(lessonRepeat.text, [], lessonRepeat.example);
      return;
    }
    // The stage intro is a short, quiet beat (~1.2 s, a tap skips it): the board is not live yet and
    // there is no label — the first explanation takes the box.
    if (lessonStageActive()) {
      const stageKey = `stage:${level}`;
      publishLessonBeat(null);
      app.lessonBreath?.clear();
      if (app.lessonShownKey !== stageKey) {
        app.lessonShownKey = stageKey;
        app.glassSurface.hide();
        hideLessonPlate();
        app.smartCockpit?.quiet?.(true);
        if (!app.lessonHoldingScore) app.smartCockpit?.led?.(openingDisplay(lesson, st, app.lessonSeen));
      }
      return;
    }
    // The first light waits for the opening hand to stop moving — never a fixed delay.
    if (!app.handSettled) {
      publishLessonBeat(null);
      app.lessonBreath?.clear();
      hideLessonPlate();
      if (app.lessonShownKey) {
        app.lessonShownKey = '';
        app.glassSurface.hide();
      }
      // Level 1 welcomes from the first frame, while the opening hand is still being dealt.
      const opening = openingDisplay(lesson, st, app.lessonSeen);
      if (opening) { app.smartCockpit?.quiet?.(true); app.smartCockpit?.led?.(opening); }
      return;
    }
    const mine = st.actor === HUMAN && !busy();
    const stuck = mine && !goalReachable(lesson, st);
    let beat: Beat | null = stuck
      ? { id: 'restart', line: LESSON.restartLine, lit: { t: 'none' } }
      : lessonBeat(lesson, st, lessonCtx());
    // Every new step of mine starts its own quiet count: idle time spent watching their turn (or
    // reading the last step) never makes a waiting hint appear at once (owner, 2026-10-24).
    const stepKey = mine ? `${st.history?.length ?? 0}|${st.phase}` : '';
    if (stepKey !== lessonIdleStep && lesson.quick) {
      if (lessonIdleStep) pace = [...pace.slice(-4), performance.now() - stepAt];
      if (stepKey) stepAt = performance.now();
    }
    if (stepKey && stepKey !== lessonIdleStep) { lessonIdleStep = stepKey; lessonArmIdle(); }
    if (!mine) lessonIdleStep = '';
    // A hint that is not the lesson's own step (and every hint on level 10) waits for a quiet moment.
    if (beat?.idleOnly && !app.lessonIdle) beat = null;
    // Nothing is left to do but end the Grow: the game goes on to the Throw by itself (autoAdvance),
    // so » is never lit for the moment before it does (owner, 2026-10-20).
    if (beat?.id === 'end' && lessonEndsByItself()) beat = null;
    if ((beat?.id ?? '') !== lessonShownBeatId) {
      // A new step: the two-wrong-tap escalation belonged to the old one.
      app.lessonWrongInStep = 0;
      app.lessonEscalated = false;
      if (app.lessonHelloNow && beat?.hello !== app.lessonHelloNow) app.lessonHelloNow = null;
      lessonShownBeatId = beat?.id ?? '';
    }
    // A power's hello is a once-ever moment: remember it now, keep it on screen until the move.
    if (beat?.hello && !helloSeen(app.lessonMastery, beat.hello)) {
      app.lessonHelloNow = beat.hello;
      app.lessonMastery = recordHello(app.lessonMastery, beat.hello);
      saveLessonMastery();
      // One short hello, not a second guide: it fades on its own, and is never shown again.
      clearTimeout(app.lessonHelloTimer);
      app.lessonHelloTimer = window.setTimeout(() => {
        app.lessonHelloNow = null;
        app.lessonHelloTimer = 0;
        app.lessonShownKey = '';
        render();
      }, 2600);
    }
    const kind = beat?.kind ?? null;
    let tier: LessonTier = stuck ? 'spotlight'
      : beat?.explain ? 'spotlight'
      : beat?.status ? 'guide'
      : beat?.hello ? 'whisper'
      // The new start's real games: nothing until a pause, then the glow, then the lights go down and the hand shows it.
      : lesson.quick && kind ? (app.lessonEscalated || app.lessonIdleStage >= 2 ? 'guide' : app.lessonIdleStage === 1 ? 'whisper' : 'silent')
      : kind ? displayTier({
        mastery: app.lessonMastery, kind, level: lesson.level, newActions: lesson.newActions,
        safety: app.lessonIdleStage, escalation: app.lessonEscalated,
      })
      : 'silent';
    const shown = presentedLessonBeat(beat, tier);
    // A free lesson's live cue always speaks (see `presentedLessonBeat`). Keep its light at least a
    // whisper, so the thing the cue names is still visibly pointed at; mastery may soften it, never
    // remove it.
    if (shown?.always && tier === 'silent') tier = 'whisper';
    publishLessonBeat(shown, lesson.locked);
    app.lessonTierShown = tier;
    app.lessonTierKind = kind;
    if (beat?.explain && beat.id !== app.lessonExplainId) { app.lessonExplainId = beat.id; app.lessonExplainAt = performance.now(); }
    // The box explains; the display says what to do. They never carry the same words, and the box
    // never holds a title, a mission or a button.
    const voice = lessonVoiceFor({
      beat: shown, answer: app.lessonAnswerText || null, mine, stuck, restartLine: LESSON.restartLine,
    });
    // The one moment that teaches the score: the sign shows the score itself — but only when this
    // beat has no action line. In lessons 1-10 the ACTION always wins the display (owner,
    // 2026-10-20); the score is what is left when there is nothing to do.
    const holdScore = shown?.lit.t === 'score' && !voice.display;
    if (holdScore !== app.lessonHoldingScore) { app.lessonHoldingScore = holdScore; app.smartCockpit?.holdScore?.(holdScore); }
    const lit = shown && mine ? litTarget(shown.lit, SMALL_HOMES) : { selectors: [] as string[], shape: 'none' as const };
    // A real game of the new start: still quiet after the light, and the hand of dots shows the move.
    if (lesson.quick && firstGames) {
      if (shown && mine && lit.selectors.length && (app.lessonIdleStage >= 2 || app.lessonEscalated)) firstGames.show({ beat: shown, move: suggestMove(lesson, st), state: st, level: lesson.level, light: 'hint', wake: Math.max(1, app.lessonIdleStage) });
      else firstGames.clear();
      firstGames.words(!mine ? null : realWords(lesson.level, st)
        // the move is being shown: its reason comes with it, once for each idea (bulb/mount.ts)
        ?? (shown && app.lessonIdleStage >= 2 ? app.bulb?.reason(st, app.session!.view, suggestMove(lesson, st)) ?? null : null));
    }
    // The lit thing keeps breathing for as long as the beat is live: a card, a pile, a key. A hex
    // already breathes on the board and the display is its own light, so neither is doubled.
    app.lessonBreath?.sync(lit.selectors, lit.shape, !!shown && mine && motionOn() && !app.settings.reduceMotion);
    const key = JSON.stringify([
      level, shown?.id, voice.box, voice.display, shown?.lit, app.lessonAnswerText, tier,
      app.lessonHelloNow, holdScore, mine, app.settings.reduceMotion, app.handSettled,
    ]);
    if (key === app.lessonShownKey) return;
    app.lessonShownKey = key;
    // A lesson never lets the cockpit's own one-word step cues (DRAW!/GROW!/THROW!) speak: the
    // display is driven only by the lesson's action lines.
    // A real game of the course gives the display back whenever the lesson has no line for it.
    const speaks = isTeaching(lesson) || (mine && !!shown && !!voice.display);
    app.smartCockpit?.quiet?.(speaks);
    // A wrong-tap answer owns the sign only on MY turn; while they play, the status cue speaks.
    if (!holdScore && !(mine && app.lessonAnswerText)) app.smartCockpit?.led?.(speaks ? voice.display : null);
    if (!shown && !voice.box) {
      publishLessonBeat(null);
      app.lessonBreath?.clear();
      hideLessonPlate();
      app.glassSurface.hide();
      return;
    }
    if (voice.box) showLessonPlate(voice.box, holdScore ? ['#smart-led', ...lit.selectors] : lit.selectors,
      showsBloomExample(shown?.id) ? 'bloom' : null, voice.restart);
    else hideLessonPlate();
    // An explanation with no lit move (the way out of a stuck lesson): the box speaks, the map is
    // not dimmed and there is nothing to point at.
    if (!shown) {
      app.lessonBreath?.clear();
      app.glassSurface.hide();
      return;
    }
    app.glassSurface.tutorial(voice.display ?? '', 0, lit.selectors, {
      shape: lit.shape,
      lesson: true,
      inCockpit: true,
      tier,
      noLight: lit.selectors.length === 0,
      stepKey: `lesson:${level}:${shown.id}`,
      reduceMotion: app.settings.reduceMotion,
      arrow: lit.selectors.length > 0,
    });
  }

  let onboardKey = '';
  function renderOnboardingGuide(v: View) {
    if (lessonActive()) return renderLessonGuide();
    if (app.bulb?.on()) return;
    firstGames?.clear();
    if (!app.bulb?.speaking()) firstGames?.hush();
    // Every other screen keeps its own chrome: the plate never shows outside a lesson.
    hideLessonPlate();
    app.lessonBreath?.clear();
    publishLessonBeat(null);
    app.smartCockpit?.quiet?.(false);
    delete document.documentElement.dataset.lesson;
    syncLessonPile(null);
    if (!app.glassSurface) return;
    if (!onboardingActive()) {
      if (onboardKey) {
        onboardKey = '';
        delete document.documentElement.dataset.onboard;
        hideOnboardingWindow();
      }
      return;
    }
    const level = app.campaignLevel!.number;
    // The interface reveals itself by level; CSS keys off this one attribute.
    document.documentElement.dataset.onboard = String(revealTierFor(level));
    // The old help bulb (Match Intel) is an advanced tool: on the first levels it steps back rather
    // than competing with the lesson. Opacity is animated by the cockpit's own transition, so the
    // quieting is done with a filter — it applies at once and cannot fight that transition.
    const bulb = $('futa04-help-button');
    if (revealTierFor(level) === 1) bulb.style.setProperty('filter', 'brightness(0.45) saturate(0.6)', 'important');
    else bulb.style.removeProperty('filter');

    const st = app.session!.state;
    const picked = app.session!.sel.card !== null || app.session!.sel.kind !== null;
    const guide = app.openSheet || st.phase === 'GAME_OVER' ? null : onboardGuide({
      level,
      turn: st.turnNumber,
      mine: st.actor === HUMAN,
      phase: st.phase,
      picked,
      targetCount: picked ? targetHexes(v, app.session!.legal, app.session!.sel).size : 0,
      availableCount: app.session!.legal.filter((a) => a.t === 'Sprout').length,
      fruitReady: app.session!.legal.some((a) => a.t === 'PlayFruit'),
      bloomReady: document.documentElement.dataset.futa04BloomReady === 'true',
      grew: (st.sproutsThisTurn ?? 0) > 0,
      throwPending: app.session!.pending?.t === 'Discard',
      ...theirHomeState(v, app.session!.legal),
    });
    const key = guideKey(level, st.turnNumber, picked, guide);
    if (key === onboardKey) return;
    onboardKey = key;
    if (!guide) {
      hideOnboardingWindow();
      return;
    }
    const selector = guide.focus === 'deck' ? ['#deck']
      : guide.focus === 'discard' ? ['#discard']
      : guide.focus === 'hand' ? ['#hand']
      : guide.focus === 'their-home' ? ['.lm-volcano']
      : guide.focus === 'end' ? ['#smart-context[data-action="skip"]']
      : [];
    app.glassSurface.tutorial(guide.title, 0, selector, {
      shape: selector.length ? 'pill' : 'none',
      stepKey: key,
      why: guide.line,
      // Where this is in the journey, quietly: "LEVEL 1" above the instruction.
      kicker: CAMPAIGN.levelLabel(level),
      reduceMotion: app.settings.reduceMotion,
      buttons: { previous: false, next: false },
    });
  }

  function updateFuta04Help() {
    const free = tutorialFreePlayActive();
    const unavailable=!app.session || (!!app.coach.tutorial && !free) || !!app.openSheet || (app.session.state.phase==='GAME_OVER'&&!app.gameOverDismissed);
    app.futa04Help?.update({ blocked: IS_FUTA04 ? unavailable : unavailable || busy() || !!app.session?.pending || !!app.draw.shape.length || app.cardPinned });
  }

  function toggleMatchIntel() {
    if (app.blitzMatch) return; // Blitz has no Match Intel (owner, 2026-11-06)
    if (!app.glassSurface || !app.session) return;
    if (app.coach.tutorial && !tutorialFreePlayActive()) return;
    if (tutorialFreePlayActive()) {
      // the free turn's line is always up: the bulb just draws the eye to it
      noteFreePlayBulbInteraction();
      app.glassSurface.nudge();
      return;
    }
    if (app.glassSurface.isOpen()) {
      app.glassSurface.close();
      app.intelState=null;
      noteFreePlayBulbInteraction();
      return;
    }
    openIntel(lastIntelTab());
  }

  /** Match Intel tab labels, kept in src/strings.ts for a one-line rename. */
  const INTEL_TABS = Object.freeze({ now: HELP.nowTab, tips: HELP.tipsTab, rules: HELP.rulesTab });
  /** Match Intel opens on the tab the player used last (owner, 2026-10-24). */
  const INTEL_TAB_KEY = 'severgrow.intel.tab.v1';
  const lastIntelTab = (): IntelTabId => {
    const saved = store.get(INTEL_TAB_KEY);
    return saved === 'rules' || (saved === 'tips' && !app.bulb) ? saved : 'now';
  };

  /** Match Intel's content: the public match record, plus this match's tips and the rule cards. */
  function intelModel(): { data: ReturnType<typeof matchIntel>; guide: IntelGuide } | null {
    if (!app.session) return null;
    const v = app.session.view, state = app.session.state;
    // a move whose result nobody can know yet is never a tip (Face Down)
    const tips = intelTips(v, app.session.legal.filter((a) => !rulesFor(state).reveals(state, a)));
    return {
      data: matchIntel(v, app.session.state.history ?? [], openingPublicDiscard(app.session.state, app.session.base)),
      guide: { tips, rules: ruleCards(app.session.state.config), rule: nearestRule(tips) },
    };
  }

  /** Open the Match Intel glass: Now (the match), Tips (this moment), Rules (the lessons, the full rules). */
  function openIntel(tab: IntelTabId, fullRules = false): void {
    if (!app.glassSurface || !app.session) return;
    const model = intelModel()!;
    app.glassSurface.intel(model.data, { tab, labels: INTEL_TABS, ...(app.bulb ? { tabs: ['now', 'rules'] as const } : {}), howToHtml: sayHtml(howToReferenceHtml(app.session.state.config, CHANNEL !== 'futa05')), guide: model.guide, fullRules,
      onTab: (next) => store.set(INTEL_TAB_KEY, next) });
    app.intelState=app.session.state;
    $('futa04-help-button').setAttribute('aria-expanded','true');
    document.querySelector<HTMLElement>('#futasaku-glass .intel-close')?.focus();
  }

  /** The pause menu's "How to play" opens the same moves reference: Match Intel's Rules tab, full rules unfolded,
   *  where the glass exists, the legacy sheet during a guided tutorial step (the glass is the
   *  tutorial window then) and on channels without the glass. */
  function openHowToReference(): void {
    if (app.coach.tutorial && !tutorialFreePlayActive()) { sheet('sheet-howto'); return; }
    if (!app.session || !app.glassSurface) { sheet('sheet-howto'); return; }
    sheet(null);
    if (app.faceDown?.help()) return;
    openAllRules();
  }

  /** The rules in full: Match Intel's Rules tab. */
  function openAllRules(): void {
    sheet(null);
    openIntel('rules', true);
  }

  /** The coach's arrow: points at the one thing to tap next for the suggested move. */
  function renderGuide(advice: Advice | null) {
    const arrow = $('guide-arrow');
    arrow.hidden = true;
    if (!app.session || !app.guideGoal || !advice || !myTurn() || busy() || app.openSheet) return;
    if (JSON.stringify(advice.action) !== JSON.stringify(app.guideGoal)) {
      app.guideGoal = null;
      return;
    }
    let t = guideTarget(app.session.view, app.session.legal, app.session.sel, app.guideGoal, app.session.pending);
    if (t?.kind === 'preset') {
      // A line or clump: the coach shows its placement on the board, ready to confirm.
      if (IS_FUTA04) app.draw = { ...app.DRAW0 };
      app.session.preset(app.guideGoal);
      render();
      return;
    }
    if (IS_FUTA04 && t?.kind === 'confirm' && app.session.pending?.t === 'Bloom') {
      // Only an explicit demonstrated placement is ready; a bare inspected hex still needs
      // the player to choose the Bloom group before drawing its shape.
      t = app.session.presetMove?.t === 'Bloom'
        ? { kind: 'hex', key: coordKey(app.session.presetMove.hexes[0]!) }
        : { kind: 'kind', move: kindOf(app.session.pending)! };
    } else if (FEATURES.tapAgain && t?.kind === 'confirm' && app.session.pending) {
      const card = moveCards(app.session.pending)[0];
      if (card !== undefined) t = { kind: 'card', id: card };
    }
    if (!t) {
      app.guideGoal = null;
      return;
    }
    let rect: { x: number; y: number } | null = null;
    const above = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + 4 };
    };
    switch (t.kind) {
      case 'card':
        rect = above(document.querySelector(`#hand [data-card="${t.id}"]`));
        break;
      case 'hex':
        rect = board.screenPoint(t.key);
        rect = { x: rect.x, y: rect.y - 6 };
        break;
      case 'confirm':
        rect = above($('confirm-play'));
        break;
      case 'cancel':
        rect = above(document.querySelector('#confirm-cancel:not([hidden]), #moves .cancel') ?? $('confirm-cancel'));
        break;
      case 'deck':
        rect = above($('deck'));
        break;
      case 'discard':
        rect = above($('discard'));
        break;
      case 'end':
        rect = above(document.querySelector('#moves .end'));
        break;
      case 'button':
        rect = above(document.querySelector('#moves .btn.primary'));
        break;
      case 'kind': {
        const el = document.querySelector<HTMLElement>(`#moves [data-kind="${t.move}"]`);
        rect = above(el && el.offsetParent ? el : document.querySelector('#moves .bloom-toggle'));
        break;
      }
    }
    if (!rect) return;
    arrow.hidden = false;
    arrow.dataset.target = t.kind === 'card' ? `card:${t.id}` : t.kind === 'hex' ? `hex:${t.key}` : t.kind === 'kind' ? `kind:${t.move}` : t.kind;
    arrow.style.left = `${rect.x}px`;
    arrow.style.top = `${rect.y}px`;
  }

  /** The hidden ?debug=1 corner: the only place the game's random number shows. */
  const DEBUG = isDebug(location.search);
  // Step 10: local playtest notes (?debug=1 only; kept in this browser, never sent anywhere)
  let notes: Notes = DEBUG ? ((): Notes => {
    try {
      const n = JSON.parse(store.get(NOTES_KEY) ?? '') as Notes;
      return Array.isArray(n?.events) ? n : emptyNotes();
    } catch {
      return emptyNotes();
    }
  })() : emptyNotes();
  let notedPlayer: Player | null = null;
  function note(e: NoteEvent) {
    if (!DEBUG) return;
    notes = noteEvent(notes, e);
    store.set(NOTES_KEY, JSON.stringify(notes));
  }
  if (DEBUG) {
    document.addEventListener(
      'pointerdown',
      (e) => {
        const t = e.target as Element | null;
        const where = t?.closest('#hand') ? 'hand' : t?.closest('#board-wrap') ? 'board' : t?.closest('.piles') ? 'piles' : t?.closest('#moves') ? 'moves' : t?.closest('.dock') ? 'dock' : 'other';
        if (app.session && myTurn()) note({ t: 'input', at: Date.now(), where });
      },
      true,
    );
    const exp = document.createElement('button');
    exp.type = 'button';
    exp.className = 'btn small ghost debug-export';
    exp.textContent = 'Export as JSON';
    exp.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ summary: notesSummary(notes), events: notes.events }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'playtest-notes.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    document.body.append(exp);
  }
  function renderDebug(st: State) {
    if (!DEBUG) return;
    // my turns start and end (for the notes)
    if (st.turnPlayer !== notedPlayer) {
      if (notedPlayer === HUMAN) note({ t: 'turnEnd', at: Date.now() });
      if (st.turnPlayer === HUMAN && st.phase !== 'GAME_OVER') note({ t: 'turnStart', at: Date.now() });
      notedPlayer = st.turnPlayer;
    }
    const el = $('debug-corner');
    el.hidden = false;
    const sm = notesSummary(notes);
    el.textContent = [
      ...debugLines({ seed: st.seed, turnNumber: st.turnNumber, level: app.gameLevel }),
      `my turns ${sm.turns} · ${(sm.avgTurnMs / 1000).toFixed(1)} s each`,
      `undo ${sm.undos} · empty turns ${sm.emptyTurns}`,
      sm.longestPause ? `longest pause ${(sm.longestPause.ms / 1000).toFixed(1)} s (then: ${sm.longestPause.before})` : 'longest pause -',
    ].join('\n');
  }

  function renderHud() {
    if (!app.session) return;
    const st = app.session.state;
    renderDebug(st);
    if (!busy()) app.shownScores = [app.session.view.score, app.session.view.opponentScore];
    if (!busy()) app.smartCockpit?.score(app.session.view.score, app.session.view.opponentScore);
    $('score-you').textContent = String(app.shownScores[0]);
    $('score-bot').textContent = String(app.shownScores[1]);
    const scoreKey = scoreFitKey(app.shownScores, document.documentElement.className);
    if (scoreKey !== lastScoreFit) {
      lastScoreFit = scoreKey;
      app.fitHudNames();
    }
    setRace(app.shownScores);
    const over = st.phase === 'GAME_OVER' && !busy();
    // Overhaul item 15: the final turns: a calm vignette and a softer ambient sound; one short banner
    const ft = finalTurns(app.session.view);
    const finalOn = ft.final && st.phase !== 'GAME_OVER';
    document.documentElement.classList.toggle('final-turns', finalOn);
    sound.setCalm(finalOn);
    if (finalOn && !finalSoundOn && app.settings.sound) sound.finalTurns();
    finalSoundOn = finalOn;
    if (finalOn && !st.deckFinal && !app.finalShown && !busy() && st.actor === HUMAN && ft.banner && ft.reason === 'deck') {
      app.finalShown = true;
      banner(ft.banner, 'calm');
    }
    const turn = $('turn');
    turn.className = `turn ${over ? 'over' : st.turnPlayer === HUMAN ? 'you' : 'bot'}${app.thinking ? ' thinking' : ''}`;
    const turnKey = over ? 'over' : `${st.turnPlayer}`;
    if (turnKey !== lastTurnKey && lastTurnKey !== '' && !app.settings.reduceMotion && app.settings.speed !== 'skip') anim(turn, [{ opacity: 0.25 }, { opacity: 1 }], { duration: MOTION.quick * Math.max(timeScale(), 0.35), easing: EASE.out });
    lastTurnKey = turnKey;
    // Online the duel strip (directly above) already owns the turn word, and there is no bot level:
    // the pill carries the turn clock only — never a "Level N" that does not exist online.
    // Owner's cleanup (2026-10-14): no "N turns left" / "Last turn" words anywhere the player reads
    // (the turn pill here, and the pause sheet that copies this markup). Online the duel lane owns
    // the turn word; offline the pill says whose turn it is, and nothing else. The count was a
    // misleading upper bound (a match can end earlier by KO, an empty deck or a timeout).
    turn.innerHTML = over
      ? '<b>Game over</b>'
      : isOnlineDuel()
        ? ''
        : `<b>${st.turnPlayer === HUMAN ? (app.watching ? `Green turn (Level ${app.watching.level})` : 'Your turn') : `${OPP.Label} turn`}</b><small>${currentMatchLabel()}</small>`;
    // The desk window (desktop): its match and its small line, in the same pass. The score and the
    // turn are the cockpit LED's (its resting face and GROW! / DRAW! / WAIT), not the window's.
    const online = isOnlineDuel();
    app.deskWindow?.paint({
      // (online the board's session is replaced whenever the server's answer is ahead: the same match, so the same window)
      match: getOnlineSession() ?? app.session, over,
      mode: matchModeWord(app.campaignLevel?.number ?? null, online), matchWord: online ? '' : currentMatchLabel(),
      turn: st.turnPlayer === HUMAN ? 'mine' : 'theirs', score: [app.shownScores[0], app.shownScores[1]],
    });
    // The dock's hint line: always there (one fixed row), saying what to do next.
    const hint = dockHint(app.session.view);
    const hintEl = $('hint');
    if (hintEl.dataset.text !== hint.text || hintEl.dataset.arrow !== String(hint.arrow)) {
      hintEl.dataset.text = hint.text;
      hintEl.dataset.arrow = String(hint.arrow);
      // Step 3 item 11: one calm line, no floating triangle
      hintEl.innerHTML = '<span class="hint-text"></span>';
      hintEl.querySelector('.hint-text')!.textContent = say(hint.text);
    }
    updateHintWeight();
  }

  /**
   * Positioning pass: the hint is at full weight for my first 3 turns, then quieter; it comes back
   * at full weight when it says something unusual, or when I've tapped nothing for about 6 s on
   * my turn (I may be stuck).
   */
  let lastInputAt = Date.now();
  let stuckTimer = 0;
  document.addEventListener('pointerdown', () => {
    lastInputAt = Date.now();
    updateHintWeight();
  }, { capture: true, passive: true });
  function updateHintWeight() {
    if (!app.session) return;
    const el = $('hint');
    const text = el.dataset.text ?? '';
    const mine = app.session.state.actor === HUMAN && app.session.state.phase !== 'GAME_OVER';
    const idle = mine ? Date.now() - lastInputAt : 0;
    const w = hintWeight({ myTurns: Math.ceil(app.session.state.turnNumber / 2), idleMs: idle, routine: isRoutineHint(text) });
    el.classList.toggle('quiet', w === 'quiet');
    clearTimeout(stuckTimer);
    if (w === 'quiet' && mine) stuckTimer = window.setTimeout(updateHintWeight, Math.max(50, STUCK_MS - idle + 20));
  }

  /** In the default game (Rot and Knock off) throwing a card ends the turn. */
  const discardEndsTurn = (v: View) => !v.config.rotEnabled && !v.config.knockEnabled && !v.finalTurn;

  /** The dock's one-line hint (overhaul item 13 shortens and sharpens it). */
  function dockHint(v: View): Hint {
    if (!app.session) return { text: '', arrow: null };
    const h = hintFor(app.hintCtx(v));
    if (IS_FUTA04 && app.session.presetMove?.t === 'Bloom') return { text: 'Tap a glowing hex to bloom', arrow: 'up' };
    if (IS_FUTA04 && app.session.sel.card === null && app.session.sel.kind === null && (app.session.pending?.t === 'Bloom' || app.session.pending?.t === 'Sprout')) return { text: 'Pick a card or Bloom', arrow: 'down' };
    // the test copy: no Confirm box; a second tap on the card or the hex places the move
    if (FEATURES.tapAgain && app.session.pending && h.text.startsWith('Confirm,')) return { ...h, text: 'Tap again to place it' };
    return h;
  }
  return {
    resetLessonRepeat, hideLessonPlate, lessonActive, updateFuta04Help, resetLessonRuntime, placeLessonPlate,
    toggleMatchIntel, lessonScreen, lessonForBulb, lessonRepaint, saveLessonMeta, startLessonStage, saveLessonMastery, lessonOpponentCueOwnsDisplay,
    renderHud, lessonStageActive, renderLessonGuide, note, renderOnboardingGuide, renderGuide, intelModel,
    bloomsShown, canRepeatLesson, discardEndsTurn, LESSON_REPEAT_LABEL, lessonCtx, paintLessonRepeatCue,
    openHowToReference, openAllRules, toggleLessonRepeat,
  };
}
