// Starting games: the boxes the starter ritual flies between (the draw pile, the centre tile, a
// home tile), `runStarterRitual`, warming the first board, `startGame` (the deal, the Seeds ticket,
// the session, the ritual), `startCampaignLevel`, the Blitz match and its timeout turn, the
// campaign's deal and its rest notice. Moved out of main.ts unchanged (a dynamic import's path is
// rebased to this folder) and mounted where it used to run. `app` carries main.ts's functions and
// getters (setters where these write) for its live state; nothing here keeps a copy.
import { ladderLevel } from '../../../src/bots/levels.js';
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import { dealsRandomly, isUnlocked } from '../../../src/campaign/index.js';
import type { CampaignLevel, CampaignProgress } from '../../../src/campaign/index.js';
import { coordKey, homeCoord, newGame, newMatch } from '../../../src/engine/index.js';
import type { Action, Player, RulesConfig, State } from '../../../src/engine/index.js';
import { CAMPAIGN, OPP } from '../../../src/strings.js';
import type { BlitzPractice } from '../blitz/practice.js';
import { FEATURES, IS_FUTA04, IS_TEST } from '../channel.js';
import { lessonFor, lessonOpening, tutorialLessonFor } from '../lessons/lessons.js';
import type { Lesson } from '../lessons/lessons.js';
import type { ActivityName } from '../logic/activity-queue.js';
import { blitzTimeoutAction } from '../logic/blitz.js';
import { dealFor, readRest, restLeftMs, startDeal, writeRest } from '../logic/campaign-deals.js';
import { isReplay, overridesForMatch } from '../logic/campaign.js';
import { matchLabel, opponentFor } from '../logic/difficulty.js';
import type { DifficultyId } from '../logic/difficulty.js';
import type { Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { offlineRitualKey, playsStarterRitual, starterRitualView } from '../logic/starter-ritual.js';
import type { StarterRitualView } from '../logic/starter-ritual.js';
import { onlineBuildEnabled } from '../online/config.js';
import { isOnlineDuel } from '../online/duel-runtime.js';
import { practiceStreaks } from '../online/practice-streak-sync.js';
import { seedPlayerId } from '../online/seed-settle.js';
import { takeShelfTicket } from '../online/ticket-shelf.js';
import { boardIsDown, parksPlanet } from '../descent/pad.js';
import { playStarterRitual } from '../player/starter-ritual.js';
import { measureAtRest } from '../ui/at-rest.js';
import { thudPile } from '../ui/feel.js';
import { INTERFACE_MOTION } from '../ui/interface-motion.js';
import { warmBot } from '../ui/botClient.js';
import { preloadSets } from '../ui/skin-feel.js';
import { faGroundUrlOf } from '../ui/forestAsh.js';
import { boardGroundFor, boardSidesFor } from '../ui/skinChoice.js';
import { vibrate } from '../ui/sound.js';
import type { Sound } from '../ui/sound.js';
import { $, BOT, HUMAN, store } from './shared.js';
import type { CoachProgress } from './shared.js';
import type { ReadableMoves } from '../readable/board-cues.js';
import { isFaceDown } from '../../../src/facedown/index.js';
import { FACE_DOWN } from '../face-down/words.js';

const SEEN_KEY = 'severgrow.seen';

export type StartGameHooks = {
  /** Readable moves (/test only, web/src/readable/): null everywhere else. */
  readonly readable: ReadableMoves | null;
  readonly announceTurn: (player: Player, label?: string, soundDelay?: number) => void;
  readonly beginSession: (state: State, c: CoachProgress | null, log?: readonly Action[], base?: State | null, holdForRitual?: boolean) => void;
  readonly blitz: BlitzPractice | null;
  blitzMap: number | null;
  blitzMatch: boolean;
  campaignLevel: CampaignLevel | null;
  readonly campaignProgress: CampaignProgress;
  readonly campaignRandomDeals: boolean;
  campaignReplay: boolean;
  readonly cancelSel: () => void;
  readonly dealIn: (afterScheduled?: (dealSeconds: number) => void) => void;
  readonly defaultArt: typeof import('../ui/defaultArtBoard.js') | null;
  drawPileAnchorKey: string;
  finishPayout: Promise<number | null> | null;
  readonly firstToolTips: () => void;
  gameDifficulty: DifficultyId | null;
  gameLevel: BotLevel;
  gameOverDismissed: boolean;
  handSettled: boolean;
  readonly humanPlay: (a: Action, opts?: { auto?: boolean; flightFrom?: DOMRect; }) => void;
  readonly lab: {
  camera: ReturnType<typeof import('../player/camera.js').installCamera>;
  overrides: () => Partial<RulesConfig>;
  thinking: (on: boolean) => void;
  watchingChanged: (w: { level: number; pause: number } | null) => void;
} | null;
  lessonAnswerText: string;
  lessonNow: Lesson | null;
  lessonSeen: Set<string>;
  lessonShownKey: string;
  log: string[];
  readonly motionOn: () => boolean;
  readonly noteActivity: (name: ActivityName) => void;
  overlapFor: unknown;
  pregameHold: boolean;
  readonly randomSeed: () => number;
  readonly refillTicketShelf: () => void;
  readonly render: () => void;
  readonly resetLessonRepeat: () => void;
  restarting: boolean;
  resultAdvance: boolean;
  readonly save: () => boolean | undefined;
  readonly saveLessonMeta: () => void;
  readonly scheduleBot: () => undefined;
  seedRewardMessage: string;
  seedServerWarmed: boolean;
  readonly session: Session | null;
  readonly settings: Settings;
  readonly sheet: (id: string | null) => void;
  readonly showScreen: (name: "menu" | "levels" | "campaign" | "game") => void;
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly sound: Sound;
  startGameGeneration: number;
  readonly startLessonStage: () => void;
  thumbOverlap: number;
  readonly TRAINING_REWARD_TICKET_KEY: string;
  trainingRewardDeal: { seed: number; botLevel: number } | null;
  trainingRewardTicketId: string | null;
  readonly turnGuide: import('../player/turn-guide.js').TurnGuide | null;
  tutorialReplay: boolean;
  warmDiag: { cold: boolean; waitedMs: number } | null;
  watching: { level: Level; pause: number } | null;
};

export function mountStartGame(app: StartGameHooks) {
  const {
    announceTurn, beginSession, cancelSel, dealIn, defaultArt, humanPlay, motionOn, noteActivity,
    randomSeed, refillTicketShelf, render, resetLessonRepeat, save, saveLessonMeta, scheduleBot,
    sheet, showScreen, sound, startLessonStage, TRAINING_REWARD_TICKET_KEY,
  } = app;

  /** The real draw pile, measured at the moment of exit, so the deck lands on it rather than on a guess. */
  const drawPileRect = (): DOMRect | null => {
    const pile = document.querySelector<HTMLElement>('#deck .pile-card') ?? document.getElementById('deck');
    const rect = pile?.getBoundingClientRect();
    return rect && rect.width > 1 && rect.height > 1 ? rect : null;
  };

  /** The middle hex, as painted. The ritual seats the gathered deck's emblem on this tile. */
  const centerTileRect = (): DOMRect | null => {
    if (!app.session) return null;
    try {
      const hex = document.querySelector<SVGGraphicsElement>('#board .hex-cell[data-key="0,0"] .hex');
      // Where the tile will REST once the board's entrance has landed, so the ritual emblem goes
      // straight to its final place and the board rises into it (owner, 2026-11-09).
      const rect = measureAtRest(document.getElementById('board-wrap'), () => hex?.getBoundingClientRect());
      return rect && rect.width > 1 && rect.height > 1 ? rect : null;
    } catch {
      return null;
    }
  };

  /** One home tile as painted: the ritual places each dealt card beside its owner's own home. */
  const homeTileRect = (seat: Player): DOMRect | null => {
    if (!app.session) return null;
    try {
      const key = coordKey(homeCoord(seat, app.session.state.config));
      const hex = document.querySelector<SVGGraphicsElement>(`#board .hex-cell[data-key="${key}"] .hex`);
      const rect = measureAtRest(document.getElementById('board-wrap'), () => hex?.getBoundingClientRect());
      return rect && rect.width > 1 && rect.height > 1 ? rect : null;
    } catch {
      return null;
    }
  };

  /** One entry point for the ritual's presentation everywhere a match begins. */
  async function runStarterRitual(view: StarterRitualView): Promise<void> {
    // The Planet lands first, then the cards come: together, the cards and their cover hid the flight.
    if (parksPlanet()) {
      const generation = app.startGameGeneration, held = app.pregameHold;
      app.pregameHold = true; // no move can be made in that second either
      await boardIsDown();
      if (generation !== app.startGameGeneration || $('game').hidden) return; // left, or another match began
      app.pregameHold = held;
      if (!$('sheet-menu').hidden) return; // the player opened the menu meanwhile: that is what they want to see
    }
    await playStarterRitual({
      view,
      reduceMotion: app.settings.reduceMotion,
      tempo: app.settings.speed,
      youLabel: 'You',
      opponentLabel: OPP.label,
      deckTarget: drawPileRect,
      // Display seat 0 is always the local player (moss/tree), online and offline alike.
      homeRects: () => ({ you: homeTileRect(HUMAN), opponent: homeTileRect(BOT) }),
      centerTile: centerTileRect,
      // the emblem's hex locks onto the middle tile: one short tick where the device and the setting allow
      onUnlock: () => { vibrate(app.settings.vibration, 8); if (app.settings.sound) sound.ritualLock(); },
      // 0.85: the draw pile thuds as the ritual's deck lands on it.
      onFiled: () => { thudPile($('deck'), 1, motionOn(), INTERFACE_MOTION.easeOpen); if (app.settings.sound) sound.ritualFiled(); },
      // every movement of the ceremony has its sound, started by the ceremony's own beat (owner, 2026-12-02)
      onBeat: (beat, ms) => { if (app.settings.sound) sound.ritual(beat, ms / 1000, view.starter === 'you'); },
    });
  }

  /**
   * Cold first visit only: one short, bounded wait for the board art that the first lesson composes.
   * The pictures are already downloading from the module that draws them while the menu is up, so on
   * a fast connection this measures 0-3 ms (decode only). Its real job is the slow one: there the cap
   * bounds the wait and play starts anyway, with the board filling in exactly as it did before. No
   * spinner, no separate loading screen, no overlay, nothing while the page is hidden. It runs once
   * per visit and leaves no timer behind.
   */
  const WARMED_KEY = 'severgrow.board-warmed.v1';
  const FIRST_WARM_CAP_MS = 800;
  let firstWarm: Promise<void> | null = null;

  function warmFirstBoard(): Promise<void> {
    if (app.warmDiag) return firstWarm ?? Promise.resolve();
    if (firstWarm) return firstWarm;
    if (!defaultArt || store.get(WARMED_KEY)) {
      app.warmDiag = { cold: false, waitedMs: 0 };
      return Promise.resolve();
    }
    if (document.hidden) {
      // Nothing runs while the page is hidden: the art still loads, the board takes it as it comes.
      app.warmDiag = { cold: true, waitedMs: 0 };
      return Promise.resolve();
    }
    const t0 = performance.now();
    firstWarm = new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        app.warmDiag = { cold: true, waitedMs: Math.round(performance.now() - t0) };
        store.set(WARMED_KEY, '1');
        resolve();
      };
      const timer = window.setTimeout(finish, FIRST_WARM_CAP_MS);
      defaultArt!.preloadBoardArt();
      void defaultArt!.boardArtReady.then(finish);
    });
    return firstWarm;
  }

  async function startGame(
    seed: number,
    level: BotLevel = app.settings.level,
    watch: { level: Level; pause: number } | null = null,
    /**
     * THE SEAM. Only the offline campaign screen passes a level here. `campaignLevel` is what makes
     * `save()` use the campaign's own key; every other caller (classic, tutorial, rematch, a URL seed)
     * leaves it null, so no other match can carry a campaign board. Online never calls this at all —
     * its board comes from the server.
     */
    campaign: CampaignLevel | null = null,
    /**
     * The TRAINING tier this offline game came from, or null. It is what the one-game carry-over is
     * recorded against when the game ends; online never calls this at all, so it stays null there.
     */
    difficulty: DifficultyId | null = null,
    /**
     * A TUTORIAL replay (Settings → Tutorial): the SAME campaign level and opening, played without
     * touching progress or the resume save. Default false, so no other caller can become one.
     */
    tutorial = false,
    /**
     * EXPERIMENTAL Blitz (/test/ only): the campaign board's config and the map's number, with the
     * flag being non-null. Null for EVERY other caller, so the ordinary practice / campaign / tutorial
     * path reads exactly the overrides and base it always did.
     */
    blitzStart: { config: CampaignLevel['config']; map: number } | null = null,
    /** A match that opens by rules of its own (Face Down): its position, always kept as the save's base. */
    opened: State | null = null,
  ) {
    let generation = ++app.startGameGeneration;
    app.seedServerWarmed = false;
    // PRACTICE STREAKS (owner, 2026-11-18): a game that takes the offline save's place abandons the
    // practice game still unfinished there (reset), and a Practice key's game opens its own streak game.
    // Campaign, tutorial and watched games never touch a streak (the practice save stays resumable).
    if (FEATURES.practiceStreaks && !campaign && !tutorial && !watch) {
      const tier = blitzStart ? 'blitz' : difficulty;
      if (tier) practiceStreaks().started(tier, seed);
      else practiceStreaks().abandonOpen();
    }
    app.finishPayout = null;
    // One of the player's games (the guide's HOW TO PLAY label shows in the first few). A watched game,
    // a tutorial replay and a Blitz game are not the player's own learning games.
    app.turnGuide?.reset();
    // (the deal's sound is played card by card in `dealIn`, as each card lands in the hand)
    // THE THREE THINGS THE DEAL NEEDS ARE FETCHED AT THE SAME TIME, NEVER ONE AFTER ANOTHER (owner,
    // 2026-11-15: "in practice match, pressing the level takes several seconds to start"). They have
    // nothing to do with each other — the first lesson board's own art, the card faces, and the Seeds
    // ticket — and each has its own cap, so waiting for them side by side costs the SLOWEST one
    // instead of their sum. Nothing here starts a game sooner than its inputs are ready: every one of
    // them is still awaited, with the same caps, before the board and the hand are built below.
    // The first lesson board on a cold first visit waits (briefly, capped) for its own art. Repeat
    // visits, the side menu and every non-lesson game skip this entirely.
    const firstBoard = campaign ? warmFirstBoard() : Promise.resolve();
    // Card faces decode while the menu is up. Await them (capped ~2 s) before the deal so mid-game
    // class flips do not jump the hand art (owner, 2026-11-07). Already-ready = 0 ms, never theater.
    const cardsReady = import('../player/cards.js')
      .then((cards) => Promise.race([cards.preloadCardArt().catch(() => undefined), new Promise<void>((r) => setTimeout(r, 2000))]))
      .catch(() => undefined);
    // A server-issued ticket makes a new Training result verifiable. An offline start stays playable
    // with its local seed, but cannot claim spendable Seeds without a prior ticket. Guests are paid
    // too (owner, 2026-11-08) — the wait must cover minting a guest on a cold Edge, not only a warm
    // identity's round trip (see TRAINING_TICKET_WAIT_MS).
    // The top of Hard (and of Blitz's ladder) rotates the rivals in, chosen by this game's seed. Decided
    // BEFORE the Seeds ticket, so the ticket names the bot this game is really played against.
    let ticketId: string | null = null;
    // A READY TICKET (online/ticket-shelf.ts, owner 2026-11-13: "should be way quicker and snappy"): one
    // fetched ahead for this tier at this level starts the deal at once. It already names its bot (the
    // Hard rotation was chosen when it was fetched).
    //
    // WHY THIS IS THE ONLY THING THE TAP CAN EVER WAIT ON (owner, 2026-11-15: "find a way for it to be
    // instant ... seeds can load at the end of game"). The deal is played from the TICKET's seed: the
    // server replays the proof from it (`verifyTrainingProof(ticket.seed, …)`, server/src/seeds/
    // service.ts), so a ticket must be in hand before the hand is dealt or the win cannot be paid at
    // all. The ticket is therefore fetched at BOOT and when the Practice picker opens
    // (`warmTicketShelfAtBoot` / `refillTicketShelf`), never at the tap: the tap takes it off the shelf
    // with no network. Only a device whose first practice tap beats the very first guest mint waits at
    // all, and then for the REMAINDER of a request already in flight, capped as before so its payout
    // can never regress.
    const shelfTierLevel = level;   // the tier's own level, before the Hard rotation moves the bot
    const ready = difficulty && onlineBuildEnabled() && !IS_TEST ? takeShelfTicket(store, seedPlayerId(), difficulty, shelfTierLevel) : null;
    if (ready) {
      level = ready.botLevel as BotLevel;
      seed = ready.seed;
      ticketId = ready.id;
    } else if (!campaign && (difficulty !== null || blitzStart !== null)) level = opponentFor(level, seed);
    // NO TICKET ON THE SHELF: THE PHONE DEALS AT ONCE (owner, 2026-11-16: Practice "should be nearly
    // instant"; asked, he chose the campaign's random-deal method). The tap used to wait for a ticket
    // here: measured on /test against the live server, 3.3 s for a returning player and up to 9.4 s for a
    // new one. Now this game is dealt from its own seed, and its proof names that deal; the server issues
    // the matching ticket when the proof arrives and checks it like any other (server/src/seeds/service.ts
    // dealTicket). Nothing in the tap waits on the network. The shelf is restocked in the background, so
    // the next game takes a ticket as before.
    const deal = !ready && difficulty && onlineBuildEnabled() && !IS_TEST ? { seed, botLevel: level } : null;
    if (deal) refillTicketShelf();
    const dealt = [!campaign && !tutorial && !watch ? seed : null, campaign && !watch ? campaign.number : null] as const;
    // The board and both sides' set pictures decode beside the card faces (capped at 600 ms; the sets where skins are on), so the
    // opponent's tiles never pop in on the first landing (ui/skin-feel.ts).
    const setsReady = preloadSets(boardSidesFor(...dealt), { also: [faGroundUrlOf(boardGroundFor(...dealt))] });
    await firstBoard;
    if (generation !== app.startGameGeneration) return;
    await cardsReady;
    if (generation !== app.startGameGeneration) return;
    await setsReady;
    if (generation !== app.startGameGeneration) return;
    app.trainingRewardTicketId = ticketId;
    app.trainingRewardDeal = ticketId ? null : deal;
    if (ticketId) store.set(TRAINING_REWARD_TICKET_KEY, JSON.stringify({ seed, id: ticketId }));
    else if (deal) store.set(TRAINING_REWARD_TICKET_KEY, JSON.stringify({ seed, deal }));
    else store.remove(TRAINING_REWARD_TICKET_KEY);
    app.seedRewardMessage = difficulty && onlineBuildEnabled() && !ticketId && !deal
      ? 'Seed rewards unavailable for this match' : '';
    app.drawPileAnchorKey = '';
    app.watching = IS_TEST ? watch : null;
    app.thumbOverlap = 0;
    app.overlapFor = null;
    if (IS_TEST) {
      document.body.classList.toggle('lab-watching', !!app.watching);
      app.lab?.watchingChanged(app.watching);
    }
    store.set(SEEN_KEY, '1');
    app.gameLevel = level;
    app.gameDifficulty = difficulty;
    app.campaignLevel = campaign;
    app.blitzMatch = !!blitzStart;
    app.blitzMap = blitzStart?.map ?? null;
    app.tutorialReplay = !!campaign && tutorial;
    // Read the place BEFORE the match can change it (see `campaignReplay`).
    app.campaignReplay = !!campaign && isReplay(app.campaignProgress, campaign);
    // (Settings → Tutorial always opens one of the ten lessons, whichever way levels 1-10 teach.)
    app.lessonNow = campaign ? (tutorial ? tutorialLessonFor(campaign.number) : lessonFor(campaign.number)) : null;
    app.lessonSeen = new Set();
    resetLessonRepeat();
    app.lessonAnswerText = '';
    app.lessonShownKey = '';
    if (app.lessonNow) saveLessonMeta();
    // Campaign first (the only production source of overrides), then the test copy's Lab experiment,
    // otherwise {} — the classic game's own configuration. A Blitz match names its campaign board
    // directly (it is NOT a campaign match: no key, no progress, no lesson).
    const overrides = blitzStart
      ? blitzStart.config
      : overridesForMatch(campaign, IS_TEST, IS_TEST && app.lab ? app.lab.overrides() : {});
    // Futasaku 0.4 starts from the engine's versioned match setup, so the client and the server
    // verifier agree on who moves first. The classic live channel keeps its historical player-0 start.
    // Levels 1-8 and 10 open from their lesson's authored position (the engine's own cards and board);
    // level 9 is a FREE lesson — `lessonOpening` deals the campaign level's own real match.
    const opening = opened ? opened : app.lessonNow ? lessonOpening(app.lessonNow) : IS_FUTA04 ? newMatch(seed, overrides) : newGame(seed, overrides);
    const opponentStarts = opening.startingPlayer === BOT;
    const state: State = opening;
    app.log = [
      campaign
        ? `${CAMPAIGN.started(campaign.number)}. ${opponentStarts ? `${OPP.label} goes first.` : 'You go first.'}`
        : isFaceDown(state) ? FACE_DOWN.started(opponentStarts)
        : `New ${matchLabel({ campaign: null, difficulty, botLevel: ladderLevel(level) })} practice match. ${opponentStarts ? `${OPP.label} goes first.` : 'You go first.'}`,
    ];
    // The pre-game ritual is the product's own opening for every match — practice, a campaign level
    // from 9 on (level 9 is the first real game; the hand-held lessons end at 8), and online. Levels
    // 1-8 keep their authored openings and skip it. The board/session is prepared BEFORE the ritual so
    // the player sees the real match behind it and the first legal tap is available the instant it
    // leaves.
    const playRitual = playsStarterRitual(IS_FUTA04, campaign?.number ?? null) || (IS_FUTA04 && !!app.lessonNow?.real);
    // A campaign match always keeps its opening as the replay base: the save must replay under the
    // LEVEL's config (its authored board), never under the default config. A Blitz match does the same
    // for its campaign board, so a reload replays the map, not a regenerated default one.
    beginSession(state, null, [], campaign || opponentStarts || blitzStart || opened ? state : null, playRitual);
    // The bot's worker starts now, while the opening plays, not on its first move (a scripted lesson
    // opponent never asks it, so those levels leave it alone).
    if (!app.lessonNow || !('script' in app.lessonNow.opponent)) warmBot();
    // A lesson's stage card waits for the ritual below: the ceremony owns the screen until it
    // resolves, and level 10's send-off is the last beat before the first move. Levels 1-8 have no
    // ritual, so their stage starts here, exactly as it always has.
    if (app.lessonNow && !playRitual) startLessonStage();
    // beginSession freshens the generation token for THIS match; another entry starting a match now
    // would supersede it and the checks below would stop this older start from touching that one.
    generation = app.startGameGeneration;
    save();
    if (playRitual) {
      const view = starterRitualView(
        offlineRitualKey(seed),
        opening.startingPlayer ?? opening.turnPlayer,
        HUMAN,
      );
      try {
        await runStarterRitual(view);
      } catch {
        /* presentation can never hold the match */
      } finally {
        if (generation === app.startGameGeneration) app.pregameHold = false;
      }
      if (generation !== app.startGameGeneration) return;
      // The hand has NOT been dealt yet: `dealIn()` below starts it. `beginSession` set
      // `handSettled = true` (it cannot know a ritual is coming), so without this the send-off would
      // paint during this render and then sit there while the cards flew in — a beat with the hand
      // still moving, which is exactly what a lesson must never show. Holding the gate makes the
      // send-off the last beat before the first move, as intended.
      app.handSettled = false;
      render(); // lift the ritual gate and draw the controls in their real, playable state
      // Every lesson still opens with its stage card, level 10 included: `lessons-3` pins that
      // contract for all ten levels, and the ceremony precedes it rather than replacing it.
      if (app.lessonNow) startLessonStage();
    }
    app.firstToolTips();
    app.readable?.matchOpened();
    // the turn is announced once the deal's cards are scheduled, and its ring sounds after the last of them
    dealIn((dealSeconds) => announceTurn(state.turnPlayer, undefined, dealSeconds));
    // The bot was held while the cards were on screen; start its clock only now (live's rule), for
    // THIS match, before the door to the next one is opened.
    if (playRitual) scheduleBot();
    // Only then release the restart guard. The flags are released by the new session, not by a timer,
    // so a double tap can never start two games: a press that arrives while `restarting` is still set
    // is dropped, and the match it would have replaced has already had its bot scheduled.
    app.restarting = false;
    app.resultAdvance = false;
  }

  /** Opens a campaign level as a fresh, reproducible match. The fixed seed makes the start identical. */
  function startCampaignLevel(level: CampaignLevel) {
    // ONE door, and it checks the order itself: a level is only startable when every level before it
    // has been won. The tiles already disable locked levels, but a guard here means no future caller
    // (a deep link, a test hook, a stale save) can skip the campaign by starting a level directly.
    if (!isUnlocked(app.campaignProgress, level)) return showScreen('campaign');
    const deal = campaignDealFor(level);
    if (deal === null) return;
    app.gameOverDismissed = true;
    if (level.number === 1) noteActivity('lesson1_started');
    void startGame(deal, level.botLevel, null, level);
  }

  /**
   * EXPERIMENTAL BLITZ (/test/ only). Opens one Blitz match on the given campaign board (30-70). The
   * bot level is the persisted ladder's (9, or 8 after two losses in a row) and the DEAL is a fresh
   * random one; only the MAP is that campaign level's authored board. It is NOT a campaign match:
   * `campaign` stays null, so it has no campaign key, no progress and no lesson.
   */
  async function startBlitzMatch(map: CampaignLevel): Promise<void> {
    if (!app.blitz) return;
    app.gameOverDismissed = true;
    await startGame(randomSeed(), app.blitz.botLevel(), null, null, null, false, { config: map.config, map: map.number });
  }

  /**
   * My Blitz clock ran out (0.82; owner 2026-11-06: "Turn ends, worst card thrown"). The turn ends on its
   * own — draw if not drawn, stop growing, throw the lowest card (logic/blitz.ts blitzTimeoutAction) —
   * and the match goes on. Each step is an ordinary auto move, so it animates and saves like any other.
   */
  function blitzTimeoutTurn(): void {
    if (!app.session || !app.blitz || !app.blitzMatch || isOnlineDuel()) return;
    cancelSel();
    app.smartCockpit?.event({ message: 'TIME', priority: 80, duration: 1200, mode: 'red' });
    for (let i = 0; i < 4; i++) {
      const st = app.session.state;
      if (st.phase === 'GAME_OVER' || st.turnPlayer !== HUMAN || st.actor !== HUMAN) break;
      const a = blitzTimeoutAction(app.session.view);
      if (!a) break;
      humanPlay(a, { auto: true });
    }
  }

  /**
   * RANDOM DEALS (owner, 2026-11-01): the deal a NEW attempt at a campaign level is played on, or
   * null when the campaign is resting (five new deals in a row without a move). Levels 11+ shuffle a
   * fresh deal once the server can check it (`campaignRandomDeals`); lessons keep their one opening.
   * Resuming a saved match never comes here: it is the same deal, not a new one.
   */
  function campaignDealFor(level: CampaignLevel): number | null {
    if (!dealsRandomly(level)) return level.seed;
    const started = startDeal(readRest(store), Date.now());
    writeRest(store, started.state);
    if (!started.allowed) {
      showCampaignRest();
      return null;
    }
    return dealFor(level, app.campaignRandomDeals, randomSeed).seed;
  }

  /** The quiet rest notice: how long until the campaign deals again. */
  function showCampaignRest() {
    const minutes = Math.max(1, Math.ceil(restLeftMs(readRest(store), Date.now()) / 60_000));
    $('rest-title').textContent = CAMPAIGN.restTitle;
    $('rest-body').textContent = CAMPAIGN.restBody(minutes);
    $('rest-ok').textContent = CAMPAIGN.restOk;
    sheet('sheet-rest');
  }
  return {
    runStarterRitual, startGame, startCampaignLevel, startBlitzMatch, blitzTimeoutTurn, campaignDealFor,
  };
}
