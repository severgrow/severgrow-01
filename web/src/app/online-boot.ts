// The online start-up (phase 4-5): once the sign-in gate settles, the online lobby is installed and
// `openDuel` opens a duel on the shared board (the driver, its `onChange` replay, Resign, the match
// chat and the one-off starter lottery); live duels mount behind their flag. Moved out of main.ts
// unchanged and mounted where it used to run. `app` carries main.ts's functions and getters (setters
// where these write) for its live state; nothing here keeps a copy.
import type { ReplayPayload } from '../../../server/src/protocol.js';
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import { currentLevel } from '../../../src/campaign/index.js';
import type { CampaignLevel, CampaignProgress } from '../../../src/campaign/index.js';
import type { Player } from '../../../src/engine/index.js';
import { signInGate } from '../accounts/sign-in-gate.js';
import { warmOnlineCode } from './online-code.js';
import { IS_FUTA04 } from '../channel.js';
import { AnimQueue } from '../logic/anim.js';
import type { Step } from '../logic/anim.js';
import type { DifficultyId } from '../logic/difficulty.js';
import type { MaterialLook } from '../logic/materials.js';
import { REPLAY_SPEED } from '../logic/opponent.js';
import { decodeSave, SAVE_KEY } from '../logic/persist.js';
import type { Loaded } from '../logic/persist.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { onlineRitualKey, starterRitualView } from '../logic/starter-ritual.js';
import type { StarterRitualView } from '../logic/starter-ritual.js';
import type { Theme } from '../logic/themes.js';
import { mark as markTiming } from '../logic/timing.js';
import { mountMatchChat } from '../online/chat/view.js';
import { getOnlineSession, setOnlineSession } from '../online/duel-runtime.js';
import type { AchievementToastController } from '../player/achievement-toast.js';
import { displayEventForPlay } from '../player/display-readout.js';
import type { DisplayEvent } from '../player/display-readout.js';
import { outcomeCue } from '../player/outcome-light.js';
import { replayedByOpponent } from '../player/replay-display.js';
import type { BoardView } from '../ui/board.js';
import type { Sound } from '../ui/sound.js';
import { vibrate } from '../ui/sound.js';
import { setCampaignSkins, setOnlineBoard, setPracticeOpponent } from '../ui/skinChoice.js';
import { juicePlusOn } from '../switches.js';
import { CUE_BUZZ } from '../juice-plus/planet-grow.js';
import { $, BOT, HUMAN, store } from './shared.js';
import type { CoachProgress, OnlineLobbyCtl } from './shared.js';
import type { ReadableMoves } from '../readable/board-cues.js';
import type { Ranked } from '../ranked/index.js';

export type OnlineBootHooks = {
  /** Readable moves (/test only, web/src/readable/): null everywhere else. */
  readonly readable: ReadableMoves | null;
  /** Ranked (/test only, web/src/ranked/): null everywhere else. */
  readonly ranked: Ranked | null;
  readonly achievementToasts: AchievementToastController | null;
  activeMatchChat: ReturnType<typeof mountMatchChat> | null;
  readonly animLog: (ev: string, data?: Record<string, number | string | boolean>) => void;
  readonly announceTurn: (player: Player, label?: string, soundDelay?: number) => void;
  readonly armRevealWatchdog: (steps?: readonly Step[]) => void;
  readonly board: BoardView;
  campaignLevel: CampaignLevel | null;
  readonly campaignProgress: CampaignProgress;
  campaignReplay: boolean;
  readonly campaignResume: () => { level: CampaignLevel; saved: Loaded<CoachProgress>; } | null;
  readonly caption: (text: string, key: string | null, tone: string) => void;
  readonly continueCampaignMatch: (r: { level: CampaignLevel; saved: Loaded<CoachProgress>; }) => void;
  readonly continueGame: () => void | Promise<void>;
  readonly displaySteps: WeakMap<Step, DisplayEvent>;
  gameDifficulty: DifficultyId | null;
  gameOverDismissed: boolean;
  liveReveal: boolean;
  readonly look: () => MaterialLook;
  readonly onlineEntryIntent: { ready(): void; };
  onlineLobbyCtl: OnlineLobbyCtl | null;
  onlineResign: (() => void) | null;
  readonly openPastReplay: (payload: ReplayPayload) => void;
  readonly outcomeSteps: WeakMap<Step, { tone: "good" | "bad"; strength: number; }>;
  readonly paintOnlineHudFromSession: () => void;
  readonly pump: () => Promise<void>;
  queue: AnimQueue;
  readonly randomSeed: () => number;
  readonly render: () => void;
  replaying: boolean;
  replaySpeed: number;
  revealStartedAt: number;
  readonly revealWatchdog: number;
  readonly runStarterRitual: (view: StarterRitualView) => Promise<void>;
  readonly session: Session | null;
  readonly settings: Settings;
  shownScores: [number, number];
  readonly showScreen: (name: "menu" | "levels" | "campaign" | "game") => void;
  readonly sound: Sound;
  readonly startCampaignLevel: (level: CampaignLevel) => void;
  readonly startGame: (seed: number, level?: BotLevel, watch?: { level: Level; pause: number; } | null, campaign?: CampaignLevel | null, difficulty?: DifficultyId | null, tutorial?: boolean, blitzStart?: { config: CampaignLevel["config"]; map: number; } | null) => Promise<void>;
  readonly syncBrandMark: () => void;
  readonly syncResignMenu: () => void;
  readonly syncSessionFromOnline: (resetSelection?: boolean) => void;
  readonly syncTurnRim: () => void;
  readonly tearDownOnlineDuel: () => void;
  readonly theirsDim: { begin(): void; clear(): void; readonly active: boolean; };
  readonly theme: () => Theme;
  readonly turnGuide: import('../player/turn-guide.js').TurnGuide | null;
  tutorialReplay: boolean;
};

export function mountOnlineBoot(app: OnlineBootHooks) {
  const {
    animLog, announceTurn, armRevealWatchdog, board, campaignResume, caption, continueCampaignMatch,
    continueGame, displaySteps, look, onlineEntryIntent, openPastReplay, outcomeSteps,
    paintOnlineHudFromSession, pump, randomSeed, render, runStarterRitual, showScreen, sound,
    startCampaignLevel, startGame, syncBrandMark, syncResignMenu, syncSessionFromOnline, syncTurnRim,
    tearDownOnlineDuel, theirsDim, theme,
  } = app;

  // The four modules arrive together (app/online-code.ts; boot already asked for them).
  const onlineCode = warmOnlineCode();
  void signInGate.settled.then(() => onlineCode).then(async ([m, online, client, config]) => {
    const {
      createOnlineDriver,
      OnlineSession,
      hasStarterRevealed,
      markStarterRevealed,
      shouldPlayStarterLottery,
      realtimeChannelFromEnv,
    } = online;
    const { DuelClient, browserStorage } = client;
    const { duelApiUrl, duelRegion } = config;

    // The lobby's own exits use the same one teardown as every in-game exit route.
    const leaveOnline = () => tearDownOnlineDuel();

    const lobby = m.installOnlineLobby({
      // The Territory's own-tile level: the SAME number the PLAY entry opens, so the map and the menu
      // can never disagree about where the player is (owner report, 2026-10-24: "im at level 23 - but
      // on territory it says im level 11").
      campaignLevel: () => currentLevel(app.campaignProgress).number,
      // Quiet achievement line: Territory feeds done ids after a real achievements read.
      onAchievementsDone: (doneIds) => app.achievementToasts?.note(doneIds),
      // The Territory is part of the same instrument as the board, so its keys speak in the same
      // voice. It reuses the bank's existing cues; it never ships a second sound system.
      cue: (name: string) => {
        sound.cue(name);
        // juice-plus: a cue that carries a light buzz (juice-plus/planet-grow.ts), through the one door
        const buzz = juicePlusOn() ? CUE_BUZZ[name] : undefined;
        if (buzz) vibrate(app.settings.vibration, buzz);
      },
      onScreen: () => syncBrandMark(),
      showMenu: () => {
        leaveOnline();
        showScreen('menu');
      },
      // A finished duel's row opens its replay (owner brief, 2026-10-25): the lobby made the
      // authorised read; the page owns the player.
      openReplay: (payload) => openPastReplay(payload),
      // Practice match: a normal offline game (same engine, same save/Continue). The parked online
      // search keeps running in the lobby controller and surfaces an "Opponent found" prompt if
      // someone turns up. A local game is not a server match, so it never counts against the
      // 10-unfinished-games cap. An in-progress computer game is RESUMED, never overwritten, so
      // choosing this offer can never lose the player's local game.
      startComputerGame: () => {
        leaveOnline();
        const saved = decodeSave<CoachProgress>(store.get(SAVE_KEY));
        if (saved && saved.state.phase !== 'GAME_OVER') continueGame();
        else void startGame(randomSeed(), app.settings.level);
      },
      // Current level, from the same offer. Resume a saved campaign match with no question; otherwise
      // start the level the player is on. The classic save is a different key and is left alone.
      // Not named startCampaignLevel: that function already exists and takes a level.
      startOfferedLevel: () => {
        leaveOnline();
        const saved = campaignResume();
        if (saved) {
          continueCampaignMatch(saved);
          return;
        }
        startCampaignLevel(currentLevel(app.campaignProgress));
      },
      openDuel: ({ matchId, token, view: player, liveJoin }) => {
        const api = duelApiUrl();
        if (!api) return;
        // A fresh duel counts as one of the player's games for the guide (reopening one does not).
        if (player.revision <= 2 && !player.events?.length) app.turnGuide?.reset();
        leaveOnline();
        // An online duel is never a training tier: its finish must not write a carry-over.
        app.gameDifficulty = null;
        const client = new DuelClient({
          baseUrl: api,
          storage: browserStorage(),
          ...(duelRegion() ? { region: duelRegion()! } : {}),
        });
        const matchChannel = realtimeChannelFromEnv();
        const driver = createOnlineDriver({
          client,
          token,
          matchId,
          initial: player,
          channel: matchChannel,
          onChange: () => {
            const os = getOnlineSession();
            if (!os || os.driver !== driver) return;
            // The rim follows the CONFIRMED snapshot now (and stays dark while the replay it just
            // opened drains); the pump's own drain repaints it when the board becomes tappable.
            syncTurnRim();
            app.activeMatchChat?.update();
            // Both ends of the replay, read BEFORE the display state is rebuilt: the cockpit's
            // read-out for the enemy's turn needs them, exactly as the offline game does. `pending`
            // is captured here too, because `consumeCatchUp` clears the driver's buffer below.
            const beforeState = os.state;
            const pending = os.driver.pendingEvents();
            os.refresh();
            syncSessionFromOnline();
            let catchUp: Step[] = [];
            try {
              catchUp = os.consumeCatchUp();
            } catch (error) {
              // A replay that cannot be built must never leave the gate shut: the session has already
              // closed it. Open it and say what happened, instead of a silent "Opponent's turn".
              const stack = error instanceof Error ? String(error.stack ?? '') : '';
              animLog('onchange:catchup-error', { message: String(error).slice(0, 300), stack: stack.slice(0, 500) });
              console.error('[FUTASAKU] could not build the enemy-turn replay', error);
              os.endReveal();
            }
            if (catchUp.length) {
              // The enemy's finished turn gets the SAME cockpit personality the player's own moves
              // get — same DisplayEvent, same one mechanism offline uses: the event rides its anchor
              // step (the outcome cue, else the turn's closing sync) and fires exactly when that step
              // animates, via the single `displaySteps` consumer. Their play is never silent again.
              //
              // Scope is the OPPONENT's replay only. `theirs` is read from the events (right for a
              // live turn AND a catch-up after being away, and never true for the player's own
              // aftermath, which keeps its current, silent-online behaviour).
              if (IS_FUTA04 && replayedByOpponent(pending, os.seat)) {
                const displayEvent = displayEventForPlay(beforeState, os.state, catchUp, HUMAN, 'neutral', true);
                const cue = outcomeCue(catchUp, HUMAN);
                if (cue) outcomeSteps.set(cue.step, cue);
                if (displayEvent) {
                  const anchor = cue?.step ?? catchUp.find((step) => step.k === 'sync');
                  if (anchor) displaySteps.set(anchor, displayEvent);
                }
                // "Not ours": dim the glass while it plays. Lifted at every drain point below.
                theirsDim.begin();
              }
              // The enemy's finished turn is shown at the OFFLINE game's own pace (one tile at a
              // time, MOTION.move each) so the player can see what arrived. A catch-up after being
              // away keeps its 2x and its Skip.
              markTiming('gate:closed', { steps: catchUp.length });
              app.liveReveal = os.revealIsLive;
              app.revealStartedAt = performance.now();
              if (app.liveReveal) {
                app.replaying = false;
                app.replaySpeed = REPLAY_SPEED;
              } else {
                app.replaying = true;
                app.replaySpeed = 2;
              }
              app.queue.push(catchUp);
              markTiming('replay:start', { steps: catchUp.length, live: app.liveReveal, queued: app.queue.pending });
              armRevealWatchdog(catchUp);
              void pump().then(() => {
                if (!app.liveReveal) {
                  app.replaying = false;
                  app.replaySpeed = REPLAY_SPEED;
                }
              });
            }
            // Invariant: while the gate is shut, the watchdog is armed. A reveal whose arm was
            // missed (or that produced no steps to push) must never wedge the gate — that is how a
            // decided match could sit on the board with nothing left to animate.
            if (os.isRevealing && !app.revealWatchdog) armRevealWatchdog(catchUp);
            paintOnlineHudFromSession();
            if (os.finished) app.gameOverDismissed = false;
            // Remember how far this device has seen, so a later resume replays only the gap.
            const snap = os.driver.snapshot();
            client.saveSession({ token, matchId, seat: snap.seat, revision: snap.revision });
            render();
          },
        });
        const os = new OnlineSession(driver);
        // A Blitz move is shown at once and sent behind it; if the server refuses it, say why and
        // put the board back on the server's truth (the session already dropped the unsent moves).
        os.blitzError = (message) => {
          if (getOnlineSession() !== os) return;
          caption(message, null, 'info');
          syncSessionFromOnline(true);
          render();
        };
        setOnlineSession(os);
        app.activeMatchChat = mountMatchChat({ host: $('game'), header: $('game').querySelector<HTMLElement>('.hud')!, client, token, matchId, channel: matchChannel, snapshot: () => driver.snapshot(), onIncoming: () => { if (app.settings.sound) sound.chatIn(); } });
        // An online duel is not a campaign match: drop the campaign level so no campaign-only
        // surface (guidance, the tutorial window, lesson copy) can read a stale one. The save keeps
        // the campaign's own progress; this is only what THIS match is.
        app.campaignLevel = null;
        app.tutorialReplay = false;
        app.campaignReplay = false;
        // Nor a practice game: its opponent wears your set's rival, never the last practice game's
        // random set (ui/practice-skin.ts; web/tests/board-one-set.test.ts).
        setPracticeOpponent(null);
        setCampaignSkins(null);
        setOnlineBoard(matchId);
        syncSessionFromOnline(true);
        if (app.session) {
          board.setup(app.session.state.config, app.session.state.terrain, theme().style, look(), theme().id);
          app.queue = new AnimQueue(app.session.state.board);
          app.shownScores = [app.session.view.score, app.session.view.opponentScore];
        }
        void driver.start();
        client.saveSession({ token, matchId, seat: player.seat, revision: player.revision });
        // Resign lives in the in-game pause menu (one confirm, exactly as before).
        app.onlineResign = () => {
          void (async () => {
            const cur = getOnlineSession();
            if (!cur || cur.driver !== driver) return;
            const res = await cur.resign();
            if (!res.ok) {
              caption(res.message, null, 'info');
              return;
            }
            syncSessionFromOnline(true);
            // Resigning can carry aftermath steps (the opponent's cut, the end). Replay them
            // through the same queue, and make sure the gate is always lifted.
            if (res.catchUp.length) {
              app.queue.push(res.catchUp);
              armRevealWatchdog(res.catchUp);
              void pump();
            } else {
              cur.endReveal();
            }
            paintOnlineHudFromSession();
            app.gameOverDismissed = false;
            render();
          })();
        };
        // Resign now lives in the pause menu (the old top-row chip is gone); reveal it for the duel.
        syncResignMenu();
        // Board first: the duel board is already visible before the lottery. Who starts is said once
        // by that reveal — there is no permanent chip any more.
        //
        // ONE DELIBERATE MOMENT (owner, 2026-10-28: "opening a duel from territory is taking you to
        // that duel in a cool way, small animation or effect"). Every lobby entry point funnels
        // through here: a match row, a friend joining, a join code, a Territory challenge. The lobby
        // screen the player is on tears its view down and leaves on the interface's own 100 ms beat;
        // the board is never animated, it is revealed underneath. `showScreen` then hides every lobby
        // screen via the same shared list, so even a route that forgets this call cannot stack them.
        app.onlineLobbyCtl?.leaveForMatch();
        showScreen('game');
        // The lottery animation is a one-off courtesy. It plays exactly once per player per match,
        // and only at the live-join moment: the waiting creator when the friend joins, or the joiner
        // itself. The per-match marker means a refresh, a return later, an async catch-up, or a
        // later turn never replays it. The offline game is untouched (startGame still awaits it).
        const store = browserStorage();
        const revealed = hasStarterRevealed(store, matchId);
        if (shouldPlayStarterLottery({ status: player.status, liveJoin, alreadyRevealed: revealed })) {
          markStarterRevealed(store, matchId);
          // The server owns who starts. Both seats key the presentation by the same match id, so they
          // see the same two cards; each maps them to You / Opponent locally.
          const starterSeat = player.startingPlayer ?? player.view.turnPlayer;
          const meFirst = starterSeat === player.seat;
          const ritual = starterRitualView(onlineRitualKey(matchId), starterSeat, player.seat);
          announceTurn(meFirst ? HUMAN : BOT);
          const play = () => {
            const cur = getOnlineSession();
            if (!cur || cur.driver !== driver || $('game').hidden) return;
            void runStarterRitual(ritual)
              .then(() => {
                const still = getOnlineSession();
                if (!still || still.driver !== driver || $('game').hidden) return;
                // The match was prepared underneath; this is the one repaint that unlocks its input.
                render();
                paintOnlineHudFromSession();
                app.readable?.matchOpened();
              })
              .catch(() => undefined);
          };
          // "Actually on the screen": if this tab is hidden at the live-join moment, wait for it to
          // come back rather than animating off-screen (the marker is already written, so it plays
          // at most once either way).
          if (document.visibilityState === 'hidden') {
            const onVisible = () => {
              if (document.visibilityState !== 'visible') return;
              document.removeEventListener('visibilitychange', onVisible);
              play();
            };
            document.addEventListener('visibilitychange', onVisible);
          } else {
            play();
          }
        }
        paintOnlineHudFromSession();
        render();
      },
    });
    app.onlineLobbyCtl = lobby;
    onlineEntryIntent.ready();
    void lobby.handleBootHash();
    // Live duels (test channel; docs/online/LIVE.md): its own module, mounted with three ways back.
    void import('../online/live/flag.js').then((f) => { if (f.liveDuelsEnabled()) void import('../online/live/mount.js').then((live) => { const enter = live.mountLive({
      ranked: (id) => app.ranked?.started(id) ?? false,
      openMatch: (id) => lobby.openMatch?.(id, true),
      continueBotGame: () => { leaveOnline(); continueGame(); },
      showMenu: () => { leaveOnline(); showScreen('menu'); },
    }); app.ranked?.online(enter); }); });
  });
}
