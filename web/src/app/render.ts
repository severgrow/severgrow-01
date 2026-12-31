// Rendering the match: the busy / my-turn / blocking predicates, syncing the session from an online
// duel, the idle hint and the glow, the reveal tile, the turn hand-off cue, the last-turn replay key,
// `render()` itself, and the switches that decide which guidance is on (tutorial free play,
// onboarding, guidance off). Moved out of main.ts unchanged and mounted where it used to run. `app`
// carries main.ts's functions and getters (setters where rendering writes) for its live state;
// nothing here keeps a copy.
import type { Level } from '../../../src/bots/levels.js';
import type { CampaignLevel } from '../../../src/campaign/index.js';
import { allNeighbors, coordKey, homeCoord, isStrangled } from '../../../src/engine/index.js';
import type { Action, Card, State, View } from '../../../src/engine/index.js';
import type { Advice } from '../../../src/playtest/coach.js';
import { OPP } from '../../../src/strings.js';
import type { BlitzPractice } from '../blitz/practice.js';
import { FEATURES, IS_FUTA04 } from '../channel.js';
import { isTeaching } from '../lessons/lessons.js';
import type { Lesson } from '../lessons/lessons.js';
import type { AnimQueue, Step } from '../logic/anim.js';
import { onlyPlacement } from '../logic/draw.js';
import type { Combo, Pt } from '../logic/draw.js';
import { skipPlan } from '../logic/emptyturn.js';
import { targetHexes } from '../logic/interaction.js';
import { idleTarget } from '../logic/juice.js';
import type { Thumb } from '../logic/layout.js';
import type { matchIntel } from '../logic/match-intel.js';
import { ONBOARDING_LEVELS } from '../logic/onboarding.js';
import { playsThrough } from '../logic/play-through.js';
import { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { placedHexKeys } from '../logic/tap-why.js';
import { freeTurnGuide, tutorialLesson } from '../logic/tutorial-script.js';
import { getOnlineSession, isOnlineDuel } from '../online/duel-runtime.js';
import { TURN_REPLAY } from '../online/replay-copy.js';
import type { GlassSurface, IntelGuide } from '../player/glass-surface.js';
import { isStarterRitualPlaying } from '../player/starter-ritual.js';
import type { BoardView } from '../ui/board.js';
import { setData, setStyle } from '../ui/dom-update.js';
import { $, BOT, HUMAN } from './shared.js';
import { rulesFor } from '../logic/match-rules.js';
import type { CoachProgress, DrawUi } from './shared.js';

export type RenderHooks = {
  readonly alignDrawPiles: () => void;
  readonly applyLayout: () => void;
  readonly autoAdvance: () => void;
  readonly blitz: BlitzPractice | null;
  readonly board: BoardView;
  readonly camera: ReturnType<typeof import('../player/camera.js').installCamera> | null;
  readonly campaignLevel: CampaignLevel | null;
  readonly centreSideDock: () => void;
  readonly checkOverlap: (v: View) => void;
  readonly clearFreePlayBulbNudge: () => void;
  readonly coach: CoachProgress;
  readonly currentAdvice: () => Advice | null;
  readonly prefetchAdvice: () => void;
  readonly currentStep: Step | null;
  draw: DrawUi;
  readonly DRAW0: DrawUi;
  readonly drawCombo: () => Combo | null;
  readonly drawHandlers: { down(p: Pt, e: PointerEvent): void; move(p: Pt, e: PointerEvent): void; up(p: Pt, e: PointerEvent, inside: boolean): void; cancel(): void; };
  readonly feedCamera: (v: View) => void;
  readonly glassSurface: GlassSurface | null;
  readonly grewThisTurn: () => null | "sprout" | "fruit";
  readonly guideMod: ReturnType<typeof import('../player/guide.js').mountGuide> | null;
  readonly intelModel: () => { data: ReturnType<typeof matchIntel>; guide: IntelGuide; } | null;
  intelState: State | null;
  readonly lessonActive: () => Lesson | null;
  readonly paintDraw: () => void;
  readonly placeTeachingPanel: typeof import('../player/overlay-placement.js').placeTeachingPanel | null;
  readonly pregameHold: boolean;
  readonly pumping: boolean;
  readonly queue: AnimQueue;
  readonly renderBoard: (v: View, advice: Advice | null) => void;
  readonly renderCoach: (advice: Advice | null) => void;
  readonly renderControls: (v: View, advice: Advice | null) => void;
  readonly renderCosts: { kind: 'full' | 'tile'; ms: number }[];
  readonly renderFirstTip: (v: View) => void;
  readonly renderGameOver: () => void;
  readonly renderGuide: (advice: Advice | null) => void;
  readonly renderHand: (v: View, advice: Advice | null) => (() => void) | null;
  readonly renderHud: () => void;
  readonly renderOnboardingGuide: (v: View) => void;
  readonly renderPiles: (v: View, advice: Advice | null) => void;
  readonly renderTutorial: () => void;
  session: Session | null;
  readonly settings: Settings;
  shownDiscard: Card[];
  readonly sideDockStale: boolean;
  /** Small surprises, now and then, as a turn of mine opens (surprises/). */
  readonly surprises: Pick<import('../surprises/mount.js').Surprises, 'turn'>;
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly syncFreePlayBulbNudge: () => void;
  readonly syncTurnRim: () => void;
  readonly syncTutorialChrome: () => void;
  readonly thumbLayout: Thumb | null;
  readonly timeScale: () => number;
  readonly bulb: import('../bulb/mount.js').Bulb | null;
  readonly turnGuide: import('../player/turn-guide.js').TurnGuide | null;
  turnWasMine: boolean | null;
  readonly updateFuta04Help: () => void;
  readonly watching: { level: Level; pause: number } | null;
};

export function mountRender(app: RenderHooks) {
  const {
    alignDrawPiles, applyLayout, autoAdvance, board, centreSideDock, checkOverlap,
    clearFreePlayBulbNudge, currentAdvice, drawCombo, feedCamera, grewThisTurn, intelModel, prefetchAdvice,
    lessonActive, paintDraw, renderBoard, renderCoach, renderControls, renderCosts, renderFirstTip,
    renderGameOver, renderGuide, renderHand, renderHud, renderOnboardingGuide, renderPiles,
    renderTutorial, syncFreePlayBulbNudge, syncTurnRim, syncTutorialChrome, timeScale, updateFuta04Help,
  } = app;

  // ---------- rendering ----------

  const busy = () => app.queue.pending > 0 || app.pumping;
  /**
   * PLAY THROUGH (owner, 2026-11-06, logic/play-through.ts): only my own move is still being shown,
   * so my input stays live and the animation keeps playing (offline games; the tutorial and the
   * lessons keep their taught pace, and online moves keep the server's reveal rules).
   */
  const playThrough = () => busy() && !isOnlineDuel() && !app.coach.tutorial && !isTeaching(lessonActive()) && myTurn() && playsThrough(app.queue.steps(), app.currentStep, HUMAN);
  /** An opponent's step (theirs, not mine) is still being shown. */
  const opponentShowing = () => busy() && !playsThrough(app.queue.steps(), app.currentStep, HUMAN);
  /** An animation that must finish (or be skipped) before the player acts: anything but my own move. */
  const blocking = () => busy() && !playThrough();
  const myTurn = () => {
    if (app.pregameHold || isStarterRitualPlaying()) return false;
    if (isOnlineDuel()) return !!getOnlineSession()?.myTurn && !getOnlineSession()?.finished;
    return !!app.session && app.session.state.actor === HUMAN && app.session.state.phase !== 'GAME_OVER';
  };

  /** The step a position is in: a new turn, phase or acting player means the step changed. */
  const stepKeyOf = (state: State | null | undefined): string =>
    state ? `${state.turnNumber}|${state.phase}|${state.actor}|${state.turnPlayer}` : '';

  /**
   * Keep the shared Session board in sync with the online display state (Me = moss).
   *
   * A poll or a ping re-sync must NOT throw away the taps the player has made: exactly like the
   * offline game, the transient selection survives a re-render and is cleared only by a committed
   * move or a step change. Pass `resetSelection` true after a move actually lands (or is taken back).
   */
  const syncSessionFromOnline = (resetSelection = false) => {
    const os = getOnlineSession();
    if (!os) return;
    const prev = app.session;
    const keepSelection = !resetSelection && !!prev && stepKeyOf(prev.state) === stepKeyOf(os.state);
    const keptSel = keepSelection ? { ...prev!.sel } : null;
    const keptPreset = keepSelection ? prev!.presetMove : null;
    app.session = new Session(os.state, HUMAN, [...os.log], os.base);
    if (keptSel) app.session.sel = keptSel;
    if (keptPreset) app.session.preset(keptPreset);
    // A catch-up that is about to replay (its steps are still pending) owns the Throw pile: keep
    // the shown one until its discard step lands. An ordinary sync can catch the pile up now.
    const replayQueued = (os.driver.pendingEvents?.().length ?? 0) > 0;
    if (!os.isRevealing && !replayQueued) app.shownDiscard = [...app.session.view.discard];
    // Every local mirror of the online state is rebuilt here (after a snapshot, a move, or a
    // take-back), which is exactly when the Replay question may have a new answer. One cached read.
    refreshOnlineTurnReplay();
  };

  /** Futa04's idle prompt yields for every active move, including Bloom painting without a card. */
  function updateFuta04MoveActive() {
    if (!IS_FUTA04) return;
    const active = !!app.session && !$('game').hidden && (busy() || app.session.sel.card !== null || app.session.sel.hex !== null || app.session.sel.kind !== null || !!app.session.pending || !!app.draw.shape.length || app.draw.desk.phase === 'live' || !!app.draw.ptr);
    document.documentElement.classList.toggle('futa04-move-active', active);
    // Free-play bulb nudge stops the moment a real move starts.
    if (active) clearFreePlayBulbNudge();
    setData(document.documentElement,'futa04Bloom',String(!!app.session?.sel.kind?.startsWith('bloom-')));
    const grew = !!app.session && myTurn() && !!grewThisTurn();
    const bloomReady = !!app.session && myTurn() && app.session.view.phase === 'ACT'
      && app.session.legal.some(a => a.t === 'Bloom' || a.t === 'MegaBomb');
    setData(document.documentElement,'futa04Grew',String(grew));
    setData(document.documentElement,'futa04BloomReady',String(bloomReady));
    // A Grow step that has nothing to play: the sign says PASS instead of inviting a GROW that cannot
    // happen (the moves row shows "Nothing to play" and Continue for exactly this state).
    const noMove = !!app.session && myTurn() && !busy() && app.session.view.phase === 'ACT'
      && skipPlan(app.session.legal, app.session.view.hand.length, app.settings.autoSkip).kind === 'ask';
    setData(document.documentElement,'futa04NoMove',String(noMove));
    setData(document.documentElement,'futa04Waiting',String(myTurn() && !busy() && !app.watching));
    setData(document.documentElement,'futa04Turn',String(app.session?.state.turnNumber ?? ''));
  }

  // ---------- idle hint ----------
  // The legacy control hint belongs to the old board. The product cockpit already shows the action.
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  function armIdle() {
    if (IS_FUTA04) return;
    clearTimeout(idleTimer);
    document.querySelectorAll('.idle-hint').forEach((e) => e.classList.remove('idle-hint'));
    if (!app.session || busy()) return;
    const t = idleTarget(app.session.view.phase, myTurn(), !!app.session.pending);
    if (!t) return;
    idleTimer = setTimeout(() => {
      const el = t === 'deck' ? $('deck') : t === 'confirm' ? $('confirm-play') : $('hand');
      el.classList.add('idle-hint');
    }, 8000);
  }

  /** Polish pass 3: hands the top-rank glow its settings when they change. */
  let glowKey = '';
  function syncGlow() {
    const o = { setting: app.settings.topGlow, effects: app.settings.effects, reduceMotion: app.settings.reduceMotion };
    const k = JSON.stringify(o);
    if (k === glowKey) return;
    glowKey = k;
    board.setGlow(o);
  }
  const noteRenderCost = (kind: 'full' | 'tile', ms: number): void => {
    renderCosts.push({ kind, ms: Math.round(ms * 100) / 100 });
    if (renderCosts.length > 600) renderCosts.splice(0, renderCosts.length - 600);
  };

  /**
   * The per-tile redraw for a SEQUENTIAL (multi-tile) grow. Between two tiles of the same step only
   * the board changes — the turn word, hand, piles, controls and camera do not — so a full-page
   * `render()` per tile is wasted work that reads as a dropped frame on a phone. `show()` still runs
   * the full `render()` at every step boundary, and the pump's end does one more.
   */
  function renderRevealTile(): void {
    if (!app.session || $('game').hidden) return;
    const t0 = performance.now();
    syncGlow();
    renderBoard(app.session.view, null);
    noteRenderCost('tile', performance.now() - t0);
  }
  function cueTurnHandOff(v: View): void {
    if (busy()) return; // the opponent's turn is still being shown
    const was = app.turnWasMine;
    app.turnWasMine = v.turnPlayer === HUMAN && !v.result;
    if (was === false && app.turnWasMine && app.session) app.surprises.turn(app.session.state);
    if (was !== false || !app.turnWasMine || !IS_FUTA04 || isTeaching(lessonActive()) || app.coach.tutorial) return;
    app.smartCockpit?.event({ message: 'YOUR TURN', priority: 20, duration: 1300, mode: 'green', pulse: true });

  }

  /** A Bloom's cards all lift as one: the height of a middle card. */
  const BLOOM_LIFT_WEIGHT = 0.5;

  // The Replay control's own words (offline, unchanged): same sentences the product has always used.
  const REPLAY_TIP = `Replay ${OPP.theirs} last turn`;
  const REPLAY_NONE = `Nothing to replay yet: ${OPP.the} hasn't moved`;

  /**
   * Is there an opponent turn the Replay control may offer?
   *
   * Offline the session simply kept the bot's turns. Online there is no such record, so the
   * `OnlineSession` answers from a reconstruction of the last turn that was PROVED against the live
   * board (`prepareOpponentTurnReplay`, called where a snapshot lands — never from here, so a render
   * can never become a fetch). It also stays quiet while a catch-up is still showing, because the
   * board on screen is not yet the live one.
   */
  const canReplayLastTurn = (): boolean =>
    isOnlineDuel() ? getOnlineSession()?.canReplayOpponentTurn === true : app.session?.canReplayOpponent === true;

  /**
   * Why the slot cannot offer Replay: the one honest distinction the online path needs. Offline
   * keeps exactly the words it always had.
   */
  const noReplayTip = (): string =>
    isOnlineDuel() && getOnlineSession()?.turnReplayReason === 'unverified' ? TURN_REPLAY.unverified : REPLAY_NONE;

  /**
   * Ask the online session to answer "is their last turn replayable?" for the state that just
   * landed, and repaint when the answer arrives. The session caches the answer per match + revision +
   * board, so this is one read per snapshot — never a read per render.
   */
  function refreshOnlineTurnReplay(): void {
    const os = getOnlineSession();
    if (!os) return;
    void os.prepareOpponentTurnReplay().then(
      () => {
        if (getOnlineSession() !== os) return; // the match was torn down meanwhile
        render();
      },
      () => undefined,
    );
  }

  function render() {
    syncTurnRim();
    app.turnGuide?.update();
    app.bulb?.update();
    const t0 = performance.now();
    applyLayout();
    // A new layout (or a game screen not drawn yet): place the cockpit once it can be measured.
    if (app.sideDockStale && IS_FUTA04) requestAnimationFrame(() => app.sideDockStale && centreSideDock());
    syncGlow();
    updateFuta04MoveActive();
    if (!app.session || $('game').hidden) {
      app.blitz?.sync();
      return;
    }
    armIdle();
    const v = app.session.view;
    const advice = myTurn() && !busy() ? currentAdvice() : null;
    // While a move animates, the position the player will act in is already known: the coach's
    // advice for it is asked of the bot's worker now, so the hand-over finds it ready (app/play.ts).
    if (busy()) prefetchAdvice();
    setStyle(document.documentElement,'--anim',String(timeScale()));
    renderHud();
    const combo = drawCombo();
    if (!combo && (app.draw.shape.length || app.draw.desk.phase === 'live' || app.draw.msg)) app.draw = { ...app.DRAW0 };
    // Classic only: a unique placement is shown ready with Confirm. Futa04 always paints —
    // never pre-plant / pre-fill the bloom when the recipe is entered.
    if (!IS_FUTA04 && combo && !app.session.pending && !app.draw.shape.length && app.draw.desk.phase === 'idle' && !app.draw.redraw) {
      const only = onlyPlacement(combo);
      if (only) app.session.preset(only);
    }
    board.setDrawing(!!combo, app.drawHandlers);
    renderBoard(v, advice);
    if (combo) paintDraw();
    else $('draw-info').hidden = true;
    renderControls(v, advice);
    $('dock').classList.toggle('confirming', !$('confirm').hidden);
    const settleHand = renderHand(v, advice);
    renderPiles(v, advice);
    if (IS_FUTA04) requestAnimationFrame(alignDrawPiles);
    if (FEATURES.smartCamera && app.camera) {
      // what I am working on: the map (a card picked, painting, the opponent's turn) or the cards
      const mapFocus = !myTurn() || busy() || app.draw.shape.length > 0 || !!app.draw.ptr || app.session.sel.card !== null || app.session.sel.hex !== null;
      setData(document.documentElement,'focus',mapFocus?'map':'cards');
    }
    // the test copy: the step's tip, faintly over the board after a few idle seconds (my turn, no
    // animation, no Bloom being painted)
    if (FEATURES.guidance && app.guideMod) {
      // the step, from the game's own state: whose turn it is and the phase
      const st = app.session.state;
      const over = st.phase === 'GAME_OVER';
      // Still 'opp' while the opponent's move is being SHOWN (owner, 2026-11-09: their thrown card
      // "lands between the piles"): my Draw step widens and slides the piles, so switching early
      // moved the Throw pile out from under their card in flight. It turns to Draw once it lands.
      const step = over || app.watching ? null : st.actor !== HUMAN || opponentShowing() ? 'opp' : st.phase === 'DRAW' ? 'draw' : st.phase === 'DISCARD' ? 'throw' : 'grow';
      app.guideMod.update({ step, turn: st.turnNumber, picked: app.session.sel.card !== null });
    }
    renderCoach(advice);
    renderOnboardingGuide(v);
    renderGameOver();
    // EXPERIMENTAL Blitz: one cheap check per paint (arm on my turn, stop when the turn passes).
    app.blitz?.sync();
    renderGuide(advice);
    renderFirstTip(v);
    updateFuta04Help();
    app.smartCockpit?.sync();
    syncTutorialChrome();
    renderTutorial();
    // Last: `renderTutorial` settles the lesson's input gate, which is one of the rim's conditions.
    syncTurnRim();
    syncFreePlayBulbNudge();
    cueTurnHandOff(v);
    if (app.glassSurface?.isOpen()) {
      if (tutorialFreePlayActive() && app.glassSurface.mode?.() === 'guidance') {
        app.glassSurface.guidance(freePlayGuidanceLine());
      } else if (app.intelState !== app.session.state && app.glassSurface.mode?.() === 'intel') {
        app.intelState = app.session.state;
        const model = intelModel()!;
        app.glassSurface.intel(model.data, { guide: model.guide });
      }
    }
    if (!IS_FUTA04 && app.placeTeachingPanel && app.thumbLayout) {
      const keys = targetHexes(v, app.session.legal, app.session.sel);
      requestAnimationFrame(() => {
        app.placeTeachingPanel?.($('first-tip'), keys);
        app.placeTeachingPanel?.($('coach'), keys);
      });
    }
    if (myTurn() && !blocking() && v.phase === 'ACT' && !autoQueued) {
      autoQueued = true;
      setTimeout(() => {
        autoQueued = false;
        autoAdvance();
      }, 250);
    }
    // THE PAGE IS MEASURED LAST, ONCE. Everything above only writes; the three things that have to
    // read the page's geometry come here, together: the hand's settle (where each card came to rest),
    // the camera (the board's box) and the thumb layout's overlap (which asks the camera). Measured
    // in the middle of the redraw, each one made the browser restyle everything written so far, and
    // whatever was written after them was restyled again by the next reader (the animation's first
    // step). Their order is the one they always had: hand, camera, overlap.
    settleHand?.();
    if (FEATURES.smartCamera && app.camera) feedCamera(v);
    if (FEATURES.phoneLayout && app.thumbLayout) checkOverlap(v);
    noteRenderCost('full', performance.now() - t0);
  }
  let autoQueued = false;
  /** Optional teaching yields to the player's move and to other sheets. */
  function tutorialFreePlayActive(): boolean {
    const progress = app.coach.tutorial;
    if (!progress) return false;
    return tutorialLesson(progress.chapter, progress.step)?.action === 'FreeTurn';
  }

  /** The free turn's step and its one line (logic/tutorial-script.ts freeTurnGuide). */
  function freeTurnGuideNow(): { title: string; line: string } {
    if (!app.session) return { title: 'YOUR TURN', line: '' };
    const st = app.session.state;
    return freeTurnGuide({
      phase: st.phase,
      mine: st.actor === HUMAN,
      picked: app.session.sel.card !== null || app.session.sel.kind !== null,
      grew: st.sproutsThisTurn > 0,
      bloomReady: document.documentElement.dataset.futa04BloomReady === 'true',
    });
  }

  function freePlayGuidanceLine(): string {
    return freeTurnGuideNow().line;
  }

  /** The player can turn step guidance off (Settings → Step guidance). Respect it here too. */
  function guidanceOff(): boolean {
    try {
      return localStorage.getItem('severgrow-guide') === 'off';
    } catch {
      return false;
    }
  }

  /**
   * Campaign levels 1-10 ARE the game's tutorial, so they borrow the tutorial's own top window and
   * its board band — never a second overlay system. The window only appears while the level is
   * guided, and it is the SAME panel the Tutorial uses, so a player who has seen one recognises the
   * other. Guidance is derived from the live position (logic/onboarding.ts), never scripted.
   */
  function onboardingActive(): boolean {
    // AN ONLINE DUEL IS NEVER A LESSON (owner, 2026-10-21). The two gates differ in where they read
    // their state: `lessonActive` matches `campaignLevel` against the level whose script is loaded,
    // but this one only asks "campaign level <= 10", and `campaignLevel` is NOT cleared when an
    // online match starts. So a player who had reached, say, level 5 and then opened an online duel
    // still looked like a beginner here: onboarding came back on, which adds the `futa04-tutorial`
    // class (the padded "tutorial window" that shrinks the map) and explains Bloom again mid-duel.
    // Guard on the mode itself, exactly as `lessonActive` does, so no stale campaign state can leak.
    if (isOnlineDuel()) return false;
    if (lessonActive()) return false;
    return FEATURES.guidance && !guidanceOff() && !app.coach.tutorial && !!app.campaignLevel
      && app.campaignLevel.number <= ONBOARDING_LEVELS && !!app.session && !app.watching;
  }

  /** Hides our own window only: Match Intel and the real Tutorial are not ours to close. */
  function hideOnboardingWindow() {
    if (app.glassSurface?.mode?.() === 'tutorial' && !app.coach.tutorial) app.glassSurface.hide();
  }

  /**
   * How close the WIN is. Rather than re-state the strangle rule, this asks the ENGINE: it plays each
   * candidate move on a copy of the state and checks `isStrangled`. That matters because a move does
   * not simply "fill" sides — a Bloom overgrows, severs, and can leave a hex EMPTY — and only the
   * engine knows the result. The guide must never promise a win it cannot see.
   *
   * `theirOpen` is only a count for the words: the sides of their home that are still not mine.
   */
  function theirHomeState(v: View, legal: readonly Action[]): { theirOpen: number; canWinNow: boolean } {
    if (!app.session) return { theirOpen: 6, canWinNow: false };
    const home = homeCoord(BOT, v.config);
    const around = new Set(allNeighbors(home).map(coordKey));
    const theirOpen = [...around]
      .filter((k) => k in v.board && v.terrain[k] !== 'rock' && v.board[k]?.owner !== HUMAN).length;
    // Only a PLACEMENT that touches their home can strangle it, so the simulation stays cheap and the
    // promise stays exact: the line says "surround their home", so the engine must say strangled.
    // (a fight against a number nobody has seen is not a win until it is won)
    const state = app.session.state, rules = rulesFor(state);
    const candidates = legal.filter((a) => placedHexKeys(a).some((k) => around.has(k)) && !rules.reveals(state, a));
    const canWinNow = candidates.some((a) => isStrangled(rules.apply(state, a), BOT));
    return { theirOpen, canWinNow };
  }
  return {
    busy, playThrough, blocking, myTurn, syncSessionFromOnline, updateFuta04MoveActive,
    renderRevealTile, BLOOM_LIFT_WEIGHT, REPLAY_TIP, canReplayLastTurn, noReplayTip, render,
    tutorialFreePlayActive, freeTurnGuideNow, guidanceOff, onboardingActive, hideOnboardingWindow,
    theirHomeState,
  };
}
