// The tutorial: the free-play bulb nudge, its timers and lock, the tutorial gate (blocked taps, the
// tap-anywhere advance), entering and leaving it, entering the campaign and asking where to start,
// completing it, the curtain between chapters, advancing / rewinding / seeking steps, the assisted
// Bloom, the look-tap and idle arms, and what happens after a tutorial move. Moved out of main.ts
// unchanged and mounted where it used to run. `app` carries main.ts's functions and getters
// (setters where these write) for its live state; nothing here keeps a copy.
import { lessonBack } from './lesson-back.js';
import type { BotLevel } from '../../../src/bots/levels.js';
import type { CampaignLevel, CampaignProgress } from '../../../src/campaign/index.js';
import type { Action, Player, State } from '../../../src/engine/index.js';
import type { Advice } from '../../../src/playtest/coach.js';
import { CAMPAIGN } from '../../../src/strings.js';
import { FEATURES } from '../channel.js';
import { campaignEntry } from '../logic/campaign.js';
import type { DifficultyId } from '../logic/difficulty.js';
import { EMPTY_SEL, moveButtons } from '../logic/interaction.js';
import { SAVE_KEY } from '../logic/persist.js';
import type { Loaded } from '../logic/persist.js';
import type { Played, Session } from '../logic/session.js';
import type { TipId as FirstTip } from '../logic/tips.js';
import { allowedSelectorsForLesson, GATE_MENU_SELECTORS, GATE_SHEET_SELECTORS, GATE_WINDOW_SELECTORS } from '../logic/tutorial-gate.js';
import type { TutorialGate } from '../logic/tutorial-gate.js';
import { nextTutorialChapter, previousTutorialChapter, TUTORIAL_CHAPTER_COUNT, tutorialAccepts, tutorialChapter, tutorialFeedback, tutorialLesson, tutorialLessons, tutorialStateAt, tutorialTrackFor } from '../logic/tutorial-script.js';
import type { GlassSurface } from '../player/glass-surface.js';
import { $, BOT, freshCoach, HUMAN, store } from './shared.js';
import type { CoachProgress } from './shared.js';

/** Praise only on a few milestones — not every guided step. */
const TUTORIAL_PRAISE_IDS = new Set([
  'grow', 'bloom-set', 'cut', 'bomb', 'win-place', 'discard-bloom',
]);

export type TutorialHooks = {
  readonly afterPlay: (p: Played, by: Player, advice: Advice | null) => void;
  readonly announceTurn: (player: Player, label?: string, soundDelay?: number) => void;
  readonly beginBloomKind: (kind: string, cardId?: number | null) => boolean;
  readonly beginSession: (state: State, c: CoachProgress | null, log?: readonly Action[], base?: State | null, holdForRitual?: boolean) => void;
  bloomMenu: boolean;
  readonly busy: () => boolean;
  campaignAsk: { next: CampaignLevel; saved: CampaignLevel } | null;
  campaignLevel: CampaignLevel | null;
  readonly campaignProgress: CampaignProgress;
  campaignReplay: boolean;
  readonly campaignResume: () => { level: CampaignLevel; saved: Loaded<CoachProgress>; } | null;
  coach: CoachProgress;
  readonly epoch: number;
  gameDifficulty: DifficultyId | null;
  gameLevel: BotLevel;
  readonly glassSurface: GlassSurface | null;
  readonly idle: () => Promise<void>;
  log: string[];
  readonly myTurn: () => boolean;
  readonly openSheet: HTMLElement | null;
  readonly releaseThrowSwell: () => void;
  readonly render: () => void;
  readonly save: () => boolean | undefined;
  session: Session | null;
  readonly sheet: (id: string | null) => void;
  readonly showScreen: (name: "menu" | "levels" | "campaign" | "game") => void;
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly startCampaignLevel: (level: CampaignLevel) => void;
  readonly timeScale: () => number;
  tipOpen: FirstTip | null;
  tutorialDisplayKey: string;
  readonly tutorialFreePlayActive: () => boolean;
  readonly tutorialGate: TutorialGate | null;
  tutorialLookTapCleanup: (() => void) | null;
  tutorialReplay: boolean;
  tutorialRoutineThrowKey: string;
  tutorialStatus: string | null;
  tutorialTargetSelector: string;
  tutorialTransitionPending: boolean;
  readonly undoMove: () => void;
};

export function mountTutorial(app: TutorialHooks) {
  const {
    afterPlay, announceTurn, beginBloomKind, beginSession, busy, campaignResume, idle, myTurn,
    releaseThrowSwell, render, save, sheet, showScreen, startCampaignLevel, timeScale,
    tutorialFreePlayActive, undoMove,
  } = app;
  // State that only this module uses (it was main.ts's; nothing else read or wrote it).
  /** Free-play Match Intel bulb: idle 6s → blink 3s (separate from LED turn cues). */
  let freePlayBulbIdleTimer = 0;
  let freePlayBulbBlinkTimer = 0;
  let freePlayBulbArmed = false;
  let freePlayBulbBlinking = false;
  let tutorialIdleTimer = 0;
  let tutorialPraiseTimer = 0;

  function clearFreePlayBulbNudge() {
    clearTimeout(freePlayBulbIdleTimer);
    clearTimeout(freePlayBulbBlinkTimer);
    freePlayBulbIdleTimer = 0;
    freePlayBulbBlinkTimer = 0;
    freePlayBulbArmed = false;
    freePlayBulbBlinking = false;
    document.getElementById('futa04-help-button')?.classList.remove('free-play-bulb-blink');
  }

  /** FreeTurn only: after 6s idle, blink the Match Intel bulb for 3s; repeat until a move starts. */
  function syncFreePlayBulbNudge() {
    if (!tutorialFreePlayActive() || !app.session || $('game').hidden) {
      clearFreePlayBulbNudge();
      return;
    }
    const moveActive = document.documentElement.classList.contains('futa04-move-active');
    const waiting = myTurn() && !busy() && !moveActive && app.session.state.phase !== 'GAME_OVER';
    if (!waiting) {
      clearFreePlayBulbNudge();
      return;
    }
    if (freePlayBulbArmed || freePlayBulbBlinking) return;
    freePlayBulbArmed = true;
    freePlayBulbIdleTimer = window.setTimeout(() => {
      freePlayBulbArmed = false;
      if (!tutorialFreePlayActive() || !app.session || !myTurn() || busy()) return;
      if (document.documentElement.classList.contains('futa04-move-active')) return;
      const btn = document.getElementById('futa04-help-button');
      if (!btn || btn.hidden) {
        syncFreePlayBulbNudge();
        return;
      }
      freePlayBulbBlinking = true;
      btn.classList.add('free-play-bulb-blink');
      freePlayBulbBlinkTimer = window.setTimeout(() => {
        btn.classList.remove('free-play-bulb-blink');
        freePlayBulbBlinking = false;
        syncFreePlayBulbNudge();
      }, 3000);
    }, 6000);
  }

  /** Bulb tap during free play: stop blink and restart the 6s idle wait (do not open tutorial glass). */
  function noteFreePlayBulbInteraction() {
    if (!tutorialFreePlayActive()) return;
    clearFreePlayBulbNudge();
    syncFreePlayBulbNudge();
  }

  function clearTutorialTimers() {
    app.tutorialRoutineThrowKey = '';
    clearTimeout(tutorialIdleTimer);
    clearTimeout(tutorialPraiseTimer);
    clearFreePlayBulbNudge();
    app.tutorialStatus = null;
    app.tutorialTargetSelector = '';
    app.tutorialLookTapCleanup?.();
    app.tutorialLookTapCleanup = null;
    app.glassSurface?.setIdleHard?.(false);
  }

  function releaseTutorialLock() {
    clearTutorialTimers();
    app.tutorialGate?.clear();
    app.glassSurface?.hide();
    app.tutorialDisplayKey = '';
    app.tutorialTransitionPending = false;
    document.documentElement.classList.remove('futa04-tutorial');
  }

  /** Dead taps stay silent — the gate already swallows them; never flash a "locked" toast. */
  function onTutorialBlocked() {
    /* no-op */
  }

  let lastTapAnywhere = 0;
  /** On an explanation (Next) step, a tap anywhere the step does not use moves on. */
  function tutorialTapAnywhere() {
    const progress = app.coach.tutorial;
    if (!progress || app.openSheet || busy() || app.tutorialTransitionPending) return;
    if (tutorialLesson(progress.chapter, progress.step)?.action !== 'Next') return;
    const now = performance.now();
    if (now - lastTapAnywhere < 350) return;
    lastTapAnywhere = now;
    tutorialNext();
  }

  function syncTutorialGate() {
    if (!app.tutorialGate) return;
    const progress = app.coach.tutorial;
    if (!progress || !app.session) {
      app.tutorialGate.clear();
      return;
    }
    const lesson = tutorialLesson(progress.chapter, progress.step);
    // Free play: no input lock — bulb and board stay fully usable.
    if (lesson?.action === 'FreeTurn') {
      app.tutorialGate.clear();
      return;
    }
    // Pause menu / sheets stay fully usable; menu button stays reachable.
    if (app.openSheet) {
      app.tutorialGate.set({
        selectors: [...GATE_WINDOW_SELECTORS, ...GATE_MENU_SELECTORS, ...GATE_SHEET_SELECTORS],
      }, 'step');
      return;
    }
    if (lesson?.autoDiscard) {
      app.tutorialGate.set(allowedSelectorsForLesson(null, '', 'busy'), 'busy');
      return;
    }
    const lockedBusy = busy() || app.tutorialTransitionPending
      || lesson?.action === 'Opponent'
      || (!!lesson && !myTurn());
    if (lockedBusy) {
      app.tutorialGate.set(allowedSelectorsForLesson(lesson ?? null, '', 'busy'), 'busy');
      app.glassSurface?.hideFocus?.();
      return;
    }
    if (!lesson) {
      app.tutorialGate.set(allowedSelectorsForLesson(null, '', 'busy'), 'busy');
      return;
    }
    const allow = allowedSelectorsForLesson(lesson, app.tutorialTargetSelector, 'step');
    app.tutorialGate.set(allow, 'step');
  }

  function exitTutorial() {
    releaseTutorialLock();
    store.remove(SAVE_KEY);
    app.coach = freshCoach();
    releaseThrowSwell();
    app.session = null;
    showScreen('menu');
    // Drop tutorial query so Back / reload does not re-enter the lock.
    try {
      const url = new URL(location.href);
      if (url.searchParams.has('tutorial') || url.searchParams.has('chapter')) {
        url.searchParams.delete('tutorial');
        url.searchParams.delete('chapter');
        history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
    } catch { /* ignore */ }
  }

  const lessonPages = lessonBack({
    history: window.history, href: () => location.href,
    // on screen: one left by the match menu is still in hand, saved to be continued, and Back must not end it
    running: () => !!app.coach.tutorial && !$('game').hidden,
    onMenu: () => !$('menu').hidden, exit: exitTutorial,
  });

  /** Saves from before the core run / extra lessons split restart their chapter (see continueGame). */
  const TUTORIAL_VERSION = 3 as const;

  function startTutorial(chapter = 0, track = tutorialTrackFor(chapter)) {
    clearTutorialTimers();
    const state = tutorialChapter(chapter);
    app.log = ['A small match, played to learn.'];
    app.gameLevel = 7;
    app.gameDifficulty = null; // the tutorial is its own match, never one of the training tiers
    app.campaignLevel = null; // the guided run is not a campaign level
    app.tutorialReplay = false;
    app.campaignReplay = false;
    app.tipOpen = null;
    beginSession(state, { ...freshCoach(), tutorial: { chapter, step: 0, version: TUTORIAL_VERSION, track } }, [], state);
    save();
    announceTurn(HUMAN);
    syncTutorialGate();
    lessonPages.enter(chapter); // so the browser's Back ends the lesson, not the visit
  }

  /** The full tutorial ('core') — the one guided run the main menu starts from its top. */
  function startTutorialFromMenu() {
    if (!$('menu-continue').hidden && !window.confirm('Start the tutorial? Your saved game will be replaced.')) return;
    startTutorial(0, 'core');
  }

  /**
   * The campaign's ONE entry point — the campaign screen's own leading action, and (owner direction,
   * 2026-10-16) where the guided run now hands the player off. With nothing saved it opens the
   * player's CURRENT level (level 1 for a new player, their own level for one who has progressed).
   * With an unfinished saved match it ASKS first (owner decision, 2026-10-19), naming the level being
   * entered. There is deliberately no second way to start a level.
   */
  function enterCampaign() {
    const entry = campaignEntry(app.campaignProgress, campaignResume()?.level ?? null);
    // No level is left: the chapter list is the only honest destination, and it carries the resume
    // hint and the finished-campaign state the menu cannot show in one line.
    if (entry.kind === 'list') return showScreen('campaign');
    if (entry.kind === 'start') return startCampaignLevel(entry.level);
    // ANY saved match asks first (owner decision, 2026-10-19): the player tapped a level, so the
    // question is about that level — continue it or start it over (or, if the save belongs to a
    // different level, resume that one or start the next). Nothing resumes silently from here.
    return askCampaignStart(entry.next, entry.saved);
  }

  function askCampaignStart(next: CampaignLevel, saved: CampaignLevel) {
    app.campaignAsk = { next, saved };
    // Owner decision (2026-10-19): entering a level with an unfinished save always asks. When the
    // save belongs to THAT level, the two answers are "continue this level" and "start it over";
    // when it belongs to a different level, they are "resume the saved level" and "start this one".
    const sameLevel = saved.id === next.id;
    $('csa-title').textContent = CAMPAIGN.askTitle(saved.number, next.number);
    $('csa-body').textContent = CAMPAIGN.askBody(saved.number, next.number);
    $('csa-resume').textContent = sameLevel ? CAMPAIGN.askContinue(saved.number) : CAMPAIGN.askResume(saved.number);
    $('csa-start').textContent = sameLevel ? CAMPAIGN.askRestart(next.number) : CAMPAIGN.askStart(next.number);
    sheet('sheet-campaign-start');
    // `sheet()` focuses the close control when one exists; here the point of the sheet is the choice,
    // so Resume leads with focus as well as with the primary weight.
    $('csa-resume').focus();
  }

  function completeTutorial() {
    const my = app.epoch;
    releaseTutorialLock();
    app.smartCockpit?.event({ message: 'NICE.', priority: 97, duration: 850, mode: 'green' });
    window.setTimeout(() => { if (my === app.epoch) app.smartCockpit?.event({ message: '点', priority: 98, duration: 650, mode: 'amber' }); }, 900);
    window.setTimeout(() => {
      if (my !== app.epoch) return;
      store.remove(SAVE_KEY);
      app.coach = freshCoach();
      app.tutorialGate?.clear();
      app.glassSurface?.hide();
      // Owner direction (2026-10-16): "after tutorial it takes you to level 1". Finishing the guided
      // run now hands the player to a REAL level through the campaign's own entry point, rather than
      // back to a menu. A player who has already progressed lands on their current level, not on a
      // level they beat long ago. The legacy channels (no campaign) keep the menu they always had.
      if (FEATURES.campaign) return enterCampaign();
      showScreen('menu');
    }, 1750);
  }

  /** The fade through black while the tutorial swaps the board: in, out (ms). */
  const CURTAIN_IN = 160;
  const CURTAIN_OUT = 240;

  /**
   * Runs `swap` (a new chapter or position on the board) behind a short fade through black, so
   * the hand and board never jump. Skipped with Speed off or when the game is not on screen; if
   * the tutorial is left during the fade, nothing is swapped in.
   */
  function tutorialCurtain(swap: () => void) {
    if (timeScale() <= 0 || $('game').hidden) return swap();
    let el = document.getElementById('tutorial-curtain');
    if (!el) {
      el = document.createElement('div');
      el.id = 'tutorial-curtain';
      el.setAttribute('aria-hidden', 'true');
      el.style.setProperty('--curtain-in', `${CURTAIN_IN}ms`);
      el.style.setProperty('--curtain-out', `${CURTAIN_OUT}ms`);
      document.body.append(el);
    }
    const curtain = el;
    const owner = app.coach.tutorial;
    curtain.classList.add('on');
    window.setTimeout(() => {
      if (app.coach.tutorial === owner) swap();
      // two frames: the new board is painted before the curtain starts to lift
      requestAnimationFrame(() => requestAnimationFrame(() => curtain.classList.remove('on')));
    }, CURTAIN_IN);
  }

  /** Next chapter of the track, or the end of the track (null). */
  function advanceTutorialChapter(chapter: number | null, track = 'core') {
    if (chapter === null || chapter >= TUTORIAL_CHAPTER_COUNT) return completeTutorial();
    clearTutorialTimers();
    app.tutorialGate?.set(allowedSelectorsForLesson(null, '', 'busy'), 'busy');
    tutorialCurtain(() => {
      const state = tutorialChapter(chapter);
      app.log = [`Tutorial chapter ${chapter + 1}.`];
      beginSession(state, { ...freshCoach(), tutorial: { chapter, step: 0, version: TUTORIAL_VERSION, track } }, [], state);
      save();
      announceTurn(HUMAN);
      syncTutorialGate();
    });
  }

  /** If the next lesson is Throw but Grow is still open, skip Grow silently. */
  function ensureTutorialThrowPhase() {
    if (!app.session || app.session.state.actor !== HUMAN) return;
    const progress = app.coach.tutorial;
    if (!progress) return;
    const lesson = tutorialLesson(progress.chapter, progress.step);
    if (lesson?.action !== 'Discard') return;
    const run = () => {
      if (!app.session || !app.coach.tutorial || app.session.state.phase !== 'ACT' || app.session.state.actor !== HUMAN) return;
      const end = app.session.legal.find(a => a.t === 'EndAct');
      if (!end) return;
      // The app skips a Grow the lesson has no use for; not a move the player made (see Session.play).
      const played = app.session.play(end, HUMAN, { auto: true });
      if (played) afterPlay(played, HUMAN, null);
    };
    if (busy()) void idle().then(run);
    else run();
  }

  function tutorialAdvanceStep() {
    const progress = app.coach.tutorial;
    if (!progress) return;
    progress.step++;
    app.tutorialDisplayKey = '';
    app.tutorialStatus = null;
    const next = tutorialLesson(progress.chapter, progress.step);
    if (next?.reseat) {
      tutorialCurtain(() => {
        const state = tutorialChapter(progress.chapter, next.reseat);
        beginSession(state, { ...app.coach, tutorial: { ...progress } }, [], state);
        save();
        announceTurn(HUMAN);
      });
      return;
    }
    if (next) {
      if (next.rewind) tutorialRewind(progress.step);
      ensureTutorialThrowPhase();
      armTutorialIdle();
      return;
    }
    app.tutorialStatus = tutorialFeedback('chapter-done');
    app.tutorialTransitionPending = true;
    const my = app.epoch;
    window.setTimeout(() => {
      if (my !== app.epoch) return;
      app.tutorialStatus = null;
      void idle().then(() => { if (my === app.epoch) advanceTutorialChapter(nextTutorialChapter(progress.chapter, progress.track), progress.track); });
    }, 900);
  }

  /**
   * A rewind step: once the last move has finished playing, take it back with Undo (its tiles sink
   * back into the hand). The step stays locked until the rewind is done.
   */
  function tutorialRewind(step: number) {
    const owner = app.coach.tutorial;
    app.tutorialTransitionPending = true;
    const my = app.epoch;
    void idle().then(() => window.setTimeout(() => {
      if (app.coach.tutorial !== owner || owner?.step !== step) return;
      if (my === app.epoch && app.session?.canUndo) undoMove();
      app.tutorialTransitionPending = false;
      app.tutorialDisplayKey = '';
      render();
    }, 500));
  }

  function tutorialNext() {
    const progress = app.coach.tutorial;
    if (!progress) return;
    const lesson = tutorialLesson(progress.chapter, progress.step);
    if (!lesson || lesson.action !== 'Next') return;
    tutorialAdvanceStep();
    render();
  }

  /** Jump to an authored tutorial beat — always rebuilds engine state so Previous can't desync. */
  function tutorialSeek(chapter: number, step: number) {
    clearTutorialTimers();
    app.tutorialDisplayKey = '';
    app.tutorialStatus = null;
    app.tutorialTransitionPending = false;
    const track = app.coach.tutorial?.track;
    tutorialCurtain(() => {
      const state = tutorialStateAt(chapter, step);
      beginSession(state, { ...freshCoach(), tutorial: { chapter, step, version: TUTORIAL_VERSION, ...(track ? { track } : {}) } }, [], state);
      save();
      announceTurn(HUMAN);
      ensureTutorialThrowPhase();
      syncTutorialGate();
    });
  }

  function tutorialPrevious() {
    const progress = app.coach.tutorial;
    if (!progress) return;
    if (progress.step > 0) {
      tutorialSeek(progress.chapter, progress.step - 1);
      return;
    }
    const prev = previousTutorialChapter(progress.chapter, progress.track);
    if (prev !== null) {
      const last = Math.max(0, tutorialLessons(prev).length - 1);
      tutorialSeek(prev, last);
    }
  }

  /** Start the first legal Bloom / Blast recipe (tutorial bypasses the multi-recipe menu). */
  function tutorialAssistBloom(action: 'Bloom' | 'MegaBomb'): boolean {
    if (!app.session) return false;
    if (action === 'Bloom' && app.session.sel.kind?.startsWith('bloom-') && !app.session.sel.kind.startsWith('bloom-mega-')) {
      app.glassSurface?.nudge();
      return true;
    }
    const kinds = moveButtons(app.session.view, app.session.legal, EMPTY_SEL, true);
    if (action === 'MegaBomb') {
      const mega = kinds.find(k => k.kind.startsWith('bloom-mega-'));
      if (!mega) return false;
      app.bloomMenu = false;
      app.session.tapKind(mega.kind);
      app.smartCockpit?.hint('BLAST');
      render();
      return true;
    }
    const bloom = kinds.find(k => k.kind.startsWith('bloom-') && !k.kind.startsWith('bloom-mega-'));
    if (!bloom) return false;
    beginBloomKind(bloom.kind);
    app.smartCockpit?.hint('BLOOM');
    render();
    return true;
  }

  /** Look-and-tap: target tap AND Next both advance; Bloom/Blast on the glow starts the recipe. */
  function armTutorialLookTap(lesson: { action: string }, selector: string) {
    app.tutorialLookTapCleanup?.();
    app.tutorialLookTapCleanup = null;
    if (!selector) return;
    if (lesson.action === 'Next') {
      // Arm immediately — do not wait for the delayed NEXT button. Home / look steps
      // must advance from either tapping the glow target or pressing NEXT.
      const onTap = (event: Event) => {
        const el = event.target as Element | null;
        if (!el || typeof el.closest !== 'function') return;
        if (!el.closest(selector)) return;
        event.preventDefault();
        event.stopPropagation();
        tutorialNext();
      };
      document.addEventListener('click', onTap, true);
      app.tutorialLookTapCleanup = () => document.removeEventListener('click', onTap, true);
      return;
    }
    if (lesson.action === 'Bloom' || lesson.action === 'MegaBomb') {
      const onTap = (event: Event) => {
        const el = event.target as Element | null;
        if (!el || typeof el.closest !== 'function') return;
        // Glow is the bloom control — don't steal taps once painting has started.
        if (app.session?.sel.kind?.startsWith('bloom-')) return;
        if (!el.closest('#smart-bloom-button, #smart-bloom, #moves button[data-kind], #moves .bloom-toggle')) return;
        event.preventDefault();
        event.stopPropagation();
        tutorialAssistBloom(lesson.action as 'Bloom' | 'MegaBomb');
      };
      document.addEventListener('click', onTap, true);
      app.tutorialLookTapCleanup = () => document.removeEventListener('click', onTap, true);
    }
  }

  function armTutorialIdle() {
    clearTimeout(tutorialIdleTimer);
    app.glassSurface?.setIdleHard?.(false);
    if (!app.coach.tutorial) return;
    tutorialIdleTimer = window.setTimeout(() => {
      if (!app.coach.tutorial) return;
      app.glassSurface?.setIdleHard?.(true);
      app.tutorialDisplayKey = '';
      render();
    }, 6000);
  }

  function tutorialAfterPlay(p: Played, by: Player) {
    const progress = app.coach.tutorial;
    if (!progress) return;
    const lesson = tutorialLesson(progress.chapter, progress.step);
    if (!lesson) return;
    if (lesson.action === 'FreeTurn') {
      if (by === HUMAN && (p.after.turnPlayer !== HUMAN || p.after.phase === 'GAME_OVER')) {
        progress.step++;
        app.tutorialTransitionPending = true;
        const my = app.epoch;
        // the free turn is done: on to the rest of the track (the button tour), or the end
        void idle().then(() => { if (my === app.epoch) advanceTutorialChapter(nextTutorialChapter(progress.chapter, progress.track), progress.track); });
      }
      return;
    }
    if (lesson.action === 'Next') return;
    if (lesson.action === 'Opponent') {
      if (by !== BOT || (p.after.actor !== HUMAN && p.after.phase !== 'GAME_OVER')) return;
    } else if (by !== HUMAN || !tutorialAccepts(lesson, p.action, p.before)) return;
    clearTimeout(tutorialIdleTimer);
    const doPraise = TUTORIAL_PRAISE_IDS.has(lesson.id);
    app.tutorialStatus = doPraise ? tutorialFeedback('praise', lesson) : null;
    app.tutorialDisplayKey = '';
    clearTimeout(tutorialPraiseTimer);
    const advance = () => {
      app.tutorialStatus = null;
      tutorialAdvanceStep();
      render();
    };
    if (doPraise) tutorialPraiseTimer = window.setTimeout(advance, 600);
    else advance();
  }
  return {
    clearFreePlayBulbNudge, syncFreePlayBulbNudge, noteFreePlayBulbInteraction, releaseTutorialLock,
    onTutorialBlocked, tutorialTapAnywhere, syncTutorialGate, exitTutorial, lessonPages, TUTORIAL_VERSION,
    startTutorial, startTutorialFromMenu, enterCampaign, advanceTutorialChapter, tutorialNext,
    tutorialPrevious, tutorialAssistBloom, armTutorialLookTap, armTutorialIdle, tutorialAfterPlay,
  };
}
