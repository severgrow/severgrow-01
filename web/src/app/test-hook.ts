// The read-only hook for the automated browser tests (`window.__severgrow`; nothing is sent
// anywhere): the state, the selection, the lesson, the online gate, the animation and timing logs,
// the replay's clock and the few test-only actions the suites drive. Moved out of main.ts unchanged
// and mounted where it used to run. `app` carries main.ts's functions and getters (setters where
// these write) for its live state; nothing here keeps a copy.
import type { BotLevel } from '../../../src/bots/levels.js';
import { currentLevel } from '../../../src/campaign/index.js';
import type { CampaignProgress } from '../../../src/campaign/index.js';
import type { Action, Player } from '../../../src/engine/index.js';
import type { Advice } from '../../../src/playtest/coach.js';
import type { BlitzPractice } from '../blitz/practice.js';
import { IS_FUTA04 } from '../channel.js';
import { suggestMove } from '../lessons/lessons.js';
import type { Beat, Lesson } from '../lessons/lessons.js';
import type { LessonTier, PowerKind } from '../lessons/mastery.js';
import type { AnimQueue } from '../logic/anim.js';
import type { InstallPromptHandle } from '../logic/install.js';
import type { ParticleBudget } from '../logic/juice.js';
import { feel } from '../logic/perf.js';
import { speedSummary } from '../platform/speed-watch.js';
import { scheduler } from '../logic/scheduler.js';
import type { Played, Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { clearTiming, timingEnabled, timingLog } from '../logic/timing.js';
import type { TutorialGate } from '../logic/tutorial-gate.js';
import { getOnlineSession, isOnlineDuel } from '../online/duel-runtime.js';
import { offerLand } from '../win-scene/my-land.js';
import { planetSnapshot } from '../online/world-planet.js';
import { spaceBackdrop } from '../player/space-backdrop.js';
import type { ReplayHandle } from '../replay/player.js';
import type { BoardView } from '../ui/board.js';
import type { Sound } from '../ui/sound.js';
import type { AnimMark, CoachProgress, DrawUi } from './shared.js';

export type TestHookHooks = {
  readonly afterPlay: (p: Played, by: Player, advice: Advice | null) => void;
  readonly animMarks: AnimMark[];
  readonly appReady: boolean;
  readonly beginBloomKind: (kind: string, cardId?: number | null) => boolean;
  readonly blitz: BlitzPractice | null;
  readonly blitzMap: number | null;
  readonly blitzMatch: boolean;
  readonly board: BoardView;
  readonly busy: () => boolean;
  readonly campaignProgress: CampaignProgress;
  readonly coach: CoachProgress;
  readonly draw: DrawUi;
  readonly exitTutorial: () => void;
  readonly gameLevel: BotLevel;
  goSeedSettled: boolean;
  goSeedShown: string | null;
  readonly handSettled: boolean;
  readonly injectStall: () => void;
  readonly installPrompt: InstallPromptHandle;
  readonly lessonActive: () => Lesson | null;
  readonly lessonAnswerSeq: number;
  readonly lessonAnswerText: string;
  readonly lessonBeatNow: Beat | null;
  readonly lessonExplainAt: number;
  readonly lessonFloorAcks: number;
  readonly lessonIdle: boolean;
  readonly lessonIdleStage: 0 | 1 | 2 | 3;
  readonly lessonPowerSeen: Set<PowerKind>;
  readonly lessonSeen: Set<string>;
  readonly lessonShownKey: string;
  readonly lessonStageActive: () => boolean;
  readonly lessonStageUntil: number;
  readonly lessonTierShown: LessonTier;
  readonly paintGoSeeds: () => void;
  readonly particles: ParticleBudget;
  readonly pumping: boolean;
  readonly queue: AnimQueue;
  readonly render: () => void;
  readonly renderCosts: { kind: 'full' | 'tile'; ms: number }[];
  readonly replayPlayer: ReplayHandle | null;
  readonly revealProgress: number;
  readonly revealWatchdog: number;
  seedRewardMessage: string;
  readonly session: Session | null;
  readonly settings: Settings;
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly sound: Sound;
  stallRelease: (() => void) | null;
  readonly tutorialGate: TutorialGate | null;
  readonly tutorialNext: () => void;
  readonly warmDiag: { cold: boolean; waitedMs: number } | null;
};

export function mountTestHook(app: TestHookHooks) {
  const {
    afterPlay, animMarks, beginBloomKind, board, busy, exitTutorial, injectStall, lessonActive,
    lessonStageActive, paintGoSeeds, particles, render, renderCosts, sound, tutorialNext,
  } = app;

  (window as unknown as Record<string, unknown>).__severgrow = {
    state: () => app.session?.state ?? null,
    pending: () => app.session?.pending ?? null,
    /** The live tap selection (the same object offline uses), for interaction tests. */
    sel: () => (app.session?.sel ? { ...app.session.sel } : null),
    /** The Bloom being painted right now (the tentative shape, the same one the ghost paints). */
    drawShape: () => ({ shape: [...app.draw.shape], reverse: app.draw.reverse, msg: app.draw.msg, desk: app.draw.desk.phase }),
    /** The legal moves the page is offering right now (display coords), for interaction tests. */
    legal: () => (app.session ? [...app.session.legal] : []),
    // Online the source of truth is the OnlineSession's draft, not the offline Session the page
    // rebuilds after every move (which never sees the online draft, so it always read false).
    canUndo: () => (isOnlineDuel() ? !!getOnlineSession()?.canUndo : !!app.session?.canUndo),
    /** tests only: pick this exact Bloom card group (the button picks its family's usual one) */
    pickKind: (kind: string) => {
      if (!app.session) return;
      if (IS_FUTA04 && kind.startsWith('bloom-') && !kind.startsWith('bloom-mega-')) {
        beginBloomKind(kind, app.session.sel.card);
        render();
        return;
      }
      app.session.sel = { ...app.session.sel, kind, ...(IS_FUTA04 ? { hex: null } : {}) };
      render();
    },
    /** tests only (filmstrip): play this action for this player, as if chosen */
    playFor: (a: Action, who: Player) => {
      const p = app.session?.play(a, who);
      if (p) afterPlay(p, who, null);
      return !!p;
    },
    settings: () => ({ ...app.settings }),
    /** THE PLANET (/test/ only): null when the Territory shows the flat map. */
    planet: () => planetSnapshot(),
    /** The space backdrop (0.75): whether its stars slide, how often it has redrawn, whether it shows. */
    space: () => spaceBackdrop()?.snapshot() ?? null,
    /** The campaign place the page is on, as the menu's LEVEL <n> reads it (tests/screenshots). */
    campaignLevel: () => currentLevel(app.campaignProgress).number,
    /**
     * EXPERIMENTAL Blitz (/test/ only): null when the feature is off (futa04, the live root, any other
     * channel). `active` marks the current offline match as a Blitz one, `map` is its campaign board
     * (30-70), `botLevel` the level this match started at and `nextBotLevel` the ladder's next one.
     */
    blitz: () => (app.blitz ? {
      active: app.blitzMatch,
      map: app.blitzMap,
      botLevel: app.gameLevel,
      nextBotLevel: app.blitz.botLevel(),
      ...app.blitz.status(),
    } : null),
    busy: () => busy(),
    /** tests only: repaint the cockpit from the current step (no game input, no state change) */
    cockpitSync: () => app.smartCockpit?.sync(),
    /** Tests: the tiles the winning planet shows as mine and as others', seen from my home (win-scene/my-land.ts). */
    planetLand: (mine: string[], others: Record<string, string> = {}) => offerLand(() => ({ mine: new Set(mine), others: new Map(Object.entries(others)) })),
    /** Read-only sound diagnostics: the pre-rendered bank's size and the last cues played. */
    soundBank: () => sound.bankStats(),
    soundLog: () => [...sound.log()],
    /** Read-only: the game's music (music/player.ts): running, sections alive, the furthest asked for. */
    music: () => sound.musicStats(),
    /** tests only: play a named cue through the real sound gate (never mutates the game) */
    soundCue: (name: string, ...args: unknown[]) => sound.cue(name, ...args),
    /** Test-only feel harness: press latency, frame gaps, long tasks, live animations, RAF jobs. */
    feel: () => feel(scheduler.subscriberCount()),
    /** The speed recorder's summary (platform/speed-watch.ts): taps, the typical worst tap, freezes, start-up. */
    speed: () => speedSummary(),
    particles: () => ({ alive: particles.alive, peak: particles.peak }),
    world: () => board.worldStats,
    /** Tests: the cold-first-visit art warm (null before the first lesson board has been asked for). */
    warm: () => (app.warmDiag ? { ...app.warmDiag } : null),
    /** tests: tutorial focus lock */
    tutorialGate: () => app.tutorialGate ? {
      active: app.tutorialGate.isActive(),
      mode: app.tutorialGate.mode(),
      allow: app.tutorialGate.allow(),
      wouldBlock: (target: EventTarget | null) => app.tutorialGate!.wouldBlock(target),
    } : null,
    tutorial: () => app.coach.tutorial ? { ...app.coach.tutorial } : null,
    /** tests: the lesson on screen (levels 1-10): its beat, what is lit, the answer showing */
    lesson: () => {
      const l = lessonActive();
      return l ? {
        level: l.level, beat: app.lessonBeatNow, answer: app.lessonAnswerText, answers: app.lessonAnswerSeq,
        idle: app.lessonIdle, idleStage: app.lessonIdleStage, tier: app.lessonTierShown,
        /** Tests: when this explanation first appeared — the start of its reading floor (LESSON_READ_MS). */
        explainAt: app.lessonExplainAt,
        /** Tests: taps the reading floor refused, each acknowledged on screen (lessonAckFloor). */
        floorAcks: app.lessonFloorAcks,
        stage: lessonStageActive(), stageLeft: Math.max(0, Math.round(app.lessonStageUntil - performance.now())),
        handSettled: app.handSettled, shownKey: app.lessonShownKey, seen: [...app.lessonSeen], powerSeen: [...app.lessonPowerSeen],
      } : null;
    },
    /** tests: the lesson's own suggested move now (what the light would point at) */
    lessonMove: () => {
      const l = lessonActive();
      return l && app.session ? suggestMove(l, app.session.state) : null;
    },
    tutorialNext: () => tutorialNext(),
    exitTutorial: () => exitTutorial(),
    /**
     * ONLINE tests: the enemy-turn gate, read-only. `revealing` is true from the moment a completed
     * enemy turn is detected until its animation has drained; `queued` is how much is still to play.
     */
    online: () => {
      const os = getOnlineSession();
      if (!os) return null;
      const snap = os.driver.snapshot();
      return {
        matchId: snap.matchId,
        revealing: os.isRevealing,
        live: os.revealIsLive,
        myTurn: os.myTurn,
        /** The SERVER's actor/seat (never the gate): the test that both phones disagree. */
        serverActor: snap.view.actor,
        serverTurnPlayer: snap.view.turnPlayer,
        serverTurn: snap.status !== 'active' || snap.view.phase === 'GAME_OVER'
          ? 'closed'
          : snap.view.actor === snap.seat
            ? 'mine'
            : 'theirs',
        seat: os.seat,
        finished: os.finished,
        /** True when the local draft can be taken back (the source the Undo button's enable reads). */
        canUndo: os.canUndo,
        queued: app.queue.pending,
        /** Diagnostics: the revision the page has applied, and the sync engine's link state. */
        revision: snap.revision,
        /** Diagnostics: the sync engine's own revision (what its next `?since=` will be). */
        syncRevision: os.driver.sync().revision(),
        connection: snap.connection,
        /** Diagnostics: the pump's own state, so a test can prove nothing was left running. */
        pumping: app.pumping,
        watchdog: app.revealWatchdog !== 0,
        progress: app.revealProgress,
        /** The opponent's last completed turn, if a verified reconstruction of it is ready. */
        replayTurn: (() => {
          const t = os.opponentTurnReplay;
          return t ? { steps: t.steps.length, scores: [...t.scores] } : null;
        })(),
        /** Why the Replay slot is (not) offered: ok | no-turn | unverified | pending. */
        replayReason: os.turnReplayReason,
      };
    },
    /** Tests only: the board on the screen right now (the AnimQueue's own board, never the state). */
    shownBoard: () => app.queue.board,
    /** Tests/diagnostics: the animation pump's timeline (see `animLog`). Never drives the game. */
    animLog: () => animMarks.slice(),
    clearAnimLog: () => {
      animMarks.length = 0;
    },
    /** Diagnostics: how long each redraw path took (full page vs per-tile). */
    renderCosts: () => renderCosts.slice(),
    clearRenderCosts: () => {
      renderCosts.length = 0;
    },
    /** Diagnostics: the `?debug=timing` segment trace (across two pages via `wall`). */
    timing: () => timingLog(),
    clearTiming: () => clearTiming(),
    timingEnabled: () => timingEnabled(),
    /** Test-only: make the NEXT pump wait on a promise that only `releaseStall()` resolves. */
    injectStall: () => injectStall(),
    releaseStall: () => {
      const release = app.stallRelease;
      app.stallRelease = null;
      release?.();
    },
    /** Boot finished: every async UI mount is attached and the first screen is shown. */
    ready: () => app.appReady,
    /**
     * Tests only: the replay player's own clock and frame (never drives it). Null when the replay is
     * not mounted. `index` is the frame on screen, `total` the whole playback length in ms.
     */
    replay: () => app.replayPlayer?.now() ?? null,
    /** Tests only: the replay's whole frame plan (times, seats, each frame's board signature). */
    replayPlan: () => app.replayPlayer?.plan() ?? null,
    /**
     * Tests/screenshots only: one frame of the exported video (a step of its plan), painted by the
     * recorder's own painter as a PNG data URL. It never drives the replay or starts a recording.
     */
    replayVideoFrame: (step = -1) => app.replayPlayer?.videoFrame(step) ?? null,
    replayLastVideo: () => app.replayPlayer?.lastVideo() ?? null,
    /** Tests/screenshots: the install invitation's memory (games counted) and a way to show it. */
    install: () => app.installPrompt.memory(),
    showInstall: () => app.installPrompt.showNow(),
    /**
     * Tests/screenshots only: pay an award on the finish card's own Seeds line, through the very
     * paint path a win uses (so the suite measures what the player would get, not a copy of it).
     */
    seedReveal: (amount: number) => {
      app.seedRewardMessage = `+${Math.max(0, Math.floor(amount))} Seeds`;
      app.goSeedSettled = false;
      app.goSeedShown = null; // a test may ask for the same award twice; each ask is a fresh paint
      paintGoSeeds();
      return app.seedRewardMessage;
    },
  };
}
