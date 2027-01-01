// The finish card and everything that paints it: the Seeds line and its settlement, the result window,
// the planet/board finish windows, the match replay, the final move's own gate (the result hold), and
// renderGameOver itself. Moved out of main.ts unchanged; main.ts mounts it where the code used to be.
// `app` carries what main.ts shares: its functions, and getters (setters where this code writes) for
// its live state. Read `app.x` where the code runs; nothing here keeps a copy of main.ts's state.
import type { ReplayPayload } from '../../../server/src/protocol.js';
import { nextCampaignLevel } from '../../../src/campaign/index.js';
import type { CampaignLevel } from '../../../src/campaign/index.js';
import type { Player, State } from '../../../src/engine/index.js';
import { CAMPAIGN, LESSON, NEXT_GOAL, ONBOARD, ONLINE, OPP, REPLAY, RESULT, TUTORIAL_REPLAY } from '../../../src/strings.js';
import { signedInNickname } from '../accounts/menu-key.js';
import { FEATURES, IS_FUTA04 } from '../channel.js';
import { FINAL_LESSON } from '../lessons/final.js';
import { COUNT_TICK, countTicker } from '../juice-plus/count-ticks.js';
import { juicePlusOn } from '../switches.js';
import type { Unlocks } from '../menu/unlocks.js';
import type { Ranked } from '../ranked/index.js';
import { graduates, isTeaching } from '../lessons/lessons.js';
import type { Lesson } from '../lessons/lessons.js';
import type { ActivityName } from '../logic/activity-queue.js';
import type { AnimQueue, Step } from '../logic/anim.js';
import { breakdownPart } from '../logic/endgame.js';
import { finishLead } from '../logic/finish-actions.js';
import { FINISH_DECIDE_MS, FINISH_FADE_MS, FINISH_INSTANT_MS, FINISH_PLANET_RUN_KEY, SEED_BALANCE_KEY, decideFinishWindow, decidePlanetRunAfter, finishChoice, finishWindowPlan, parseBalance, planetRunOf, withPlanetRun } from '../logic/finish-window.js';
import type { FinishChoice, FinishWindow } from '../logic/finish-window.js';
import { JUICE, resultCount } from '../logic/flourish.js';
import { harvestFigure, harvestSvg } from '../logic/harvest.js';
import type { HarvestFigure } from '../logic/harvest.js';
import { gameHighlights } from '../logic/highlights.js';
import { TIP, lossTip } from '../logic/loss-tip.js';
import { resultReason, resultTitle } from '../logic/log.js';
import type { MaterialLook } from '../logic/materials.js';
import { EASE } from '../logic/motion.js';
import { boardHasSettled, resultHoldStalled, stepResultBreath } from '../logic/result-hold.js';
import { scheduler } from '../logic/scheduler.js';
import { noteSeedsPaid } from '../logic/seed-forecast.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { statsLine } from '../logic/stats.js';
import type { parseStats } from '../logic/stats.js';
import type { Theme } from '../logic/themes.js';
import { mark as markTiming } from '../logic/timing.js';
import { onlineBuildEnabled } from '../online/config.js';
import { getOnlineSession, isOnlineDuel } from '../online/duel-runtime.js';
import type { EndgamePlanet } from '../online/endgame-planet.js';
import { seedPlayerId } from '../online/seed-settle.js';
import type { AchievementToastController } from '../player/achievement-toast.js';
import type { SkinUnlockController } from '../player/skin-unlock.js';
import type { ReplayHandle } from '../replay/player.js';
import { buildReplay } from '../replay/timeline.js';
import type { ReplayInput, ReplayModel } from '../replay/timeline.js';
import type { BoardView } from '../ui/board.js';
import { anim } from '../ui/effects.js';
import type { mountFlourish } from '../ui/flourish-fx.js';
import { faSides } from '../ui/forestAsh.js';
import { INTERFACE_MOTION, enterSurface, exitSurface, interfaceMotionAllowed, neverStranded, resetSurface } from '../ui/interface-motion.js';
import { duelSeedsMessage, paintSeedReward, seedReward } from '../ui/seed-reveal.js';
import { finishInks, finishThemInk } from '../ui/skin-ink.js';
import { SKIN_NAMES } from '../ui/skin-ids.js';
import { skinPickerVisible } from '../ui/skinChoice.js';
import { CAMPAIGN_LEVELS } from '../../../src/campaign/levels.js';
import { nextGoal } from '../logic/next-goal.js';
import { chapterUnlock } from '../player/opponent-skin.js';
import type { Sound } from '../ui/sound.js';
import { $, BOT, HUMAN, store } from './shared.js';
import type { OnlineLobbyCtl } from './shared.js';
import type { FaceDown } from '../face-down/index.js';

/** The finish card's exit sink: 6px, the ceiling the owner's motion brief allows for a leaving window. */
const MOTION_SINK = 6;

export type FinishHooks = {
  readonly unlocks: Unlocks;
  /** Face Down (/test only, web/src/face-down/): null everywhere else. */
  readonly faceDown: FaceDown | null;
  /** Ranked (/test only, web/src/ranked/): null everywhere else. */
  readonly ranked: Ranked | null;
  /** The result card as it first appears: a win takes the card too (moments/card.ts). */
  readonly cardWin: (card: HTMLElement, won: boolean, cells: HarvestFigure['cells']) => void;
  /** The card's final-board window as it arrives on a win: my land lights up there. */
  readonly stampWin: (board: HTMLElement, cells: HarvestFigure['cells']) => void;
  /** The real board over the diagram (final-board/mount.ts): true when it takes the place. */
  readonly finalLand: { wear(host: HTMLElement, arrives?: boolean): boolean; clear(host: HTMLElement): void; warm(): void };
  readonly achievementToasts: AchievementToastController | null;
  readonly animLog: (ev: string, data?: Record<string, number | string | boolean>) => void;
  readonly blitzMatch: boolean;
  readonly board: BoardView;
  readonly busy: () => boolean;
  readonly campaignLevel: CampaignLevel | null;
  readonly campaignReplay: boolean;
  readonly caption: (text: string, key: string | null, tone: string) => void;
  readonly currentMatchLabel: () => string;
  readonly currentStep: Step | null;
  readonly fastForward: () => void;
  readonly finishPayout: Promise<number | null> | null;
  finishResultOpen: boolean;
  readonly flourish: ReturnType<typeof mountFlourish>;
  readonly gameOverDismissed: boolean;
  goCounted: boolean;
  goExtrasOpen: boolean;
  goSeedSettled: boolean;
  goSeedShown: string | null;
  goSeedSlot: boolean;
  readonly lessonActive: () => Lesson | null;
  readonly look: () => MaterialLook;
  readonly motionOn: () => boolean;
  readonly noteActivity: (name: ActivityName) => void;
  readonly noteInstallFinished: (outcome: "won" | "lost" | "draw") => void;
  readonly onlineLobbyCtl: OnlineLobbyCtl | null;
  readonly paused: boolean;
  readonly PLATE_SCALE: 0.985;
  readonly presentResult: (go: HTMLElement, wasHidden: boolean) => void;
  readonly queue: AnimQueue;
  readonly render: () => void;
  replayPlayer: ReplayHandle | null;
  readonly revealProgress: number;
  seedRewardMessage: string;
  readonly session: Session | null;
  readonly settings: Settings;
  readonly skinUnlock: SkinUnlockController | null;
  readonly sound: Sound;
  readonly stats: ReturnType<typeof parseStats>;
  readonly syncVeil: () => void;
  readonly theme: () => Theme;
  readonly timeScale: () => number;
  readonly tutorialReplay: boolean;
};

export function mountFinish(app: FinishHooks) {
  const {
    animLog, board, busy, caption, currentMatchLabel, fastForward, flourish, lessonActive, look,
    motionOn, noteActivity, noteInstallFinished, PLATE_SCALE, presentResult, render, sound,
    syncVeil, theme, timeScale,
  } = app;
  // State that only this module uses (it was main.ts's; nothing else read or wrote it).
  /** The online match whose result has already been counted for the install invitation (once each). */
  let onlineResultNoted: string | null = null;

  function syncGoExtras() {
    const extras = [...document.querySelectorAll<HTMLElement>('#gameover [data-go-extra]')];
    const available = extras.filter((el) => el.dataset.goAvailable !== '0');
    for (const el of extras) el.hidden = !(app.goExtrasOpen && el.dataset.goAvailable !== '0');
    const more = $('go-more');
    more.hidden = available.length === 0;
    more.textContent = app.goExtrasOpen ? RESULT.less : RESULT.more;
    more.setAttribute('aria-expanded', String(app.goExtrasOpen));
  }
  /** Marks one disclosure member as available this time (default: available). */
  function setGoExtra(id: string, available: boolean) {
    const el = document.getElementById(id);
    if (el) el.dataset.goAvailable = available ? '1' : '0';
  }
  function setGoExtrasOpen(open: boolean) {
    app.goExtrasOpen = open;
    syncGoExtras();
    const replay = $('go-replay');
    if (open && 'goExtra' in replay.dataset && !replay.hidden) void loadReplayPlayer().catch(() => undefined);
  }

  /**
   * THE PLANET REPLACED THE OLD "GROW TILES" KEY (owner brief, 2026-11-11): the finish card now shows
   * the world itself, with the Planet page's own grow key inside it, so a separate key to Territory
   * would be a second door to the same room. Its one job here is the WALLET: when a payout lands
   * after the card is already up, the pane's balance must be the server's, not the old one.
   */
  function syncEndgameWallet(): void {
    if (endgamePlanet) endgamePlanet.refresh();
    // The window itself is chosen once, from the payout's balance (syncFinishWindow): never switched here.
  }

  /** Paints the shared Seeds line empty: a mode that pays no Seeds (a duel) shows no line at all. */
  function clearGoSeeds(): void {
    app.goSeedShown = null;
    paintSeedReward($('go-seeds'), { kind: 'none' }, { animate: false });
  }

  /**
   * The finish card's Seeds line — the ONE place it is painted, for every mode and every path
   * (the first render, and the reward that arrives later from the server). The reward is not always
   * earned (a resignation or a timeout pays only the winner, a win can be capped) and the number is verified
   * AFTER the card is on screen, so `paintSeedReward` owns all three states; here we only decide
   * whether its one moment may play, and it plays at most once per game (a re-render repaints still).
   */
  function paintGoSeeds(): void {
    // The card re-renders (a resize, a late history fetch, the board toggle). Repainting the same
    // line would rebuild the row and snap a running count to its end, so the message is the guard:
    // unchanged means "already on the card", and only a real change paints again.
    if (app.goSeedShown === app.seedRewardMessage) return;
    app.goSeedShown = app.seedRewardMessage;
    const view = seedReward(app.seedRewardMessage);
    const fresh = view.kind === 'award' && !app.goSeedSettled;
    if (view.kind === 'award') app.goSeedSettled = true;
    paintSeedReward($('go-seeds'), view, {
      animate: fresh && timeScale() > 0 && !app.settings.reduceMotion,
      scale: Math.max(timeScale(), 0.35),
      tick: (step, last) => { if (app.settings.sound) sound.seedTick(step, last); },
      wallet: () => document.querySelector<HTMLElement>('#gameover .go-world-wallet:not([hidden])'),
      // juice-plus 15: no wallet in sight, so the line catches the seed (juice-plus/seed-catch.ts)
      catchHere: juicePlusOn(),
    });
    // A real change means the wallet may have moved (an award settling after the card appeared).
    syncEndgameWallet();
  }



  /** One exit for every path that puts the result away, so the board always comes back to life. */
  /** The planet card belongs to builds that own THE PLANET (0.5) and can actually read the world. */
  const ENDGAME_PLANET = FEATURES.planet && onlineBuildEnabled();
  /** The live pane on the current card; built by the lobby, disposed with the card. */
  let endgamePlanet: EndgamePlanet | null = null;

  /**
   * THE RESULT WINDOW'S DATA (owner brief, 2026-11-11). The card shows the outcome, the score, the
   * Seeds and the world; every detail line and the final board live one tap away. Storing the numbers
   * instead of copying the card's DOM keeps ONE source per line (no duplicate ids, no clones) and lets
   * the window repaint after a late history fetch without touching the card.
   */
  type FinishResult = {
    outcome: string;
    score: [number, number];
    reason: string;
    breakdown: string;
    stats: string;
    highlights: { title: string; by: Player | null; value: number; text: string }[];
    /** The one coaching line after a loss (logic/loss-tip.ts); null on a win, a draw or a lesson. */
    tip: string | null;
    harvest: HarvestFigure | null;
    share: boolean;
    cut: boolean;
    difficulty: boolean;
  };
  let finishResult: FinishResult | null = null;

  /** Paint one list of highlights into the card's or the result's own list (same row shape). */
  function paintHighlightList(list: HTMLElement, highlights: FinishResult['highlights']): void {
    list.replaceChildren(
      ...highlights.map((h) => {
        const li = document.createElement('li');
        li.className = h.by === HUMAN ? 'you' : h.by === BOT ? 'bot' : '';
        li.innerHTML = `<span class="h-value num">${h.value}</span><span class="h-title">${h.title}</span><span class="h-text">${h.text}</span>`;
        return li;
      }),
    );
  }

  /** Paint the coaching tip into the card's or the result's own line; hidden when there is none. */
  function paintTip(el: HTMLElement, tip: string | null): void {
    el.hidden = !tip;
    el.querySelector('.go-tip-k')!.textContent = tip ? TIP.kicker : '';
    el.querySelector('.go-tip-t')!.textContent = tip ?? '';
  }

  /** Open RESULT: the final board, the reason and the record line, on the app's dark glass. */
  function openFinishResult(): void {
    const pane = $('go-result-pane');
    if (!pane.hidden || !finishResult) return;
    const m = finishResult;
    $('go-result-outcome').textContent = m.outcome;
    $('go-result-score').innerHTML =
      `<span class="you">${m.score[0]}</span><span class="dash">–</span><span class="bot">${m.score[1]}</span>`;
    $('go-result-reason').textContent = m.reason;
    paintTip($('go-result-tip'), m.tip);
    $('go-result-break').textContent = m.breakdown;
    $('go-result-stats').textContent = m.stats;
    $('go-result-break').hidden = !m.breakdown;
    $('go-result-stats').hidden = !m.stats;
    paintHighlightList($('go-result-highlights'), m.highlights);
    const board = $('go-result-board');
    board.innerHTML = m.harvest ? harvestSvg(m.harvest) : '';
    wearFinishInks(board);
    board.hidden = !m.harvest;
    const cut = $('go-result-cut') as HTMLButtonElement;
    cut.hidden = !m.cut;
    ($('go-result-share') as HTMLButtonElement).hidden = !m.share;
    ($('go-result-difficulty') as HTMLButtonElement).hidden = !m.difficulty;
    const sheet = $('go-result-sheet');
    pane.hidden = false;
    app.finalLand.clear(board);
    if (m.harvest) app.finalLand.wear(board);
    // The card's own words stand down while the window is up (styles/26-planet-card.css).
    $('gameover').dataset.resultOpen = '1';
    app.finishResultOpen = true;
    // The planet's own loop stops: nothing behind the glass may keep drawing.
    endgamePlanet?.freeze(true);
    $('go-result').setAttribute('aria-expanded', 'true');
    resetSurface(sheet);
    enterSurface(sheet, { travel: INTERFACE_MOTION.screen, scale: PLATE_SCALE });
    $('go-result-close').focus({ preventScroll: true });
  }

  /** Close RESULT and give the key back. `instant` skips the exit (the card is going away). */
  function closeFinishResult(instant = false): void {
    const pane = $('go-result-pane');
    if (pane.hidden) return;
    app.finishResultOpen = false;
    delete $('gameover').dataset.resultOpen;
    $('go-result').setAttribute('aria-expanded', 'false');
    const finish = () => {
      pane.hidden = true;
      endgamePlanet?.freeze(false);
    };
    const sheet = $('go-result-sheet');
    if (instant) {
      resetSurface(sheet);
      finish();
      return;
    }
    const leave = exitSurface(sheet, { travel: Math.round(INTERFACE_MOTION.travel * 1.5), scale: 0.99, onDone: finish });
    if (!leave) finish();
    if (!$('gameover').hidden) $('go-result').focus({ preventScroll: true });
  }

  /**
   * MOUNT / POINT THE PLANET PANE for the card that is on screen. Mounted once per card (the pane is a
   * WebGL canvas and a network read, not a decoration); a re-render of the same card does nothing.
   * `teach` is level 10's in-situ explanation, in the window's own foot.
   */
  /**
   * THE FINISH CARD'S WINDOW (owner, 2026-11-12; logic/finish-window.ts): the planet on a win with a
   * tile's price in the wallet, the final board in the same window otherwise. Chosen at once from the
   * balance this device last saw, then once more from a fresh wallet read (a payout may have crossed
   * the price). `card` counts finish cards, so a late read never repaints the wrong one.
   */
  let finishCard = 0;
  let finishWindow: { card: number; won: boolean; teach: boolean; harvest: HarvestFigure | null; view: FinishWindow; decided: boolean; timer: number } | null = null;
  const rememberBalance = (balance: number | null) => { if (balance !== null) store.set(SEED_BALANCE_KEY, String(balance)); };
  /**
   * THE PLANET RUN, READ AND WRITTEN HERE (owner, 2026-11-20: "never show the planet view and the end
   * of the game 3 times in a row ... show the winning board view result every 2 planet views"). The
   * rule itself is pure (logic/finish-window.ts finishChoice); this is the store around it, per player
   * so another account on the device never inherits the count.
   */
  const planetRunNow = (): number => planetRunOf(store.get(FINISH_PLANET_RUN_KEY), seedPlayerId());
  const rememberPlanetRun = (run: number) => store.set(FINISH_PLANET_RUN_KEY, withPlanetRun(store.get(FINISH_PLANET_RUN_KEY), seedPlayerId(), run));

  /**
   * THE LAST SCENE GOES WHERE THE CARD GOES (owner, 2027-01-01: "transition into full skin planet only to go back to the
   * end game board is silly"). What the card will show is settled before that scene begins, from the balance known by
   * then, and the card keeps to it: the land rises into a planet only when a Planet is what comes next.
   */
  let foreseen: { of: Session | null; won: boolean; choice: FinishChoice } | null = null;
  function cardShows(won: boolean): FinishWindow {
    if (!ENDGAME_PLANET) return 'board';
    if (foreseen?.of !== app.session || foreseen?.won !== won) {
      const taught = isOnlineDuel() ? null : lessonActive(), teach = won && taught?.level === FINAL_LESSON.level;
      foreseen = { of: app.session, won, choice: finishChoice({
        won: won && (!taught || teach), teach, hasBoard: true, balance: parseBalance(store.get(SEED_BALANCE_KEY)), planetRun: planetRunNow(), offline: navigator.onLine === false,
      }) };
    }
    if (foreseen!.choice.view === 'board') app.finalLand.warm();
    return foreseen!.choice.view;
  }

  /** Read the wallet during the last turns (once per game), so the remembered balance is fresh. */
  function prefetchFinishBalance(): void {
    void app.onlineLobbyCtl?.seedBalance?.().then(rememberBalance).catch(() => undefined);
  }

  /**
   * Show THE window: the board, or the planet. `fade` is the one-second arrival of a window that had
   * to wait for the balance (the planet is drawn underneath it); a window known at once keeps its
   * product open beat.
   */
  function applyFinishWindow(view: FinishWindow, fade = false): void {
    const w = finishWindow;
    if (!w) return;
    w.view = view;
    const motion = interfaceMotionAllowed();
    const boardView = document.getElementById('go-boardview');
    if (boardView) {
      const arriving = (boardView.hidden || boardView.style.visibility === 'hidden') && view === 'board';
      boardView.hidden = view !== 'board';
      boardView.style.visibility = '';
      const board = document.getElementById('go-boardview-board');
      if (board) {
        board.innerHTML = view === 'board' && w.harvest ? harvestSvg(w.harvest) : '';
        wearFinishInks(board);
        app.finalLand.clear(board);
        const real = view === 'board' && !!w.harvest && app.finalLand.wear(board, arriving && !fade);
        if (arriving && w.won && w.harvest && !real) app.stampWin(board, w.harvest.cells);
      }
      const title = document.getElementById('go-boardview-title');
      if (title) title.textContent = RESULT.finalBoard;
      // The planet window's own arrival (online/endgame-planet.ts bandIn: fade, 7px rise, the open beat).
      const surface = boardView.querySelector<HTMLElement>('.go-world-surface');
      if (arriving && surface && motion) {
        neverStranded([surface.animate(
          fade ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: '0 7px' }, { opacity: 1, translate: '0 0' }],
          fade ? { duration: FINISH_FADE_MS, easing: 'ease-out', fill: 'both' } : { duration: INTERFACE_MOTION.open, easing: INTERFACE_MOTION.easeOpen, fill: 'both' },
        )], fade ? FINISH_FADE_MS : INTERFACE_MOTION.open);
      }
    }
    syncEndgamePlanet(view === 'planet', w.teach);
    if (view === 'planet' && fade && motion) {
      const world = document.getElementById('go-world');
      if (world) neverStranded([world.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FINISH_FADE_MS, easing: 'ease-out', fill: 'both' })], FINISH_FADE_MS);
    }
  }

  /**
   * THE FINISH CARD'S WINDOW (owner, 2026-11-12/13; logic/finish-window.ts): the planet on a win with a
   * tile's price in the wallet, the final board otherwise, and ONE of them, chosen ONCE. A loss knows at
   * once. A win holds the window's place (empty, so the card does not jump) until the balance after
   * this game's payout is known (the settled proof, else a fresh wallet read, at most FINISH_DECIDE_MS),
   * then the right window fades in over one second.
   */
  function syncFinishWindow(show: boolean, won: boolean, teach: boolean, harvest: HarvestFigure | null): void {
    const card = ++finishCard;
    if (finishWindow?.timer) clearTimeout(finishWindow.timer);
    // A LOSS OR A DRAW ENDS THE WINNING RUN, on every card and in every mode (owner, 2026-11-20): the
    // player is no longer on a streak of wins, so the next win gets its planet again.
    if (!won) rememberPlanetRun(0);
    if (!show) {
      finishWindow = null;
      const boardView = document.getElementById('go-boardview');
      if (boardView) { boardView.hidden = true; boardView.style.visibility = ''; }
      syncEndgamePlanet(false, false);
      return;
    }
    const known = foreseen?.of === app.session ? foreseen.choice : null;
    foreseen = null;
    if (known) {
      finishWindow = { card, won, teach, harvest, view: known.view, decided: true, timer: 0 };
      applyFinishWindow(known.view);
      rememberPlanetRun(known.planetRun);
      return;
    }
    const offline = navigator.onLine === false;
    const plan = finishWindowPlan({ won, teach, hasBoard: !!harvest, offline });
    finishWindow = { card, won, teach, harvest, view: 'board', decided: plan.kind === 'now', timer: 0 };
    if (plan.kind === 'now') {
      // A loss (board, run already reset), a draw, or level 10's teaching win (the planet, no slot).
      const choice = finishChoice({ won, teach, hasBoard: !!harvest, balance: null, planetRun: planetRunNow(), offline });
      applyFinishWindow(choice.view);
      rememberPlanetRun(choice.planetRun);
      return;
    }
    // Hold the place: the board window's frame, invisible, so the card keeps its final height.
    syncEndgamePlanet(false, false);
    const boardView = document.getElementById('go-boardview');
    if (boardView) { boardView.hidden = false; boardView.style.visibility = 'hidden'; }
    const askedAt = performance.now();
    const decide = (balance: number | null) => {
      const w = finishWindow;
      if (!w || w.decided) return;
      if (w.card !== card) return;
      w.decided = true;
      clearTimeout(w.timer);
      const remembered = parseBalance(store.get(SEED_BALANCE_KEY));
      if (balance !== null) rememberBalance(balance);
      // The run is read before this decision and written after it, so the NEXT finish sees it. Both
      // outputs come from the same pure rule (finishChoice), never from two separate readings of it.
      const args = { won, teach, hasBoard: !!harvest, payout: balance, remembered, planetRun: planetRunNow() };
      const view = decideFinishWindow(args);
      rememberPlanetRun(decidePlanetRunAfter(args));
      // Ready at once (the payout had already landed): no fade, no artificial delay.
      applyFinishWindow(view, performance.now() - askedAt > FINISH_INSTANT_MS);
    };
    finishWindow.timer = window.setTimeout(() => decide(null), FINISH_DECIDE_MS);
    const source = app.finishPayout ?? app.onlineLobbyCtl?.seedBalance?.() ?? Promise.resolve(null);
    void source.then((balance) => decide(balance), () => decide(null));
  }

  function syncEndgamePlanet(show: boolean, teach: boolean): void {
    const host = document.getElementById('go-world');
    if (!host) return;
    host.hidden = !show;
    if (!show) {
      endgamePlanet?.dispose();
      endgamePlanet = null;
      return;
    }
    if (!endgamePlanet) {
      endgamePlanet = app.onlineLobbyCtl?.mountEndgamePlanet(host, () => app.campaignLevel?.number ?? null, rememberBalance, () => {
        // The Planet could not be read and none is remembered (a connection that leads nowhere, a server that is
        // down): the final board takes its place, at the same size, instead of a window that says so.
        const w = finishWindow;
        if (w?.view === 'planet' && w.harvest) applyFinishWindow('board', true);
      }) ?? null;
      endgamePlanet?.open();
      if (app.finishResultOpen) endgamePlanet?.freeze(true);
    }
    // Painted after the open, so a cached map cannot reset the foot mid-way.
    endgamePlanet?.teach(teach);
  }

  function hideGameOver(): void {
    closeFinishResult(true);
    const go = $('gameover');
    const wasShown = !go.hidden;
    // THE WINDOW'S EXIT (owner brief, 2026-11-11): the planet stops its OWN loop first (the fade that
    // follows must not be painted by a canvas nobody will see), then the surface fades and sinks 6px
    // on the product's exit beat, and the card goes with it.
    const pane = endgamePlanet;
    endgamePlanet = null;
    pane?.leave();
    // A wallet read still on its way belongs to this card: it must not repaint the next one.
    if (finishWindow?.timer) clearTimeout(finishWindow.timer);
    finishWindow = null;
    finishCard++;
    if (wasShown) {
      const card = go.querySelector<HTMLElement>('.go-card');
      if (card) card.classList.remove('seed-slot');
      app.goSeedSlot = false;
      const finish = () => {
        go.hidden = true;
        resetSurface(go);
        if (card) resetSurface(card);
        document.body.classList.remove('result');
        syncVeil();
        app.achievementToasts?.release();
        app.skinUnlock?.release();
      };
      const leave = exitSurface(go, { travel: MOTION_SINK, onDone: finish });
      // Motion off: the surface calls back at once, so this is the instant path it always was.
      if (!leave) finish();
      return;
    }
    document.body.classList.remove('result');
    syncVeil();
    app.achievementToasts?.release();
    app.skinUnlock?.release();
  }


  /** The model for the match just played offline (campaign, tutorial or practice), or null. */
  function offlineReplayModel(): ReplayModel | null {
    const st = app.session;
    if (!st || !st.log.length) return null;
    // `session.start` is the exact opening this match was dealt (a lesson's authored position
    // included), so the replay begins on the board the player actually saw.
    const opening = st.start;
    const input: ReplayInput = {
      seed: opening.seed,
      config: opening.config,
      startingPlayer: opening.startingPlayer ?? opening.turnPlayer,
      base: opening,
      actions: [...st.log],
      // The player's own nickname when signed in (an online duel already names both players this way);
      // a guest stays "You".
      names: [signedInNickname() ?? REPLAY.you, OPP.label],
      me: 0,
    };
    return buildReplay(input);
  }

  /** The model for a finished ONLINE duel, from the server's replay payload. */
  function replayModelFromPayload(payload: ReplayPayload): ReplayModel | null {
    if (!payload.actions.length) return null;
    const nameOf = (seat: Player): string =>
      payload.seats.find((s) => s.seat === seat)?.displayName ?? `Seat ${seat + 1}`;
    return buildReplay({
      seed: payload.seed,
      rulesVersion: payload.rulesVersion,
      config: payload.config,
      startingPlayer: payload.startingPlayer,
      actions: payload.actions,
      names: [nameOf(0), nameOf(1)],
      me: payload.seat,
      result: payload.result
        ? { winner: payload.result.winner, scores: payload.result.scores, reason: payload.result.reason }
        : null,
    });
  }

  /**
   * The finish card's replay control is shown only when there is something to watch. `folded`: on a
   * lesson's card it waits behind MORE with the other extras, so a first win leads one way: on.
   */
  function setReplayAvailable(available: boolean, folded = false): void {
    const btn = document.getElementById('go-replay');
    if (!btn) return;
    btn.hidden = !available || (folded && !app.goExtrasOpen);
    if (folded) { btn.dataset.goExtra = ''; btn.dataset.goAvailable = available ? '1' : '0'; }
    else { delete btn.dataset.goExtra; delete btn.dataset.goAvailable; }
    const label = document.getElementById('go-replay-label');
    if (label) label.textContent = REPLAY.watch;
    btn.setAttribute('aria-label', REPLAY.watch);
    // The player's code is fetched now, while the finish card is read, so the tap opens it at once
    // (and a device that goes offline afterwards already has it).
    // A replay that cannot be fetched is not offered: the key would do nothing.
    if (available && !folded) void loadReplayPlayer().catch(() => { btn.hidden = true; });
  }

  /**
   * The replay player (its screen, styles, film look and video export) is not part of the page's
   * startup code (2026-12-01): it is fetched once, the first time a finish card offers a replay. A
   * failed fetch is forgotten, so the next tap asks again.
   */
  let replayPlayerModule: Promise<typeof import('../replay/player.js')> | null = null;
  function loadReplayPlayer(): Promise<typeof import('../replay/player.js')> {
    replayPlayerModule ??= import('../replay/player.js').catch((error: unknown) => {
      replayPlayerModule = null;
      throw error;
    });
    return replayPlayerModule;
  }

  async function showReplay(model: ReplayModel): Promise<void> {
    if (!app.replayPlayer) {
      const { mountReplay } = await loadReplayPlayer();
      // Two taps while the code was arriving: the first one mounted it.
      app.replayPlayer ??= mountReplay({
        theme,
        look,
        reduceMotion: () => !motionOn(),
        onExit: () => {
          // The finish card was never touched: it is exactly where the player left it.
          const anchor = document.getElementById('go-replay');
          if (anchor && !$('gameover').hidden) anchor.focus({ preventScroll: true });
        },
      });
    }
    app.replayPlayer.open(model);
  }

  /** Open the replay for THIS finish card, in whichever mode the match was played. */
  async function openReplayForFinish(): Promise<void> {
    if (app.blitzMatch) return; // Blitz has no Replay (owner, 2026-11-06)
    const go = $('go-replay');
    go.setAttribute('aria-busy', 'true');
    try {
      const os = isOnlineDuel() ? getOnlineSession() : null;
      const model = os ? replayModelFromPayload(await os.driver.replay()) : offlineReplayModel();
      if (model) await showReplay(model);
      else caption(REPLAY.unavailable, null, 'info');
    } catch {
      caption(REPLAY.unavailable, null, 'info');
    } finally {
      go.removeAttribute('aria-busy');
    }
  }

  /**
   * Open a PAST duel's replay from the online match list. The lobby owns the identity and the token,
   * so IT makes the authorised read (`GET /v1/matches/:id/replay`) and hands the payload here.
   */
  function openPastReplay(payload: ReplayPayload): void {
    const model = replayModelFromPayload(payload);
    if (model) void showReplay(model).catch(() => caption(REPLAY.unavailable, null, 'info'));
    else caption(REPLAY.unavailable, null, 'info');
  }

  /**
   * Paint the outcome without changing its words. A campaign win reads `Level 12 complete` exactly
   * as before (finish-fit and the screen reader see the same sentence); the two halves are only
   * wrapped so the eye sees LEVEL 12 over COMPLETE. The space between them is a real text node.
   */
  function paintGoTitle(text: string, split: boolean): void {
    const el = $('go-title');
    const at = split ? text.lastIndexOf(' ') : -1;
    if (at <= 0) {
      el.textContent = text;
      return;
    }
    const kicker = document.createElement('span');
    kicker.className = 'go-kicker';
    kicker.textContent = text.slice(0, at);
    const outcome = document.createElement('span');
    outcome.className = 'go-outcome';
    outcome.textContent = text.slice(at + 1);
    el.replaceChildren(kicker, document.createTextNode(' '), outcome);
  }

  // ---------- the final move's own gate ----------

  /**
   * THE RESULT WAITS FOR THE MOVE, NOT FOR A CLOCK (owner, 2026-10-25: the losing seat was getting
   * "you lost" before the winning move landed). The decision itself is pure and unit-tested
   * (`logic/result-hold.ts`); this is only the safety net around it.
   *
   * The net is a STALL timer, never a fixed delay: it measures how long the held board has been
   * completely still (no step landed, no tile revealed, the queue unchanged). A real finish keeps
   * landing beats, so it can never be cut short; a lost step — the one case where the plate would
   * otherwise never arrive — is released after `RESULT_HOLD_STALL_MS`, flushing the board to its true
   * final position first.
   */
  let resultHoldWatch = 0;
  let resultHoldSeen = '';
  let resultHoldSince = 0;

  const resultHoldSignature = (): string => `${app.revealProgress}|${app.queue.pending}|${app.currentStep?.k ?? '-'}`;

  function armResultHold(): void {
    if (resultHoldWatch) return;
    resultHoldSeen = resultHoldSignature();
    resultHoldSince = performance.now();
    resultHoldWatch = window.setInterval(checkResultHold, 250);
    animLog('result:hold', { queued: app.queue.pending, playing: app.currentStep?.k ?? '-' });
  }

  function disarmResultHold(): void {
    if (!resultHoldWatch) return;
    clearInterval(resultHoldWatch);
    resultHoldWatch = 0;
    resultHoldSeen = '';
    resultHoldSince = 0;
  }

  /**
   * After a finish that moved the board, hold one beat on the last tile, then let the plate rise.
   * A timeout, a resignation and a match that was already over do not wait. Reduced motion does not.
   */
  let resultBreathSaw = false;
  let resultBreathFrom: number | null = null;
  let resultBreathTimer = 0;

  function plateMayCover(wanted: boolean, moving: boolean): boolean {
    const victoryWave = IS_FUTA04 && wanted && motionOn() && app.session?.state.result?.winner === HUMAN;
    const next = stepResultBreath({
      wanted,
      moving,
      reducedMotion: app.settings.reduceMotion,
      sawMotion: resultBreathSaw,
      breathFrom: resultBreathFrom,
      now: performance.now(),
      // Juice pass 2, item 2: my win holds the board a little longer, so the wave below is seen.
      ...(victoryWave ? { breathMs: JUICE.victoryBreathMs } : {}),
    });
    // The beat has just begun on a board I won: my whole network rises once, from home outward.
    if (victoryWave && resultBreathFrom === null && next.breathFrom !== null) flourish.victory(board.rootKey(HUMAN), HUMAN, timeScale());
    resultBreathSaw = next.sawMotion;
    resultBreathFrom = next.breathFrom;
    if (resultBreathTimer) {
      window.clearTimeout(resultBreathTimer);
      resultBreathTimer = 0;
    }
    if (next.waitMs !== null) {
      resultBreathTimer = window.setTimeout(() => {
        resultBreathTimer = 0;
        render();
      }, next.waitMs);
    }
    return next.show;
  }

  function checkResultHold(): void {
    const os = getOnlineSession();
    if (!os?.finished || !$('gameover').hidden) {
      disarmResultHold();
      return;
    }
    // PAUSED: the player deliberately stopped the board, so silence is not a stall and cutting the
    // finish short would be wrong — park the clock exactly as the reveal watchdog does.
    //
    // `document.hidden` is deliberately NOT parked. A backgrounded tab cannot let the player watch
    // anything anyway, and parking on it made the hold wait forever for a tab nobody was looking at
    // (which is what a second tab in a two-seat test always is). The stall window still keeps the
    // ordinary guarantee: a lost step releases the plate, it is just measured while hidden too.
    if (app.paused) {
      resultHoldSince = performance.now();
      resultHoldSeen = resultHoldSignature();
      return;
    }
    const seen = resultHoldSignature();
    if (seen !== resultHoldSeen) {
      resultHoldSeen = seen;
      resultHoldSince = performance.now();
      return;
    }
    const quiet = performance.now() - resultHoldSince;
    if (!resultHoldStalled(quiet)) return;
    // A held board that has been silent for the whole window cannot settle on its own. Show the
    // truth (every waiting step applied) and the card, instead of hanging on a lost step.
    animLog('result:hold-release', { quiet: Math.round(quiet), queued: app.queue.pending, playing: app.currentStep?.k ?? '-' });
    markTiming('result:safety', { quiet: Math.round(quiet) });
    fastForward();
    disarmResultHold();
  }

  /**
   * THE SETS THAT WERE PLAYED, ON EVERY COPY OF THE PICTURE (ui/skin-ink.ts). Where skins are on, a
   * Garden-against-Ocean game ends green against blue, not the default green against ember, and the
   * opponent's tiles go a step darker for the pairs a colour-blind player could confuse. The picture
   * is painted in three places (the card's stamp, the result page, the FINAL BOARD window) and each
   * calls this, so the three always agree (2026-12-20: only the window did).
   */
  function wearFinishInks(board: HTMLElement): void {
    if (skinPickerVisible()) {
      const ink = finishInks(faSides());
      board.style.setProperty('--c-you', ink.you);
      board.style.setProperty('--c-bot', ink.bot);
      board.style.setProperty('--hv-them-ink', `${finishThemInk(ink.you, ink.bot)}%`);
    } else {
      board.style.removeProperty('--c-you');
      board.style.removeProperty('--c-bot');
      board.style.removeProperty('--hv-them-ink');
    }
  }

  /**
   * THE FINISH CARD'S STAMP (surprise, 2026-10-29): one small figure of the final position, painted
   * into the card that already exists — no panel, tab, badge or ornament, nothing behind "More". It is
   * static: the SVG is one string, and the only motion is the card's own entering fade (the
   * `.go-verdict` rule in style.css). The one-line summary beside it was removed (owner, 2026-10-30).
   */
  function paintVerdict(figure: HarvestFigure | null): void {
    const box = document.getElementById('go-verdict');
    const fig = document.getElementById('go-harvest');
    if (!box || !fig) return;
    if (figure) {
      fig.innerHTML = harvestSvg(figure);
      wearFinishInks(fig);
      fig.hidden = false;
    } else {
      fig.replaceChildren();
      fig.hidden = true;
    }
    box.hidden = !figure;
  }

  /** The stamp for a FINISHED offline match: its final board (known even when the event record is not). */
  function offlineVerdict(st: State): HarvestFigure | null {
    return st.result ? harvestFigure(st.board, st.config, HUMAN, st.terrain) : null;
  }

  function renderGameOver() {
    const go = $('gameover');
    if (isOnlineDuel()) {
      const os = getOnlineSession();
      const info = os?.finishInfo() ?? null;
      // THE FINAL MOVE IS SEEN FIRST (owner, 2026-10-25). A decided match still does not go back to
      // waiting on the clock: this waits on the BOARD, and only while a move is actually changing it.
      // A timeout or a resignation carries no move at all, so its queue is empty and the card arrives
      // at once; a reconnecting client that opens an already-finished match has nothing queued either.
      const wasHidden = !!go.hidden;
      const wanted = !!info && !app.gameOverDismissed && !$('game').hidden;
      // `isPreparingCatchUp` covers the one render that runs INSIDE `consumeCatchUp` (its own
      // `skipCatchUp()` emit) before the deciding move's steps reach the queue — see duel-session.ts.
      const settled = wanted && !os?.isPreparingCatchUp && boardHasSettled({
        waiting: app.queue.kinds(),
        playing: app.currentStep?.k ?? null,
        reducedMotion: app.settings.reduceMotion,
      });
      // One beat on the last tile once that move has landed. Reduced motion, and the catch-up frame
      // before the steps exist, are not "moving", so neither of them starts the beat early.
      const moving = wanted && !os?.isPreparingCatchUp && !app.settings.reduceMotion && !boardHasSettled({
        waiting: app.queue.kinds(),
        playing: app.currentStep?.k ?? null,
        reducedMotion: false,
      });
      const breathed = plateMayCover(wanted, moving);
      // Once the plate is up, a later render of the same match never takes it down (only `wanted`
      // can: leaving, or the player dismissing it).
      const show = wanted && (!wasHidden || (settled && breathed));
      if (!show) {
        go.hidden = true;
        document.body.classList.remove('result');
        syncVeil();
        if (wanted) armResultHold();
        else disarmResultHold();
        return;
      }
      disarmResultHold();
      if (!info || !os) return;
      go.hidden = false;
      if (wasHidden) animLog('result:show', { queued: app.queue.pending, playing: app.currentStep?.k ?? '-', revision: os.driver.snapshot().revision });
      presentResult(go, wasHidden);
      // A duel settles its own wallet server-side, and this paragraph is SHARED by every mode — so it
      // is reset first, or the previous offline game's "+15 Seeds" would appear on a duel's card.
      // Then the one honest line: what the server reported this seat was paid (owner, 2026-10-24:
      // "seeds pending or shit like that"). No payload carries that award yet, so this is silence in
      // practice — and it must be, because a daily cap pays 0 and a resignation pays only the winner, so any
      // number the client worked out for itself would be a guess. See `duelSeedsMessage`.
      clearGoSeeds();
      const snapshot = os.driver.snapshot();
      noteActivity('online_done');
      app.seedRewardMessage = duelSeedsMessage(snapshot.seeds ?? null, snapshot.serverNow);
      // A paid duel counts toward today's ceiling in the Seeds forecast (logic/seed-forecast.ts).
      if (snapshot.seeds) noteSeedsPaid(store, `duel:${snapshot.matchId}`, 'queue', snapshot.seeds.awarded);
      paintGoSeeds();
      // The match's whole public history is one fetch; when it lands, re-render so the highlights are
      // the real ones (offline's are computed from the same event list). Fetched at most once.
      if (!os.historyLoaded && !os.historyLoading) {
        os.historyLoading = true;
        void os.loadHistory().then(() => {
          os.historyLoading = false;
          if (isOnlineDuel()) render();
        });
      }
      const won = info.title === RESULT.won;
      const draw = info.title === RESULT.draw;
      // Count this ONLINE finish for the install invitation too — an online-only player must reach
      // the trigger. Once per match: the finish screen re-renders, so the match id is the guard.
      const matchId = snapshot.matchId;
      if (onlineResultNoted !== matchId) {
        onlineResultNoted = matchId;
        noteInstallFinished(won ? 'won' : draw ? 'draw' : 'lost');
      }
      $('go-title').textContent = info.title;
      // A duel has no campaign level: its context is the opponent line in #go-sub. A ranked game names
      // your rank there (ranked/), once the server has said what the game did to it.
      const corner = app.ranked?.corner(matchId) ?? '';
      $('go-context').textContent = corner;
      $('go-context').hidden = corner === '';
      // Context only — never a repeat of the reason (offline shows the level line here).
      $('go-sub').textContent = info.sub;
      $('go-reason').textContent = info.reason;
      paintTip($('go-tip'), info.tip);
      $('go-score').innerHTML = `<span class="you">${info.scores[0]}</span><span class="dash">–</span><span class="bot">${info.scores[1]}</span>`;
      // THE DOUBLE HARVEST: the duel's final board. A pruned or refused history never withholds it
      // (owner, 2026-10-30): the position on screen is the match's own final board.
      const harvest = info.harvest ?? harvestFigure(os.state.board, os.state.config, HUMAN, os.state.terrain);
      paintVerdict(harvest);
      $('go-break').textContent = info.breakdown;
      paintHighlightList($('go-highlights'), info.highlights);
      // The record line counts offline games only — never leak it onto a server match.
      $('go-stats').textContent = '';
      setGoExtra('go-stats', false);
      // A duel has no offline cut replay to offer, and no replayable log to review.
      setGoExtra('go-cut', false);
      // It DOES have a replay of the whole match (owner brief, 2026-10-25), whenever at least one
      // move was committed — so the one entry sits on the card beside the ways forward.
      setReplayAvailable(snapshot.revision > 0);
      // THE FOUR KEYS (owner brief, 2026-11-11): the rematch still leads; the result's details and
      // the final board sit behind RESULT; the fourth key is the way back to the matches on a duel.
      // A locked-line card (no planet) keeps its old column and its Back to matches in `go-other`.
      const anatomy = ENDGAME_PLANET ? 'planet' : 'classic';
      $('go-board').hidden = anatomy === 'planet';
      $('go-rematch').textContent = ONLINE.rematch;
      $('go-rematch').setAttribute('aria-label', ONLINE.rematch);
      const other = $('go-other');
      other.hidden = anatomy === 'planet';
      other.textContent = ONLINE.backToMatches;
      other.setAttribute('aria-label', ONLINE.backToMatches);
      const menuKey = $('go-menu');
      menuKey.textContent = anatomy === 'planet' ? ONLINE.matchesKey : ONLINE.menuButton;
      menuKey.setAttribute('aria-label', anatomy === 'planet' ? ONLINE.backToMatches : ONLINE.menuButton);
      menuKey.dataset.target = anatomy === 'planet' ? 'matches' : 'menu';
      $('go-share').textContent = RESULT.share;
      go.className = `gameover ${won ? 'won' : draw ? 'draw' : 'lost'}`;
      go.dataset.anatomy = anatomy;
      $('go-result').hidden = anatomy !== 'planet';
      finishResult = {
        outcome: info.title,
        score: [info.scores[0], info.scores[1]],
        reason: info.reason,
        breakdown: info.breakdown,
        stats: '',
        highlights: info.highlights,
        tip: info.tip,
        harvest,
        share: true,
        cut: false,
        difficulty: false,
      };
      // Online updates can still refresh the score and history after the finish. The window
      // belongs to the card's entrance, so those updates must preserve its canvas and camera.
      if (wasHidden) syncFinishWindow(anatomy === 'planet', won, false, harvest);
      // A fresh finish starts folded: the card shows the result and the ways forward, nothing else.
      if (wasHidden) setGoExtrasOpen(false);
      else syncGoExtras();
      // The primary action takes focus the moment the screen appears, exactly as offline does.
      if (wasHidden) $('go-rematch').focus();
      // last, when the card is laid out as it will stand: the win takes the card
      if (wasHidden && harvest) app.cardWin(go, won, harvest.cells);
      return;
    }
    const st = app.session?.state;
    const wasHidden = !!go.hidden;
    const ready = !!st && st.phase === 'GAME_OVER' && !!st.result && !app.gameOverDismissed && !$('game').hidden;
    const moving = ready && busy() && !app.settings.reduceMotion;
    const show = ready && !busy() && plateMayCover(ready, moving);
    if (go.hidden === !show) {
      if (!show) document.body.classList.remove('result');
      return;
    }
    go.hidden = !show;
    if (!show || !st?.result) {
      document.body.classList.remove('result');
      syncVeil();
      return;
    }
    presentResult(go, wasHidden);
    // Hold the Seeds line's slot from the card's first frame while a proof settles (see
    // `settleSeedsForCard`): the award lands IN PLACE instead of pushing the card's content down.
    go.querySelector<HTMLElement>('.go-card')?.classList.toggle('seed-slot', app.goSeedSlot);
    const r = st.result;
    const won = r.winner === HUMAN;
    const campaign = app.campaignLevel;
    // Which kind of campaign match this was (owner, 2026-10-24): a TUTORIAL replay returns to the
    // Tutorial it came from; a REPLAY of a level behind the place has no next level to lead to.
    const tutorial = !!campaign && app.tutorialReplay;
    const replay = !!campaign && !tutorial && app.campaignReplay;
    // The next level the win unlocked (null on a loss, on a replay, in a tutorial, and past the last
    // built level — read from the level data, never a hardcoded count, so a worker adding levels
    // needs no change here).
    const next = campaign && won && !tutorial && !replay ? nextCampaignLevel(campaign.number) : null;
    // ONE CARD (owner, 2027-01-01): every finish of the online game wears it, from the first win on.
    // The locked futa04 line keeps the classic column.
    const planetCard = ENDGAME_PLANET;
    // "See the board" belongs to the classic card alone: the planet card shows the final position in
    // RESULT instead (owner brief: Board left the key row).
    $('go-board').hidden = planetCard;
    $('go-title').textContent = won
      ? campaign ? CAMPAIGN.levelWon(campaign.number) : RESULT.won
      : resultTitle(r, HUMAN);
    // The campaign's own lockup: LEVEL 12 over COMPLETE (same sentence, different shape).
    if (campaign && won && $('go-title').textContent === CAMPAIGN.levelWon(campaign.number)) {
      paintGoTitle(CAMPAIGN.levelWon(campaign.number), true);
    }
    // A loss keeps the honest outcome words; the level rides above them as context, never as a
    // second title. A win already names the level, so the context line stays away — except in the
    // Tutorial, where the win's title is the lesson's own and the line says where the card returns to.
    const context = document.getElementById('go-context');
    if (context) {
      let label = tutorial
        ? `${TUTORIAL_REPLAY.title} · ${CAMPAIGN.levelLabel(campaign.number)}`
        : campaign && !won ? CAMPAIGN.levelLabel(campaign.number) : '';
      // THE PLANET CARD'S TOP ROW (owner feedback, 2026-11-11: "brand mark and the level kicker on one
      // top row (mark left, LEVEL 65 right)"). The level moves OUT of the title and into that cell, so
      // the outcome word stands alone as the card's one big line — one level line, never two.
      if (planetCard && campaign && won) {
        label = $('go-title').querySelector('.go-kicker')?.textContent ?? CAMPAIGN.levelLabel(campaign.number);
      }
      context.textContent = label;
      context.hidden = label === '';
    }
    // The subtitle used to name the level ("Level 6 · Branching Out"). The owner removed level and
    // chapter NAMES everywhere (2026-10-16): the title already says which level it was, so naming it
    // again below was repetition, and "Branching Out" tells a player nothing they can use. What is
    // left is the one genuinely useful note — what the win unlocked.
    if (campaign) {
      const note = tutorial || replay
        ? ''
        : won && !next ? CAMPAIGN.chapterDone : '';
      $('go-sub').textContent = note;
      $('go-sub').hidden = note === '';
    } else {
      // A practice match: which difficulty it was — never the internal opponent level (owner).
      $('go-sub').textContent = app.faceDown?.active() ? app.faceDown.result() : RESULT.practice(currentMatchLabel());
      $('go-sub').hidden = false;
    }
    // What this level was teaching, said back to the player once they have won it: the "you did it,
    // and here is what you just learned" beat. Only on a guided level, only on a win. Guarded by id:
    // a stale cached shell without the line must not break the finish card.
    // A lesson's finish card says how it was won, in one line (and its title is the lesson's own).
    const taught = lessonActive();
    // A WON lesson says the lesson was learned: `Lesson 3` over `Learned`, the same two-line lockup
    // a campaign win uses (paintGoTitle splits on the last space). Level 10 keeps its one send-off
    // line. A LOSS never reaches here: it keeps the honest resultTitle painted above.
    if (taught && won) paintGoTitle(taught.finish.title, !graduates(taught));
    const learned = taught
      ? (won && taught.finish.learned ? `${LESSON.learned}: ${taught.finish.learned}` : '')
      : campaign && won ? ONBOARD.recap(campaign.number) : '';
    const learnedEl = document.getElementById('go-learned');
    if (learnedEl) {
      learnedEl.textContent = learned;
      learnedEl.dataset.icon = learned ? taught?.finish.icon ?? '' : '';
      learnedEl.hidden = learned === '';
    }
    // The owner's rule (2026-10-16): after a WON campaign level the first button is "Next level" — the
    // next level starts straight away, with no walk back to the list to pick it. The last built level
    // has no next, and a replay behind the place unlocks nothing, so that slot becomes PLAY AGAIN
    // (owner brief, 2026-11-11 removed "Back to levels": the player only plays their latest level).
    // Which one leads is decided in one pure place (`finishLead`); the next level is the level DATA's.
    const lead = finishLead({ online: false, campaign: !!campaign, won, hasNext: !!next, tutorial, replay });
    const leadWord = lead === 'next-level' ? CAMPAIGN.nextLevel
      : lead === 'back-to-tutorial' ? TUTORIAL_REPLAY.back
      : won ? 'Play again' : 'Try again';
    $('go-rematch').textContent = leadWord;
    $('go-rematch').setAttribute('aria-label', leadWord);
    // Lessons 1-9 pay no Seeds: no Seeds line at all on their finish card. Level 10 pays 100 once, and
    // its won card now explains THE PLANET over the live map (owner brief, 2026-11-11).
    if (taught && taught.level !== FINAL_LESSON.level) app.seedRewardMessage = '';
    paintGoSeeds();
    const other = $('go-other');
    // The old "Back to levels" is gone for good. On a classic card the only second way out left is a
    // practice match's Change difficulty; the planet card carries it inside RESULT instead.
    const otherWord = 'Change difficulty';
    other.hidden = !!campaign || ENDGAME_PLANET;
    other.textContent = otherWord;
    other.setAttribute('aria-label', otherWord);
    $('go-menu').textContent = RESULT.backToMenu;
    $('go-menu').setAttribute('aria-label', RESULT.backToMenu);
    $('go-menu').dataset.target = 'menu';
    go.className = `gameover ${r.winner === HUMAN ? 'won' : r.winner === null ? 'draw' : 'lost'}`;
    $('go-score').innerHTML = `<span class="you">${r.scores[HUMAN]}</span><span class="dash">–</span><span class="bot">${r.scores[BOT]}</span>`;
    // overhaul item 20: the final score counts up once, calmly (not with Reduce motion or Speed Off)
    if (timeScale() > 0 && !app.settings.reduceMotion && !app.goCounted) {
      app.goCounted = true;
      const els = [$('go-score').querySelector('.you')!, $('go-score').querySelector('.bot')!];
      const to = [r.scores[HUMAN], r.scores[BOT]];
      const t0 = performance.now();
      // juice-plus 9: a soft wood tick follows the count, thinned (juice-plus/count-ticks.ts)
      const ticker = juicePlusOn() && app.settings.sound ? countTicker() : null;
      const tick = ({ now }: { now: number }) => {
        const k = Math.min(1, (now - t0) / 900);
        // Juice pass 2, item 3: the two numbers race. The loser's is home first; the winner's lands
        // last and takes the one click. A draw counts together, as before.
        const lead = r.winner === null ? null : r.winner === HUMAN ? 0 : 1;
        const shown = to.map((v, i) => Math.round(v * resultCount(k, lead === null || lead === i)));
        els.forEach((el, i) => (el.textContent = String(shown[i])));
        const step = ticker?.(now, shown[0]! + shown[1]!, k) ?? null;
        if (step !== null) sound.scoreTick(step, COUNT_TICK.gain);
        if (k < 1) scheduler.request('result-score', tick);
        else if (lead !== null) anim(els[lead], [{ transform: 'scale(1)' }, { transform: `scale(${JUICE.winnerPopScale})`, offset: 0.35 }, { transform: 'scale(1)' }], { duration: JUICE.winnerPopMs, easing: EASE.settle });
      };
      scheduler.request('result-score', tick);
    }
    setGoExtra('go-cut', !!app.session?.biggestCut);
    // Every offline match — practice, campaign and a tutorial replay — can be watched back from its
    // own log in memory. There is no stored list offline (owner's decision, 2026-10-25).
    setReplayAvailable(!!app.session && app.session.log.length > 0 && !app.blitzMatch, !!taught && taught.level !== FINAL_LESSON.level && !planetCard);
    $('go-share').textContent = RESULT.share;
    // A real game of the course says how it ended and keeps its one tip, like every other match.
    const teaching = isTeaching(taught);
    $('go-reason').textContent = teaching ? '' : resultReason(r, HUMAN);
    const tip = teaching ? null : (lossTip({ result: r, viewer: HUMAN, history: st.history ?? [], board: st.board, terrain: st.terrain })?.text ?? null);
    paintTip($('go-tip'), tip);
    // The Blitz TEMPO line was removed (owner, 2026-11-13: remove "TEMPO 19.8 s left a turn · fastest
    // 3.9 s" from Blitz). The tempo is still measured (logic/blitz.ts) but never shown.
    if (taught) $('go-sub').hidden = true;
    // The win that opened a mode says so, in one line (menu/unlocks.ts); any other win says what is next (logic/next-goal.ts).
    const forward = campaign && won && !replay && !tutorial ? campaign.number : 0;
    const goal = forward ? nextGoal({ level: forward, last: CAMPAIGN_LEVELS.length, shut: app.unlocks.shut, skinAt: (n) => { const id = n > 10 ? chapterUnlock(n / 10) : null; return id && SKIN_NAMES[id]; } }) : null;
    const said = (forward && app.unlocks.opened(forward)) || (goal ? NEXT_GOAL(goal) : '');
    if (said) {
      $('go-sub').textContent = said;
      $('go-sub').hidden = false;
      // one line under the score: what this win opened, or how near the next thing is
      if (planetCard && learnedEl) learnedEl.hidden = true;
    }
    // THE DOUBLE HARVEST (surprise, 2026-10-29): this match's final position, stamped as one small
    // figure. (The one-line summary that sat beside it was removed, owner 2026-10-30.)
    paintVerdict(offlineVerdict(st));
    const breakdown = RESULT.breakdown(breakdownPart(st, HUMAN), breakdownPart(st, BOT));
    $('go-break').textContent = breakdown;
    const record = statsLine(app.stats);
    $('go-stats').textContent = record;
    setGoExtra('go-stats', true);
    const highlights = gameHighlights(st.history ?? [], HUMAN);
    paintHighlightList($('go-highlights'), highlights);
    go.dataset.anatomy = planetCard ? 'planet' : 'classic';
    $('go-result').hidden = !planetCard;
    const reason = teaching ? '' : resultReason(r, HUMAN);
    finishResult = {
      outcome: $('go-title').textContent ?? '',
      score: [r.scores[HUMAN], r.scores[BOT]],
      reason,
      breakdown,
      stats: record,
      highlights,
      tip,
      // The board window shows the board as it stands even without a result: never an empty window.
      harvest: offlineVerdict(st) ?? harvestFigure(st.board, st.config, HUMAN, st.terrain),
      share: true,
      cut: !!app.session?.biggestCut,
      difficulty: !campaign,
    };
    // Level 10's teaching, under the live map: the planet explains itself where it is used.
    // The window belongs to the card's entrance (same rule as the online branch above): a later
    // re-render of an already-open card must not bump the finish card id, restart the decide timer
    // or re-consume a planet-run slot.
    // (levels 1-9 pay nothing, so there is no balance to wait for and no tile to grow: their own board)
    const lesson = !!taught && taught.level !== FINAL_LESSON.level;
    if (wasHidden) syncFinishWindow(planetCard, won && !lesson, !!taught && taught.level === FINAL_LESSON.level && won, finishResult.harvest);
    // A fresh finish starts folded (see the online branch): the card shows the result and the ways
    // forward, and the details wait behind "More" — that is what keeps it on one phone screen.
    if (wasHidden) setGoExtrasOpen(false);
    else syncGoExtras();
    $('go-rematch').focus();
    // last, when the card is laid out as it will stand: the win takes the card
    if (wasHidden && finishResult.harvest) app.cardWin(go, r.winner === HUMAN, finishResult.harvest.cells);
  }
  return { cardShows, hideGameOver, prefetchFinishBalance, renderGameOver, rememberBalance, paintGoSeeds, setGoExtrasOpen, openFinishResult, closeFinishResult, openReplayForFinish, openPastReplay };
}
