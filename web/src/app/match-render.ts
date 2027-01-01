// Drawing the match around the hand: the hint line's context, the board (its overlay, ghosts, fresh
// tiles and drag wells), the tooltip, the action controls and risk lines, the first-tip bubble, the
// Tutorial overlay, and the hand's breath under a finger. Moved out of main.ts unchanged and mounted
// where it used to run. `app` carries main.ts's functions and getters (setters where this code
// writes) for its live state; nothing here keeps a copy. The hand, the piles and the coach line are
// still drawn by main.ts.
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import type { CampaignLevel } from '../../../src/campaign/index.js';
import { bloomGroups, scores, coordKey, hexDistance, parseKey, planMegaBomb } from '../../../src/engine/index.js';
import type { Action, Player, State, Tile, View } from '../../../src/engine/index.js';
import type { Advice } from '../../../src/playtest/coach.js';
import { BLOOM, HOME, OPP, SPROUT } from '../../../src/strings.js';
import { cutLoss } from '../analysis.js';
import { FEATURES, IS_FUTA04 } from '../channel.js';
import { goalReachable, lessonBeat } from '../lessons/lessons.js';
import type { Lesson } from '../lessons/lessons.js';
import { displayTier } from '../lessons/mastery.js';
import type { Mastery, PowerKind } from '../lessons/mastery.js';
import { ambientPlan } from '../logic/ambient.js';
import type { AnimQueue } from '../logic/anim.js';
import type { DifficultyId } from '../logic/difficulty.js';
import { bloomEndpoints, drawNext } from '../logic/draw.js';
import type { Combo } from '../logic/draw.js';
import { NOTHING_TO_PLAY, emptyReason, skipPlan } from '../logic/emptyturn.js';
import { forecastMove, ghostLinks, riskLines } from '../logic/forecast.js';
import { fruitCardState, fruitOffer } from '../logic/fruitcard.js';
import type { HintCtx } from '../logic/hint.js';
import { homeSides } from '../logic/home.js';
import { pressure, spiritOf } from '../homes/character.js';
import type { Homes } from '../homes/mount.js';
import type { Calm } from '../calm/mount.js';
import { centerOf } from '../ui/geom.js';
import { growControls, isBoardAction, kindCards, kindOf, moveButtons, shortKindLabel, sproutKind, targetHexes, targetKinds } from '../logic/interaction.js';
import type { Sel } from '../logic/interaction.js';
import { homeFallen, landmarkMotion } from '../logic/landmark.js';
import type { UndoNudge } from '../logic/mistakes.js';
import { SAVE_KEY } from '../logic/persist.js';
import { previewMove } from '../logic/preview.js';
import { dragPreview } from '../juice-plus/drag-preview.js';
import { juicePlusOn } from '../switches.js';
import type { Played, Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { TIPS } from '../logic/tips.js';
import type { TipId as FirstTip, parseTips } from '../logic/tips.js';
import { allowedSelectorsForLesson } from '../logic/tutorial-gate.js';
import type { TutorialGate } from '../logic/tutorial-gate.js';
import { TUTORIAL_CHAPTER_COUNT, previousTutorialChapter, tutorialLesson } from '../logic/tutorial-script.js';
import { opportunities, weakSpots } from '../logic/weakspots.js';
import { say } from '../logic/mouse-words.js';
import { cardName, hexName } from '../names.js';
import { getOnlineSession, isOnlineDuel } from '../online/duel-runtime.js';
import type { GlassSurface } from '../player/glass-surface.js';
import { NO_OVERLAY, S } from '../ui/board.js';
import type { BoardView, Overlay } from '../ui/board.js';
import { cardFace, suitClass } from '../ui/effects.js';
import { ICONS } from '../ui/icons.js';
import { backdropHeld } from '../ui/render-gate.js';
import type { Sound } from '../ui/sound.js';
import { $, BOT, HUMAN, freshCoach, store } from './shared.js';
import type { CoachProgress, DrawUi } from './shared.js';

export type MatchRenderHooks = {
  readonly afterPlay: (p: Played, by: Player, advice: Advice | null) => void;
  readonly homes: Pick<Homes, 'show'>;
  readonly calm: Pick<Calm, 'turn'>;
  readonly anyNoteCard: number | null;
  readonly armTutorialIdle: () => void;
  readonly armTutorialLookTap: (lesson: { action: string; }, selector: string) => void;
  readonly beginBloomKind: (kind: string, cardId?: number | null) => boolean;
  readonly blastHoverKey: string | null;
  readonly blocking: () => boolean;
  bloomMenu: boolean;
  readonly bloomsShown: () => boolean;
  readonly board: BoardView;
  readonly boardWrapPoint: (key: string | null) => { x: number; y: number; };
  readonly busy: () => boolean;
  readonly cancelDraw: (msg?: string | null) => void;
  readonly cancelSel: () => void;
  readonly canRepeatLesson: () => boolean;
  readonly canReplayLastTurn: () => boolean;
  readonly cardPinned: boolean;
  coach: CoachProgress;
  readonly currentAdvice: () => Advice | null;
  readonly discardEndsTurn: (v: View) => boolean;
  readonly dragHoverKey: string | null;
  readonly dragSel: Sel | null;
  draw: DrawUi;
  readonly DRAW0: DrawUi;
  readonly drawCombo: () => Combo | null;
  readonly epoch: number;
  readonly finePointer: () => boolean;
  readonly focusKey: string | null;
  readonly freeTurnGuideNow: () => { title: string; line: string; };
  readonly futa04Help: ReturnType<typeof import('../player/help.js').mountHelp> | null;
  gameOverDismissed: boolean;
  readonly glassSurface: GlassSurface | null;
  readonly guidanceOff: () => boolean;
  readonly guidanceOwnsThisPosition: () => boolean;
  readonly humanPlay: (a: Action, opts?: { auto?: boolean; flightFrom?: DOMRect; }) => void;
  readonly idle: () => Promise<void>;
  readonly inspectKey: string | null;
  lastAmbBoard: State['board'] | null;
  lastBoard: unknown;
  readonly LESSON_REPEAT_LABEL: string;
  readonly lessonActive: () => Lesson | null;
  readonly lessonBreath: ReturnType<typeof import('../player/lesson-breath.js').mountLessonBreath> | null;
  readonly lessonCtx: () => { card: number | null; placing: "blast" | "bloom" | null; throwPending: number | null; seen: ReadonlySet<string>; powerSeen: ReadonlySet<PowerKind>; };
  readonly lessonEscalated: boolean;
  readonly lessonIdle: boolean;
  readonly lessonIdleStage: 0 | 1 | 2 | 3;
  readonly lessonMastery: Mastery;
  readonly lessonRepeatOpen: boolean;
  readonly myTurn: () => boolean;
  readonly noReplayTip: () => string;
  readonly onboardingActive: () => boolean;
  readonly openSheet: HTMLElement | null;
  readonly paintLessonRepeatCue: (key: HTMLElement | null) => void;
  readonly paused: boolean;
  readonly queue: AnimQueue;
  readonly randomSeed: () => number;
  readonly releaseTutorialLock: () => void;
  readonly render: () => void;
  readonly REPLAY_BUTTON: boolean;
  readonly REPLAY_TIP: string;
  readonly scars: { key: string; owner: Player; age: number; tile?: Tile }[];
  readonly session: Session | null;
  readonly settings: Settings;
  readonly sheet: (id: string | null) => void;
  readonly showOpps: boolean;
  readonly showScreen: (name: "menu" | "levels" | "campaign" | "game") => void;
  readonly skippedFrom: State | null;
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly sound: Sound;
  readonly startGame: (seed: number, level?: BotLevel, watch?: { level: Level; pause: number; } | null, campaign?: CampaignLevel | null, difficulty?: DifficultyId | null, tutorial?: boolean, blitzStart?: { config: CampaignLevel["config"]; map: number; } | null) => Promise<void>;
  readonly syncTutorialGate: () => void;
  tipOpen: FirstTip | null;
  readonly tipsSeen: ReturnType<typeof parseTips>;
  readonly toggleReverse: () => void;
  readonly tutorialAssistBloom: (action: "Bloom" | "MegaBomb") => boolean;
  tutorialDisplayKey: string;
  readonly tutorialGate: TutorialGate | null;
  tutorialLookTapCleanup: (() => void) | null;
  readonly tutorialNext: () => void;
  readonly tutorialPrevious: () => void;
  tutorialRoutineThrowKey: string;
  readonly tutorialStatus: string | null;
  tutorialTargetSelector: string;
  readonly tutorialTransitionPending: boolean;
  readonly undoNudgeShown: (UndoNudge & { state: State }) | null;
};

export function mountMatchRender(app: MatchRenderHooks) {
  const {
    afterPlay, armTutorialIdle, armTutorialLookTap, beginBloomKind, blocking, bloomsShown, board,
    boardWrapPoint, busy, cancelSel, canRepeatLesson, canReplayLastTurn, currentAdvice, discardEndsTurn,
    drawCombo, freeTurnGuideNow, guidanceOff, guidanceOwnsThisPosition, humanPlay, idle,
    LESSON_REPEAT_LABEL, lessonActive, lessonCtx, myTurn, noReplayTip, onboardingActive,
    paintLessonRepeatCue, randomSeed, releaseTutorialLock, render, REPLAY_BUTTON, REPLAY_TIP, sheet,
    showScreen, sound, startGame, syncTutorialGate, tutorialAssistBloom, tutorialNext, tutorialPrevious,
    finePointer,
  } = app;
  // State that only this module uses (it was main.ts's; nothing else read or wrote it).
  let lastOverlay = '';
  let lastAmbKey = '';

  /** The moment, summarised for the hint line (overhaul item 13; the wording lives in logic/hint.ts). */
  function hintCtx(v: View): HintCtx {
    const sel = app.session!.sel;
    const pending = app.session!.pending;
    const dc = drawCombo();
    const kinds = sel.card !== null ? new Set(targetKinds(v, app.session!.legal, sel).values()) : null;
    return {
      phase: v.phase,
      myTurn: v.actor === HUMAN,
      busy: busy(),
      words: SPROUT,
      deckCount: v.deckCount,
      canTakeThrow: app.session!.legal.some((a) => a.t === 'Draw' && a.from === 'discard'),
      // a picked Fruit card: the "any strength" note, or why it has nothing to do (never "grow")
      fruit: kinds?.has('fruit')
        ? { firstTime: app.anyNoteCard === sel.card }
        : v.hand.find((c) => c.id === sel.card)?.suit === null
          ? { firstTime: false, reason: fruitCardState(v, app.session!.legal, sel.card!).reason }
          : null,
      pending: !pending ? null : sproutKind(v, pending) === 'strengthen' ? 'strengthen' : dc ? 'drawn' : 'board',
      drawing: dc ? { n: dc.n, fine: finePointer() } : null,
      card: kinds ? { single: sel.kind === 'sprout', grow: kinds.has('grow'), replace: kinds.has('replace'), strengthen: kinds.has('strengthen') } : null,
      kindPicked: sel.kind !== null,
      hexWithNoMove: sel.hex !== null,
      handEmpty: v.hand.length === 0,
      canSprout: app.session!.legal.some((a) => a.t === 'Sprout'),
      canCombo: app.session!.legal.some((a) => a.t === 'Bloom'),
      bloomBlocked: (() => {
        const groups = bloomsShown() ? bloomGroups(v.hand) : [];
        return groups.length ? Math.min(...groups.map((g) => g.cards.length)) : null;
      })(),
      throwEndsTurn: v.phase === 'DISCARD' && discardEndsTurn(v),
      throwPicked: pending?.t === 'Discard',
      fruitReady: app.session!.legal.some((a) => a.t === 'PlayFruit'),
      grew: grewThisTurn(),
    };
  }

  /** v0.8: what used my sprout this turn (a Fruit card uses it too): the last such move since my draw. */
  function grewThisTurn(): null | 'sprout' | 'fruit' {
    const log = app.session!.log;
    for (let i = log.length - 1; i >= 0; i--) {
      const a = log[i]!;
      if (a.t === 'Draw' || a.t === 'EndAct' || a.t === 'Discard') return null;
      if (a.t === 'PlayFruit') return 'fruit';
      if (a.t === 'Sprout') return 'sprout';
    }
    return null;
  }

  /**
   * UX pass: the hexes the opponent grew on or strengthened on its last turn, shown at the start
   * of my turn until I change the board (an undo back to that board shows them again).
   */
  let freshTurn = -1;
  let freshBoard: State['board'] | null = null;
  function freshKeys(): string[] {
    if (!app.session || busy()) return [];
    // Online the offline "grew last turn" highlight has no source: the duel keeps only this seat's
    // own actions, not a replayable turn history. Reading it used to throw from a render path.
    if (isOnlineDuel()) return [];
    const st = app.session.state;
    if (st.turnPlayer !== HUMAN || st.phase === 'GAME_OVER') return [];
    if (st.turnNumber !== freshTurn) {
      freshTurn = st.turnNumber;
      freshBoard = st.board;
    }
    if (st.board !== freshBoard) return [];
    const keys = new Set<string>();
    for (const p of app.session.lastTurnOf(BOT))
      for (const s of p.steps) {
        if (s.k === 'grow') for (const t of s.tiles) keys.add(t.key);
        if (s.k === 'strengthen') keys.add(s.key);
      }
    return [...keys].filter((k) => st.board[k]?.owner === BOT).sort();
  }

  /** Overhaul item 10: a preview's veins and its at-risk "−N" (only when the move makes it worse). */
  function ghostExtras(v: View, pending: Action | null, ghosts: { key: string }[]): Pick<Overlay, 'ghostLinks' | 'atRisk'> {
    if (!pending || ghosts.length === 0) return {};
    const f = forecastMove(v, pending);
    const worse = f?.atRisk && f.atRisk.loss >= 2 && f.atRisk.loss > f.atRiskBefore ? f.atRisk : null;
    return { ghostLinks: ghostLinks(v.board, v.player, ghosts.map((g) => g.key)), atRisk: worse };
  }

  /** A board-only repaint while a drag is active: no hand re-render, so the dimmed source stays put. */
  function refreshBoardDrag() {
    if (!app.session) return;
    renderBoard(app.session.view, currentAdvice());
  }
  function renderBoard(v: View, advice: Advice | null) {
    if (!app.session) return;
    let o: Overlay = { ...NO_OVERLAY, scars: app.scars.map(({ key, owner, age, tile }) => ({ key, owner, age, tile })), focusKey: app.focusKey, fresh: freshKeys() };
    if (myTurn() && !blocking()) {
      const sel = app.dragSel ?? app.session.sel;
      const pending = app.dragSel ? null : app.session.pending;
      // Juice pass 5 (/test): a dragged card over a legal hex previews the move its release plays.
      const pv = pending ? previewMove(v, pending)
        : app.dragSel && juicePlusOn() ? dragPreview(v, app.session.legal, app.session.sel, app.dragSel.card, app.dragHoverKey) : null;
      const anySel = sel.card !== null || sel.kind !== null || sel.hex !== null;
      const kinds = !pending && (sel.card !== null || sel.kind !== null) && !drawCombo() ? targetKinds(v, app.session.legal, sel) : null;
      const targets = !pending && (sel.card !== null || sel.kind !== null) ? targetHexes(v, app.session.legal, sel) : null;
      const bloomTint = sel.kind?.startsWith('bloom-') ? (sel.kind.startsWith('bloom-mega-') ? 'replace' : 'bloom') : null;
      o = {
        ...o,
        targets,
        ...(kinds || bloomTint && targets ? { targetKinds: Object.fromEntries(
          [...targets ?? []].map(key => [key, bloomTint ?? kinds?.get(key) ?? 'grow'])) } : {}),
        selectedHex: app.dragHoverKey ?? (sel.hex ?? (pending?.t === 'RotPick' ? coordKey(pending.coord) : null)),
        selectedKind: pending?.t === 'Bloom' ? 'bloom' : pending?.t === 'Sprout' ? sproutKind(v, pending) : pending?.t === 'MegaBomb' ? 'replace' : sel.kind?.startsWith('bloom-') ? 'bloom' : undefined,
        ghosts: pv?.ghosts ?? [],
        cutKeys: pv?.cutKeys ?? [],
        ...ghostExtras(v, pending, pv?.ghosts ?? []),
        // A guided level offers the coach's own pick as a stronger ring — but only where the picked
        // card can actually go. Pointing at a hex the current card cannot use would be a lie, and
        // three equally-lit rings make a beginner choose blind.
        coachHexes: advice
          ? (onboardingActive()
            ? advice.hexes.map(coordKey).filter((k) => targets?.has(k))
            : (!anySel && !IS_FUTA04 ? advice.hexes.map(coordKey) : []))
          : [],
        // Before a card is picked, the guided levels show every hex that card could use: the game
        // offering the moves, so a beginner never has to guess a tap and wait for a rejection.
        available: !pending && !anySel && onboardingActive()
          ? new Set(app.session.legal.filter((a) => a.t === 'Sprout').map((a) => coordKey((a as Extract<Action, { t: 'Sprout' }>).coord)))
          : null,
        usable: true,
      };
      if (sel.kind?.startsWith('bloom-mega-')) {
        // (a phone cannot hover: there the Blast is carried over the tile, and that is its preview)
        const target = pending?.t === 'MegaBomb' ? coordKey(pending.target) : app.blastHoverKey ?? app.dragHoverKey;
        const action = target ? app.session.legal.find(a=>a.t==='MegaBomb' && coordKey(a.target)===target) : undefined;
        if (action?.t === 'MegaBomb') {
          const blast = planMegaBomb(app.session.state,HUMAN,v.hand,action.cards,action.target);
          o = { ...o, blastKeys:blast.destroyed.map(coordKey).filter(key=>key!==target),blastTarget:target };
        }
      }
      const dc = drawCombo();
      // overhaul item 7: before drawing only the starts; while drawing only what can come next
      const drawn = app.draw.shape.length ? app.draw.shape : app.draw.desk.phase === 'live' ? [app.draw.desk.start] : [];
      if (dc && !pending) {
        const targets = drawNext(dc, drawn, app.draw.reverse);
        if (IS_FUTA04 && drawn.length === 1) for (const key of bloomEndpoints(dc, drawn[0]!, app.draw.reverse)) targets.add(key);
        o = { ...o, targets, selectedHex: null, coachHexes: [] };
      }
    }
    if (!busy() && !FEATURES.weakTools) {
      // the test copy: no weak-spot toggles; my most dangerous weak link always pulses gently
      // with its "-N" (the opponent's weak links are on their tile card, when tapped)
      if (v.phase !== 'GAME_OVER') o.pulse = weakSpots(v)[0] ?? null;
    } else if (!busy()) {
      if (app.settings.weakSpots) o.weak = weakSpots(v, { anyReach: true, minLoss: 2 }).slice(0, 3);
      if (app.showOpps) o.opps = opportunities(v, { anyReach: true, minLoss: 2 }).slice(0, 3);
      // My most dangerous weak link (one the bot could cut next turn) pulses gently.
      if (app.settings.weakPulse && !app.settings.weakSpots && v.phase !== 'GAME_OVER') o.pulse = weakSpots(v)[0] ?? null;
      o.botFragile = app.showOpps;
    }
    // Redraw the board only when something on it changed (cheaper on older phones).
    const key = JSON.stringify({ ...o, targets: o.targets ? [...o.targets] : null });
    if (app.queue.board !== app.lastBoard || key !== lastOverlay) {
      board.render(app.queue.board, o);
      app.lastBoard = app.queue.board;
      lastOverlay = key;
    }
    syncAmbient(v);
    document.getElementById('tool-weak')?.setAttribute('aria-pressed', String(app.settings.weakSpots));
    document.getElementById('tool-targets')?.setAttribute('aria-pressed', String(app.showOpps));
    $('tool-skip').hidden = !busy();
    // Positioning pass: the bottom-left slot always holds a tool (Skip while something animates,
    // otherwise Replay, dimmed until there is a turn to replay), so the "?" opposite is never alone
    const canReplay = canReplayLastTurn();
    const noReplay = !canReplay;
    const undoOk = (isOnlineDuel() ? !!getOnlineSession()?.canUndo : app.session.canUndo) && !busy();
    const repeatLesson = canRepeatLesson();
    const cornerRepeat = repeatLesson && undoOk;
    const replay = $<HTMLButtonElement>('tool-replay');
    replay.hidden = !cornerRepeat && (busy() || !REPLAY_BUTTON || repeatLesson);
    replay.classList.toggle('off', noReplay && !cornerRepeat);
    replay.setAttribute('aria-disabled', String(noReplay && !cornerRepeat));
    replay.setAttribute('aria-label', cornerRepeat ? LESSON_REPEAT_LABEL : REPLAY_TIP);
    replay.dataset.tip = cornerRepeat ? LESSON_REPEAT_LABEL : noReplay ? noReplayTip() : REPLAY_TIP;
    // Reuse the cockpit's Replay/Undo slot. The separate Replay key stays available when Undo owns it.
    const repeatInSlot = repeatLesson && !undoOk;
    const replayOk = !undoOk && !busy() && (canReplay || repeatInSlot);
    const undoSlot = $<HTMLButtonElement>('tool-undo');
    undoSlot.hidden = false;
    undoSlot.disabled = !undoOk && !replayOk;
    const slotMode = replayOk ? 'replay' : 'undo';
    if (undoSlot.dataset.mode !== slotMode) {
      undoSlot.dataset.mode = slotMode;
      const icon = undoSlot.querySelector<HTMLElement>('.i');
      if (icon) { icon.dataset.icon = slotMode; icon.innerHTML = ICONS[slotMode]!; }
    }
    undoSlot.setAttribute('aria-label', repeatInSlot ? LESSON_REPEAT_LABEL : replayOk ? `Replay ${OPP.theirs} last turn` : 'Undo: take back your last move');
    undoSlot.title = repeatInSlot ? LESSON_REPEAT_LABEL : replayOk ? `Replay ${OPP.theirs} last turn` : 'Take back your last move (you can until you throw)';
    for (const [control, repeating] of [[undoSlot, repeatInSlot], [replay, cornerRepeat]] as const) {
      control.toggleAttribute('data-lesson-repeat', repeating);
      if (repeating) control.setAttribute('aria-expanded', String(app.lessonRepeatOpen));
      else control.removeAttribute('aria-expanded');
    }
    paintLessonRepeatCue(repeatInSlot ? undoSlot : cornerRepeat ? replay : null);
    // The same slot holds Replay when nothing can be undone: ONLINE its disabled tooltip must say why
    // (the offline words stay exactly as they were).
    if (!replayOk && noReplay && !undoOk && isOnlineDuel()) undoSlot.title = noReplayTip();
    // The undo nudge: a soft pulse on this same key while the move it would take back is still
    // undoable (the throw closes the window) and the nudge belongs to the position on screen.
    const nudged = !!app.undoNudgeShown && app.undoNudgeShown.state === app.session.state && undoOk && !guidanceOwnsThisPosition();
    undoSlot.classList.toggle('mistake-nudge', nudged);
    undoSlot.classList.toggle('mistake-nudge-quiet', nudged && app.settings.effects === 'low');
    if (nudged) {
      undoSlot.setAttribute('aria-label', app.undoNudgeShown!.label);
      undoSlot.title = app.undoNudgeShown!.label;
    }
    // Step 4: the homes (tree, volcano): idle life, a calm worried state, smothered or withered
    // after a Strangle. A home that is being surrounded shows no frame (owner, 2026-11-14).
    {
      const res = app.session.state.result;
      const states = ([0, 1] as const).map((p) => {
        const sides = homeSides(v, p);
        const m = landmarkMotion({ reduceMotion: app.settings.reduceMotion, effects: app.settings.effects }, sides.danger, sides.blocked);
        const strangled = homeFallen(res, p, busy(), !!board.homeEls[p]?.classList.contains('strangled'));
        return {
          danger: sides.danger,
          ...m,
          tapped: app.cardPinned && app.inspectKey === sides.key,
          strangled,
          won: !busy() && res?.reason === 'strangle' && res.winner === p,
        };
      });
      board.setHomes(states);
      // How each home feels about it (homes/): once the board is at rest, never mid-replay.
      if (!busy()) {
        const [a, b] = scores(v);
        const feel = (p: Player, mine: number, theirs: number) => {
          const at = homeSides(v, p);
          return { key: at.key, spirit: spiritOf(mine, theirs, at.taken, at.openSides), side: pressure(v.board, at.key, p, centerOf) };
        };
        app.homes.show([feel(0, a, b), feel(1, b, a)], v.phase === 'GAME_OVER' ? null : v.turnPlayer);
        app.calm.turn(v.phase === 'GAME_OVER' || !app.session ? null : {
          match: app.session.state.seed, turn: app.session.state.turnNumber, player: v.turnPlayer, mine: v.turnPlayer === HUMAN,
          tiles: Object.entries(v.board).filter(([, t]) => t?.owner === v.turnPlayer && !t.root).map(([key]) => key),
        });
      }
      // Only the player's home breathes, and only while it feeds a joined tile.
      const homeKey = board.rootKey(HUMAN);
      const joinedHome = Object.entries(app.queue.board).some(([key,tile]) => tile?.owner === HUMAN && !tile.root && hexDistance(parseKey(key),parseKey(homeKey)) === 1);
      board.homeEls[HUMAN]?.classList.toggle('joined-pulse',joinedHome && !app.settings.reduceMotion);
      board.homeEls[BOT]?.classList.remove('joined-pulse');
      const warn = $('root-warn');
      warn.hidden = !(states[HUMAN]!.danger && v.phase !== 'GAME_OVER');
    }
    placeCorners();
    renderTooltip(v);
  }

  /**
   * Pins the four corner buttons (weak spots, bot's weak links, replay, skip) to the corners
   * of the board as it is actually drawn (the board is centred inside a taller area).
   */
  /**
   * Overhaul item 16: ambient life, quiet while moves animate (so cuts read clearly) and while a
   * veil covers the board. MEASURED (docs/history/PERF-THERMAL.md): the ambient layer was invalidating SVG
   * geometry ~120 times a second on the FINISH CARD, where the match behind the card is only a
   * blurred light — pure heat for pixels no one can see. Part of every board render; also called
   * ALONE when a veil covers the board (main.ts): quieting it needs no other redraw.
   */
  function syncAmbient(v: View) {
    const ambKey = busy() || backdropHeld() ? 'quiet' : `${app.settings.effects}|${app.settings.reduceMotion}`;
    if (app.queue.board !== app.lastAmbBoard || ambKey !== lastAmbKey) {
      app.lastAmbBoard = app.queue.board;
      lastAmbKey = ambKey;
      board.ambient(busy() || backdropHeld() ? null : ambientPlan({ board: app.queue.board, terrain: v.terrain, config: v.config, me: HUMAN, effects: app.settings.effects, reduceMotion: app.settings.reduceMotion }));
    }
  }
  function placeCorners() {
    // Product controls live in the cockpit, not the legacy .corner geometry. Measuring the
    // whole SVG here forced style/layout between the board writes and the hand writes on every
    // move (confirmed by the 0.81 CPU profile). Its --b-* values have no product consumers.
    if(IS_FUTA04)return;
    const wrap = $('board-wrap');
    const svg = board.svg;
    const vb = svg.viewBox.baseVal;
    if (!vb || !vb.width) return;
    const w = wrap.getBoundingClientRect();
    const r = svg.getBoundingClientRect();
    const scale = Math.min(r.width / vb.width, r.height / vb.height);
    const dw = vb.width * scale;
    const dh = vb.height * scale;
    const left = r.left - w.left + (r.width - dw) / 2;
    const top = r.top - w.top + (r.height - dh) / 2;
    wrap.style.setProperty('--b-left', `${Math.max(0, left).toFixed(0)}px`);
    wrap.style.setProperty('--b-top', `${Math.max(0, top).toFixed(0)}px`);
    wrap.style.setProperty('--b-right', `${Math.max(0, w.width - left - dw).toFixed(0)}px`);
    wrap.style.setProperty('--b-bottom', `${Math.max(0, w.height - top - dh).toFixed(0)}px`);
  }

  function renderTooltip(v: View) {
    const tip = $('tooltip');
    if (IS_FUTA04 || !app.inspectKey || busy() || !app.session) {
      tip.hidden = true;
      return;
    }
    const key = app.inspectKey;
    const t = v.board[key];
    const terrain = v.terrain[key];
    const name = hexName(parseKey(key), v.config.boardRadius);
    const gold = terrain === 'rich';
    let html: string;
    if (terrain === 'rock') html = `<b>${name} · Rock</b><span>Nothing can grow here.</span>`;
    else if (!t) {
      const scar = IS_FUTA04 ? undefined : app.scars.find((s) => s.key === key);
      const cut = scar ? `<span class="muted">${scar.owner === HUMAN ? 'Your' : OPP.Label} tile here was cut off ${scar.age === 0 ? 'this turn' : scar.age === 1 ? 'a turn ago' : 'two turns ago'}.</span>` : '';
      html = `<b>${name} · Empty${gold ? ' gold hex' : ''}</b><span>A tile here scores ${gold ? 2 : 1}.</span>${cut}`;
    }
    else {
      const mine = t.owner === HUMAN;
      const who = mine ? 'Your' : OPP.Label;
      if (t.root) {
        const sides = homeSides(v, t.owner);
        html = mine ? `<b>${HOME.mine}</b><span>${HOME.tapMine(sides.taken, sides.openSides)}</span>` : `<b>${HOME.theirs}</b><span>${HOME.tapTheirs(sides.taken, sides.openSides)}</span>`;
      }
      else {
        const loss = cutLoss(v, key).length;
        const unseen = t.strength === 0;
        const top = !unseen && t.strength >= v.config.maxRank ? ' · top strength, can’t be overgrown' : '';
        const lose = loss > 1 ? `If lost, ${mine ? 'you lose' : `${OPP.the} loses`} ${loss} tiles.` : 'Losing it cuts nothing else.';
        html = `<b>${name} · ${who} tile</b><span>${unseen ? 'Face down' : `Strength ${t.strength}`}${top}${gold ? ' · gold: scores 2' : ''}</span><span>Joined to ${mine ? 'your' : 'their'} home. ${lose}</span>`;
        // the test copy: the opponent's weak link (was the "their weak links" toggle), on their card only
        if (!FEATURES.weakTools && !mine && opportunities(v, { anyReach: true, minLoss: 2 }).some((o) => o.key === key)) html += `<span class="tc-note">${OPP.Label} weak link: you can reach it now.</span>`;
      }
    }
    // v0.6: in my Grow step, an opponent tile a Fruit card can remove offers "Use Fruit card"
    const offer = app.cardPinned && myTurn() ? fruitOffer(v, app.session.legal, key) : null;
    if (offer) html += `${offer.note ? `<span class="tc-note">${offer.note}</span>` : ''}<button type="button" class="btn primary small tc-fruit" data-fruit="${key}">${offer.label}</button>`;
    tip.innerHTML = html;
    tip.hidden = false;
    tip.classList.toggle('pinned', app.cardPinned);
    const p = boardWrapPoint(key);
    const wrap = $('board-wrap').getBoundingClientRect();
    tip.setAttribute('role', app.cardPinned ? 'dialog' : 'tooltip');
    tip.setAttribute('aria-label', `Tile card: ${name}`);
    const w = Math.min(250, wrap.width - 16);
    tip.style.width = `${w}px`;
    tip.style.left = `${Math.min(Math.max(p.x - w / 2, 8), wrap.width - w - 8)}px`;
    const above = p.y > wrap.height * 0.45;
    tip.style.top = above ? '' : `${p.y + S}px`;
    tip.style.bottom = above ? `${wrap.height - p.y + S}px` : '';
  }

  const button = (text: string, cls: string, onClick: () => void, label?: string) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `btn ${cls}`;
    b.textContent = text;
    if (label) b.setAttribute('aria-label', label);
    b.addEventListener('click', () => {
      sound.unlock();
      onClick();
    });
    return b;
  };

  /** Futa04 cockpit art. The accessible name remains the action, not the drawing. */
  const controlIcon = (control: HTMLButtonElement, name: 'skip' | 'cancel' | 'clear' | 'reverse' | 'previous' | 'next') => {
    if (!IS_FUTA04) return;
    const label = control.getAttribute('aria-label') || control.textContent?.trim() || name;
    control.setAttribute('aria-label', label);
    control.title = label;
    control.classList.add('futa04-hardware-control', `futa04-control-${name}`);
    const paths: Record<typeof name, string> = {
      skip: '<path d="m5 5 7 7-7 7V5Zm8 0 7 7-7 7V5Z" fill="currentColor" stroke="none"/>',
      cancel: '<path d="M6 6 18 18M18 6 6 18"/>',
      clear: '<path d="M5 7h14M9 7V5h6v2m2 0-.7 12H7.7L7 7m3 4v5m4-5v5"/>',
      reverse: '<path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/>',
      previous: '<path d="m14.5 5-7 7 7 7"/>',
      next: '<path d="m9.5 5 7 7-7 7"/>',
    };
    control.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
  };

  function renderControls(v: View, advice: Advice | null) {
    if (!app.session) return;
    const moves = $('moves');
    moves.replaceChildren();
    $('confirm').hidden = true;
    if (!myTurn() || blocking()) {
      if (app.session.state.phase === 'GAME_OVER' && !busy() && app.gameOverDismissed) {
        moves.append(
          button('Results', 'ghost', () => {
            app.gameOverDismissed = false;
            render();
          }),
          button('Rematch', 'primary', () => startGame(randomSeed())),
        );
      }
      return;
    }
    const legal = app.session.legal;
    const sel = app.session.sel;
    const pending = app.session.pending;
    const anySel = sel.card !== null || sel.kind !== null || sel.hex !== null;
    const coachKind = advice && advice.action.t === 'Bloom' ? kindOf(advice.action) : null;

    if (v.phase === 'DRAW') {
      // Nothing here: the two piles glow and say "Tap to draw" / "Tap to take".
    } else if (v.phase === 'ACT' && !grewThisTurn() && skipPlan(legal, v.hand.length, app.settings.autoSkip && app.session.state !== app.skippedFrom).kind === 'ask') {
      // Step 2, auto-skip off (or after an Undo of a skip): why nothing can be played, and Continue
      // (v0.8: only for a truly empty Grow step; after a sprout or a Fruit card it is "Throw a card")
      const end = legal.find((a) => a.t === 'EndAct')!;
      const note = document.createElement('span');
      note.className = 'note empty-reason';
      // positioning pass: one short line in the centre column; the full reason on hover and for
      // screen readers
      note.textContent = NOTHING_TO_PLAY;
      note.title = `${NOTHING_TO_PLAY}. ${emptyReason(v.hand)}`;
      note.setAttribute('aria-label', note.title);
      moves.append(note, button('Continue', 'primary empty-continue', () => humanPlay(end), 'Continue to the Throw step'));
    } else if (v.phase === 'ACT') {
      // Sprout first: tapping a card picks it. Say so while nothing is picked.
      const grow = growControls(legal);
      const kindButtons = moveButtons(v, legal, sel, IS_FUTA04);
      // two or more ways to bloom: one "Bloom" button opens the list of choices (they never
      // crowd the row or run off the screen); a single way gets its own button
      const many = kindButtons.length > 1;
      let host: HTMLElement = moves;
      if (!many && (!IS_FUTA04 || !sel.kind?.startsWith('bloom-'))) app.bloomMenu = false;
      if (many) {
        const chosen = kindButtons.find((k) => sel.kind === k.kind);
        const toggle = button(chosen ? shortKindLabel(chosen.kind) : BLOOM.Name, `kind bloom-toggle${chosen || app.bloomMenu ? ' on' : ''}`, () => {
          app.bloomMenu = !app.bloomMenu;
          render();
        });
        const sub = document.createElement('small');
        sub.className = 'kind-keep';
        sub.textContent = BLOOM.choices(kindButtons.length);
        toggle.append(sub);
        if (IS_FUTA04) renderBloomIcons(toggle, chosen?.kind ?? kindButtons[0]!.kind, v, true);
        toggle.setAttribute('aria-haspopup', 'menu');
        toggle.setAttribute('aria-expanded', String(app.bloomMenu));
        moves.append(toggle);
        const panel = document.createElement('div');
        panel.className = 'bloom-options';
        panel.setAttribute('role', 'menu');
        panel.hidden = !app.bloomMenu;
        moves.append(panel);
        host = panel;
      }
      for (const k of kindButtons) {
        const on = sel.kind === k.kind;
        // two or more share the row: short words, so they fit beside the piles on a phone
        const b = button(k.label, `kind${on ? ' on' : ''}${coachKind === k.kind && !anySel ? ' coach-glow' : ''}`, () => {
          if (IS_FUTA04 && k.kind.startsWith('bloom-') && !k.kind.startsWith('bloom-mega-')) {
            // Menu / smart-bloom pick: enter the recipe; optional mini-card pick is first tile.
            const picked = Number(b.dataset.bloomCard);
            const cardId = Number.isFinite(picked) ? picked : app.session!.sel.card;
            delete b.dataset.bloomCard;
            beginBloomKind(k.kind, cardId);
            app.smartCockpit?.hint('BLOOM');
            render();
            return;
          }
          app.bloomMenu = false;
          app.session!.tapKind(k.kind);
          render();
        });
        b.dataset.kind = k.kind;
        b.dataset.kinds = k.kinds.join(' ');
        if (many) {
          b.setAttribute('role', 'menuitemradio');
          // the cards it uses, so two "Bloom 4 tiles" are told apart (numbers in their suit colours)
          const cards = kindCards(k.kind)
            .map((id) => v.hand.find((c) => c.id === id))
            .filter((c): c is NonNullable<typeof c> => !!c)
            .sort((x, y) => x.rank - y.rank || (x.suit ?? 0) - (y.suit ?? 0));
          const nums = document.createElement('span');
          nums.className = 'kind-cards';
          nums.innerHTML = cards.map((c) => `<b class="${suitClass(c)}">${c.rank}</b>`).join('');
          b.prepend(nums);
          b.setAttribute('aria-label', `${k.label}: ${cards.map((c) => c.rank).join(', ')}`);
        }
        b.setAttribute('aria-pressed', String(on));
        if (IS_FUTA04) renderBloomIcons(b, k.kind, v, !many && (on || kindCards(k.kind).length > 4));
        host.append(b);
      }
      if (IS_FUTA04 && !many && sel.kind?.startsWith('bloom-') && kindButtons.length) {
        const chosenButton = moves.querySelector<HTMLButtonElement>('[data-kind]')!;
        const toggle = button('', 'kind bloom-toggle on', () => { app.bloomMenu = !app.bloomMenu; render(); });
        renderBloomIcons(toggle, sel.kind, v, true);
        toggle.setAttribute('aria-haspopup', 'menu');
        toggle.setAttribute('aria-expanded', String(app.bloomMenu));
        const panel = document.createElement('div'); panel.className = 'bloom-options';
        panel.setAttribute('role', 'menu'); panel.hidden = !app.bloomMenu;
        moves.replaceChild(toggle, chosenButton); panel.append(chosenButton); moves.append(panel);
      }
      // Done growing: the next step is throwing a card (or, with an empty hand, the turn just ends).
      const end = legal.find((a) => a.t === 'EndAct');
      const bloomStill = IS_FUTA04 && legal.some(a => a.t === 'Bloom' || a.t === 'MegaBomb');
      const skipLabel = v.hand.length > 0
        ? IS_FUTA04 && grow.throwButton && bloomStill ? 'skip?' : IS_FUTA04 ? 'Skip' : 'Throw a card'
        : 'End turn';
      // Tutorial: hide Skip during Grow teaching — show it again on EndAct steps (STAY JOINED, etc.).
      const tutLesson = app.coach.tutorial ? tutorialLesson(app.coach.tutorial.chapter, app.coach.tutorial.step) : null;
      const hideTutSkip = !!tutLesson && tutLesson.action !== 'EndAct' && tutLesson.action !== 'FreeTurn';
      if (end && !pending && grow.throwButton && !hideTutSkip) moves.append(button(skipLabel, `end ${anySel ? 'ghost' : 'primary'}${IS_FUTA04 && v.hand.length > 0 ? ' futa04-skip' : ''}${advice?.action.t === 'EndAct' || tutLesson?.action === 'EndAct' ? ' coach-glow' : ''}`, () => humanPlay(end), `${skipLabel}: skip bloom and throw a card`));
      // Sprouting stays optional in the rules: a small link skips it and goes on to Throw.
      if (end && !pending && grow.skipLink && !anySel && !hideTutSkip) moves.append(button(IS_FUTA04 ? 'Skip' : SPROUT.skip, `link end skip${IS_FUTA04 ? ' futa04-skip' : ''}${advice?.action.t === 'EndAct' || tutLesson?.action === 'EndAct' ? ' coach-glow' : ''}`, () => humanPlay(end), SPROUT.skipTitle));
    } else if (v.phase === 'DISCARD') {
      // (the hint line says "Tap a card to throw it")
    } else {
      for (const a of legal) {
        if (isBoardAction(a) || a.t === 'Discard') continue;
        moves.append(button(a.t === 'Continue' ? 'End turn' : a.t === 'Knock' ? 'Knock' : a.t, 'primary', () => humanPlay(a)));
      }
    }
    if (IS_FUTA04 && sel.kind?.startsWith('bloom-') && !app.coach.tutorial) {
      const end = legal.find(a => a.t === 'EndAct');
      if (end && !moves.querySelector('.end')) moves.append(button(grewThisTurn() ? 'skip?' : 'Skip', 'end futa04-skip', () => humanPlay(end), 'Skip bloom and throw a card'));
    }
    // Tutorial explanation steps: the cockpit's » doubles as Next (the cockpit mirrors #moves)
    const nextLesson = app.coach.tutorial ? tutorialLesson(app.coach.tutorial.chapter, app.coach.tutorial.step) : null;
    if (nextLesson?.action === 'Next') moves.append(button('Next', 'end futa04-skip tutorial-next', () => tutorialNext(), 'Next'));
    const dc = drawCombo();
    if (dc && !pending) {
      if (app.draw.shape.length > 0 || app.draw.suggested) moves.append(button('Clear', 'ghost draw-clear', () => app.cancelDraw(), 'Clear the shape'));
      // a run: which end gets the lowest number (a set has one number: no toggle)
      if (dc.run) {
        const b = button('Reverse', `ghost draw-reverse${app.draw.reverse ? ' on' : ''}`, () => app.toggleReverse(), 'Reverse the numbers: highest on the first hex');
        b.setAttribute('aria-pressed', String(app.draw.reverse));
        moves.append(b);
      }
    }
    if (dc && app.settings.placementList) {
      // an opt-in accessibility list: step through every legal placement of this combo
      const all = dc.actions;
      const i = Math.max(0, all.findIndex((a) => JSON.stringify(a) === JSON.stringify(pending)));
      const step = (d: number) => {
        const k = pending ? (i + d + all.length) % all.length : d > 0 ? 0 : all.length - 1;
        if (IS_FUTA04) {
          app.draw = { ...app.DRAW0 };
          board.ghost(null);
        }
        app.session!.preset(all[k]!);
        render();
      };
      moves.append(button('◀', 'ghost list-prev', () => step(-1), 'Previous placement'));
      const lab = document.createElement('span');
      lab.className = 'list-pos';
      lab.textContent = pending ? `Placement ${i + 1} of ${all.length}` : `${all.length} placements`;
      moves.append(lab);
      moves.append(button('▶', 'ghost list-next', () => step(1), 'Next placement'));
    }
    if (anySel && (!pending || IS_FUTA04)) moves.append(button('Cancel', 'ghost cancel', () => cancelSel()));

    if (IS_FUTA04 && dc) {
      const panel = moves.querySelector<HTMLElement>('.bloom-options');
      if (panel) for (const control of [...moves.children]) {
        if (control.matches('.draw-clear, .draw-reverse, .list-prev, .list-pos, .list-next, .cancel')) panel.append(control);
      }
    }
    if (IS_FUTA04) {
      for (const [selector, name] of [
        ['.futa04-skip', 'skip'], ['.cancel', 'cancel'], ['.draw-clear', 'clear'],
        ['.draw-reverse', 'reverse'], ['.list-prev', 'previous'], ['.list-next', 'next'],
      ] as const) {
        for (const control of moves.querySelectorAll<HTMLButtonElement>(selector)) controlIcon(control, name);
      }
    }
    if (pending) {
      const pv = previewMove(v, pending);
      $('confirm-chip').textContent = pv ? pv.chip : pending.t === 'Discard' ? `Discard ${cardName(v.hand.find((c) => c.id === pending.card)!)}` : '';
      $('confirm-play').textContent = pending.t === 'Discard' && discardEndsTurn(v) ? 'Discard & end turn' : pending.t === 'Discard' ? 'Discard' : 'Confirm';
      // Overhaul item 8: the risks that made this move ask (icons + short lines); else the old note
      const risks = (() => {
        const f = forecastMove(v, pending);
        return f ? riskLines(f) : [];
      })();
      renderRisks(risks);
      const warn = $('confirm-warn');
      const quiet = risks.length > 0 || (!pv?.warning && !pv?.note);
      warn.hidden = quiet;
      warn.textContent = quiet ? '' : (pv?.warning ?? pv?.note ?? '');
      warn.classList.toggle('note', !pv?.warning && !!pv?.note);
      // Polish pass 3: previewing a Sprout onto an opponent tile? A small "i" opens its tile card,
      // so Fruit stays reachable while a card is picked.
      const info = $('confirm-info');
      const onOpp = pending.t === 'Sprout' && v.board[coordKey(pending.coord)]?.owner === BOT;
      info.hidden = !onOpp || fruitOffer(v, legal, coordKey((pending as Extract<Action, { t: 'Sprout' }>).coord)) === null;
      if (!info.hidden) info.dataset.key = coordKey((pending as Extract<Action, { t: 'Sprout' }>).coord);
      // the test copy: no Confirm box (a second tap on the card or the hex places the move)
      $('confirm').hidden = FEATURES.tapAgain;
    }
  }

  /** Futa04 keeps the actual rank/suit combinations and accessible names, without instruction prose. */
  function renderBloomIcons(button: HTMLButtonElement, kind: string, v: View, compact = false) {
    const cards = kindCards(kind).map(id => v.hand.find(c => c.id === id)).filter(c => !!c);
    const icons = document.createElement('span');
    icons.className = 'futa04-combination';
    icons.dataset.n = String(cards.length); // (the cockpit lays it out by its number of cards)
    icons.setAttribute('aria-hidden', 'true');
    icons.innerHTML = cards.map(c => `<span class="futa04-mini-card ${suitClass(c!)}" data-card="${c!.id}">${cardFace(c!)}</span>`).join('');
    button.replaceChildren(icons);
    // Show the actual combination in the cockpit, including the selected Bloom.
    if (compact) button.classList.add('futa04-compact-control');
    button.setAttribute('aria-label', `${shortKindLabel(kind)}: ${cards.map(c => cardName(c!)).join(', ')}`);
  }

  /** The forecast bar's risk lines (overhaul item 8): one icon and short line each. */
  function renderRisks(risks: ReturnType<typeof riskLines>) {
    const box = $('confirm-risks');
    box.replaceChildren(
      ...risks.map((r) => {
        const li = document.createElement('li');
        li.className = `risk risk-${r.reason}`;
        const i = document.createElement('span');
        i.className = 'risk-icon';
        i.setAttribute('aria-hidden', 'true');
        i.textContent = r.icon;
        li.append(i, document.createTextNode(r.text));
        return li;
      }),
    );
    box.hidden = risks.length === 0;
  }


  /** First-time tips for Fruit and Strengthen: shown once, until dismissed (re-open from How to play). */
  function renderFirstTip(v: View) {
    const card = $('first-tip');
    if (!app.session || app.coach.tutorial || (app.openSheet && (!IS_FUTA04 || app.openSheet.id !== 'sheet-futa04-help'))) {
      card.hidden = true;
      return;
    }
    if (!app.tipOpen && myTurn() && !busy() && v.phase === 'ACT') {
      if (!app.tipsSeen.draw && drawCombo()) app.tipOpen = 'draw';
      else if (!app.tipsSeen.fruit && v.hand.some((c) => c.suit === null)) app.tipOpen = 'fruit';
      else if (!app.tipsSeen.strengthen && app.session.sel.card !== null && [...targetKinds(v, app.session.legal, app.session.sel).values()].includes('strengthen')) app.tipOpen = 'strengthen';
    }
    // An explicitly opened lesson (the How to sheet) belongs to the player, not to the moment: a
    // background render must never close it just because it is not their ACT turn right now.
    const openedByPlayer = IS_FUTA04 && app.openSheet?.id === 'sheet-futa04-help' && !!app.tipOpen;
    card.hidden = !app.tipOpen || (!openedByPlayer && IS_FUTA04 && (!myTurn() || busy() || v.phase !== 'ACT'));
    if (!app.tipOpen) return;
    $('first-tip-title').textContent = TIPS[app.tipOpen].title;
    $('first-tip-text').textContent = say(TIPS[app.tipOpen].text);
    $('first-tip-demo').hidden = app.tipOpen !== 'draw';
  }

  /** Let the familiar Throw motion finish a scripted turn without another lesson. */
  function scheduleTutorialRoutineThrow(stepKey: string) {
    if (app.tutorialRoutineThrowKey === stepKey) return;
    app.tutorialRoutineThrowKey = stepKey;
    const currentEpoch = app.epoch;
    void idle().then(async () => {
      if (currentEpoch !== app.epoch || !app.coach.tutorial ||
        `${app.coach.tutorial.chapter}:${app.coach.tutorial.step}` !== stepKey) return;
      if (app.openSheet) { app.tutorialRoutineThrowKey = ''; return; }
      if (app.session?.state.phase === 'ACT') {
        const end = app.session.legal.find(action => action.t === 'EndAct');
        if (end) {
          // Scripted tutorial beat: the APP throws, so it is not a stop the player can "take back".
          const played = app.session.play(end, HUMAN, { auto: true });
          if (played) afterPlay(played, HUMAN, null);
        }
        await idle();
      }
      if (currentEpoch !== app.epoch || !app.coach.tutorial ||
        `${app.coach.tutorial.chapter}:${app.coach.tutorial.step}` !== stepKey) return;
      if (app.openSheet) { app.tutorialRoutineThrowKey = ''; return; }
      const discard = app.session?.legal.find(action => action.t === 'Discard');
      if (discard) humanPlay(discard);
    });
  }

  /** The single hand card the current tutorial step asks for (before it is picked), or null. */
  /**
   * Levels 1-10: the one card the light points at, so it is lifted out of the fan and alone in the
   * glow. It is read from the live beat (this runs before the lesson render), and it is never lifted
   * at the SILENT tier — the light is off, so the card rests with the fan.
   */
  function lessonSingleCardId(): number | null {
    const lesson = lessonActive();
    if (!lesson || !app.session || guidanceOff() || !myTurn() || busy()) return null;
    if (!goalReachable(lesson, app.session.state)) return null;
    const beat = lessonBeat(lesson, app.session.state, lessonCtx());
    if (beat?.lit.t !== 'card' || (beat.idleOnly && !app.lessonIdle)) return null;
    if (!beat.explain && !beat.hello && !beat.status && beat.kind) {
      const tier = displayTier({
        mastery: app.lessonMastery, kind: beat.kind, level: lesson.level, newActions: lesson.newActions,
        safety: app.lessonIdleStage, escalation: app.lessonEscalated,
      });
      if (tier === 'silent') return null;
    }
    return beat.lit.id;
  }

  function tutorialSingleCardId(): number | null {
    const progress = app.coach.tutorial;
    if (!progress || !app.session || app.session.sel.card !== null) return null;
    const lesson = tutorialLesson(progress.chapter, progress.step);
    if (!lesson || (lesson.focus !== 'card' && lesson.focus !== 'tile')) return null;
    if (lesson.focus === 'tile' && !lesson.tile) return null;
    const hand = app.session.view.hand;
    const card = lesson.cardId != null
      ? hand.find(c => c.id === lesson.cardId)
      : lesson.card
        ? hand.find(c => c.suit === lesson.card![0] && c.rank === lesson.card![1])
        : lesson.focus === 'card' ? hand[0] : hand.find(c => c.suit === null);
    return card?.id ?? null;
  }

  function renderTutorial() {
    const progress=app.coach.tutorial;
    if (!progress || !app.session || !app.glassSurface) {
      app.tutorialGate?.clear();
      return;
    }
    const lesson=tutorialLesson(progress.chapter,progress.step);
    if (!lesson) return;
    const stepKey = `${progress.chapter}:${progress.step}`;
    if (lesson.autoDiscard) {
      app.glassSurface.hide();
      app.tutorialGate?.set(allowedSelectorsForLesson(null, '', 'busy'), 'busy');
      scheduleTutorialRoutineThrow(stepKey);
      return;
    }
    const selected=app.session.sel.card;
    const selectingBloom=!!app.session.sel.kind?.startsWith('bloom-');
    const title = lesson.instruction;
    const body = lesson.why;
    // Rounded-rect highlight targets. Card→tile lessons: whole hand first, then the tile.
    let selector='';
    if (lesson.focus==='explainer') {
      selector = '#futasaku-glass [data-tut="next"]';
    } else if (lesson.focus==='hand' || lesson.action === 'Discard') {
      // Throw: union hand + discard pile. Grow-from-hand: hand first, then the tile.
      if (lesson.action === 'Discard') selector = '#hand .card, #discard';
      else if (selected!==null && lesson.tile) {
        selector=`#board .hex-cell[data-key="${coordKey(lesson.tile)}"]`;
      } else selector='#hand .card';
    } else if (lesson.focus==='deck') { selector='#deck'; }
    else if (lesson.focus==='discard') { selector='#discard'; }
    else if (lesson.focus==='context') { selector='#smart-context'; }
    else if (lesson.focus==='card') {
      const card = lesson.cardId != null
        ? app.session.view.hand.find(c=>c.id===lesson.cardId)
        : lesson.card
          ? app.session.view.hand.find(c=>c.suit===lesson.card![0]&&c.rank===lesson.card![1])
          : app.session.view.hand[0];
      if (card) selector=`#hand .card[data-card="${card.id}"]`;
    } else if (lesson.focus==='bloom') {
      if (selectingBloom) {
        // Union planted bloom hexes + next legal tip/endpoint hexes so the glow
        // never “loses” the tile the player already painted.
        const planted = app.draw.shape.length
          ? [...app.draw.shape]
          : app.draw.desk.phase === 'live' && app.draw.desk.start
            ? [app.draw.desk.start]
            : [];
        const tipKeys = [...document.querySelectorAll<SVGElement>('#board .target[data-key]')]
          .map(el => el.getAttribute('data-key'))
          .filter((k): k is string => !!k);
        const keys = [...new Set([
          ...planted,
          ...tipKeys,
          ...(lesson.tile ? [coordKey(lesson.tile)] : []),
        ])];
        selector = keys.length
          ? keys.map(k => `#board .hex-cell[data-key="${k}"]`).join(', ')
          : '#board .target, #board .ghost.draw-ghost';
      } else { selector='#smart-bloom-button'; }
    } else if (lesson.focus==='home' && lesson.tile) {
      selector=`#board .hex-cell[data-key="${coordKey(lesson.tile)}"]`;
    } else if (lesson.focus==='button') {
      const map: Record<string,string> = {
        deck:'#deck', discard:'#discard', sort:'#hand-sort', undo:'#tool-undo',
        score:'#race', intel:'#futa04-help-button', display:'#smart-led',
      };
      const id = lesson.button ?? lesson.id;
      selector = map[id] ?? `[data-tutorial-btn="${id}"]`;
    } else if (lesson.focus==='tile' && lesson.tile) {
      const wanted=lesson.cardId != null
        ? app.session.view.hand.find(c=>c.id===lesson.cardId)
        : lesson.card
          ? app.session.view.hand.find(c=>c.suit===lesson.card![0]&&c.rank===lesson.card![1])
          : app.session.view.hand.find(c=>c.suit===null);
      if (selected!==wanted?.id && wanted) selector=`#hand .card[data-card="${wanted.id}"]`;
      else selector=`#board .hex-cell[data-key="${coordKey(lesson.tile)}"]`;
    }
    app.tutorialTargetSelector = selector;
    const lockedBusy = busy() || app.tutorialTransitionPending
      || lesson.action === 'Opponent'
      || (lesson.action !== 'FreeTurn' && !myTurn());
    let cta = lesson.cta ?? (lesson.action === 'Next' ? 'NEXT' : undefined);
    if (lesson.action === 'Discard' && app.session.pending?.t === 'Discard') {
      cta = 'TAP IT AGAIN';
    } else if (lesson.action === 'MegaBomb' && (selectingBloom || selected !== null)) {
      // The Blast plays on this one tap (like Grow/Bloom), so there is no "TAP AGAIN": after the tap
      // the step advances. A second tap is never asked for.
      cta = 'TAP TILE';
    } else if ((lesson.focus === 'hand' || lesson.focus === 'tile') && selected !== null && lesson.tile) {
      cta = 'TAP TILE';
    } else if (lesson.focus === 'hand' && selected === null && lesson.action !== 'EndAct') {
      cta = lesson.cta || 'TAP A CARD';
    } else if (lesson.focus === 'bloom' && selectingBloom && lesson.action !== 'MegaBomb') {
      cta = 'TAP TILE';
    } else if (lesson.action === 'PlayFruit' && selected !== null) {
      cta = 'TAP TILE';
    }
    // Free play: the glass keeps one line for the current step (Draw → Grow → Throw).
    if (lesson.action === 'FreeTurn') {
      syncTutorialGate();
      const guide = freeTurnGuideNow();
      const freeKey = `free:${guide.title}:${guide.line}`;
      if (app.tutorialDisplayKey !== freeKey || app.glassSurface.mode?.() !== 'tutorial') {
        app.tutorialDisplayKey = freeKey;
        app.glassSurface.tutorial(guide.title, progress.chapter, [], {
          shape: 'none',
          stepKey: freeKey,
          why: guide.line,
          chapterCount: TUTORIAL_CHAPTER_COUNT,
          reduceMotion: app.settings.reduceMotion,
          buttons: {
            previous: progress.step > 0 || previousTutorialChapter(progress.chapter, progress.track) !== null,
            next: false,
            playReal: false,
          },
          handlers: {
            onPrevious: tutorialPrevious,
          },
        });
      }
      app.glassSurface.hideFocus?.();
      return;
    }
    const key=`${stepKey}:${selected}:${app.session.sel.kind}:${app.session.pending?.t ?? ''}:${selector}:${lockedBusy?'1':'0'}:${app.tutorialStatus ?? ''}:${cta ?? ''}`;
    if (app.tutorialDisplayKey!==key) {
      app.tutorialDisplayKey=key;
      const showIdle = document.getElementById('tutorial-focus')?.dataset.bob === 'hard';
      const showNext = lesson.action === 'Next' || !!cta;
      const nextLabel = lesson.action === 'Next' || lesson.action === 'EndAct'
        ? (lesson.cta || 'NEXT')
        : (cta || 'NEXT');
      const nextBlink = lesson.action === 'Next';
      const bloomDemo = !!lesson.bloomDemo;
      if (lockedBusy) {
        app.glassSurface.tutorial(app.tutorialStatus ?? title, progress.chapter, [], {
          shape: 'none',
          stepKey,
          chapterCount: TUTORIAL_CHAPTER_COUNT,
          reduceMotion: app.settings.reduceMotion,
          bloomDemo,
          ...(app.tutorialStatus ? { status: app.tutorialStatus } : {}),
          // their turn keeps its title and one line under it
          ...(lesson.action === 'Opponent' && body && !app.tutorialStatus ? { why: body } : {}),
          buttons: {
            previous: progress.step > 0 || previousTutorialChapter(progress.chapter, progress.track) !== null,
            next: false,
          },
          handlers: {
            onPrevious: tutorialPrevious,
          },
        });
        app.glassSurface.hideFocus?.();
        app.tutorialLookTapCleanup?.();
        app.tutorialLookTapCleanup = null;
      } else {
        app.glassSurface.tutorial(app.tutorialStatus ?? title, progress.chapter, selector ? [selector] : [], {
          shape: 'pill',
          stepKey,
          ...(body != null && !app.tutorialStatus ? { why: body } : {}),
          chapterCount: TUTORIAL_CHAPTER_COUNT,
          reduceMotion: app.settings.reduceMotion,
          bloomDemo,
          arrow: true,
          ...(app.tutorialStatus && /Clean|Nice|There it is|Easy/.test(app.tutorialStatus) ? { praise: app.tutorialStatus } : {}),
          ...(app.tutorialStatus && !/Clean|Nice|There it is|Easy/.test(app.tutorialStatus) ? { status: app.tutorialStatus } : {}),
          idleHard: showIdle,
          buttons: {
            previous: progress.step > 0 || previousTutorialChapter(progress.chapter, progress.track) !== null,
            next: showNext,
            nextLabel,
            nextBlink,
            playReal: false,
          },
          handlers: {
            onPrevious: tutorialPrevious,
            onNext: () => {
              if (lesson.action === 'Next') tutorialNext();
              else if (lesson.action === 'EndAct') {
                const endBtn = document.querySelector<HTMLButtonElement>('#moves .end, #moves .futa04-skip, #smart-context:not(:disabled)');
                if (endBtn && !endBtn.disabled) endBtn.click();
                else app.glassSurface?.nudge();
              } else if (lesson.action === 'Bloom' || lesson.action === 'MegaBomb') {
                if (!tutorialAssistBloom(lesson.action)) app.glassSurface?.nudge();
              } else app.glassSurface?.nudge();
            },
            onPlayReal: () => { releaseTutorialLock(); store.remove(SAVE_KEY); app.coach = freshCoach(); showScreen('menu'); },
          },
        });
        armTutorialIdle();
        armTutorialLookTap(lesson, selector);
      }
    } else app.glassSurface.refresh();
    syncTutorialGate();
  }

  function showTip(id: FirstTip) {
    app.tipOpen = id;
    sheet(null);
    render();
    if (IS_FUTA04 && app.futa04Help) {
      // How to play can open before a game exists; fill this explicit lesson directly.
      $('first-tip-title').textContent = TIPS[id].title;
      $('first-tip-text').textContent = say(TIPS[id].text);
      $('first-tip-demo').hidden = id !== 'draw';
      $('first-tip').hidden = false;
      app.futa04Help.open('tip');
    }
  }

  /**
   * Phase 4: the idle breath is CSS-only, but it must not move under a finger. A pointer pressed on
   * the hand (or a tab that went away, a sheet, a pause) holds it; releasing resumes the same phase.
   * The lesson's lit breath follows the very same hold, so a hidden tab or a pause freezes it too.
   */
  let breathPointers = 0;
  function syncBreathHold() {
    const hold = breathPointers > 0 || document.hidden || app.paused || !!app.openSheet || !!$('game').hidden;
    document.getElementById('hand')?.classList.toggle('breath-hold', hold);
    app.lessonBreath?.hold(hold);
  }
  function installHandBreath(hand: HTMLElement) {
    hand.addEventListener('pointerdown', () => {
      breathPointers++;
      syncBreathHold();
    }, { capture: true, passive: true });
    const release = () => {
      if (!breathPointers) return;
      breathPointers = Math.max(0, breathPointers - 1);
      syncBreathHold();
    };
    window.addEventListener('pointerup', release, { passive: true });
    window.addEventListener('pointercancel', release, { passive: true });
    window.addEventListener('blur', () => {
      breathPointers = 0;
      syncBreathHold();
    });
    document.addEventListener('visibilitychange', syncBreathHold);
  }
  return { showTip, syncAmbient, syncBreathHold, grewThisTurn, renderBoard, renderControls, renderFirstTip, renderTutorial, hintCtx, tutorialSingleCardId, lessonSingleCardId, refreshBoardDrag, renderTooltip, installHandBreath };
}
