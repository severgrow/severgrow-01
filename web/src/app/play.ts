// The coach and playing moves: `currentAdvice`, remembering what a move removed, the campaign deal's
// proof, `afterPlay` (everything that follows a move), the install invite, the undo nudge,
// `humanPlay` and `humanPlayOnline`, the online HUD paint, the bot (`askFor`, `planBotTurn`,
// `scheduleBot`), watching a bot game, and `currentMatchLabel`. Moved out of main.ts unchanged and
// mounted where it used to run. `app` carries main.ts's functions and getters (setters where these
// write) for its live state; nothing here keeps a copy.
import { botSeed, ladderLevel } from '../../../src/bots/levels.js';
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import { CURRENT_BOT_VERSION } from '../../../src/bots/versions.js';
import { dealsRandomly } from '../../../src/campaign/index.js';
import type { CampaignLevel, CampaignProgress } from '../../../src/campaign/index.js';
import { apply, legalActions, viewFor } from '../../../src/engine/index.js';
import type { Action, Card, Player, RulesConfig, State, Tile } from '../../../src/engine/index.js';
import { coachActive, coachAdvice } from '../../../src/playtest/coach.js';
import type { Advice, CoachInput } from '../../../src/playtest/coach.js';
import { ONLINE } from '../../../src/strings.js';
import type { BlitzPractice } from '../blitz/practice.js';
import { FEATURES, IS_FUTA04, IS_TEST } from '../channel.js';
import { FINAL_LESSON } from '../lessons/final.js';
import type { Lesson } from '../lessons/lessons.js';
import { actionKindOf, recordAction } from '../lessons/mastery.js';
import type { ActionKind, LessonTier, Mastery, PowerKind } from '../lessons/mastery.js';
import { lessonOpponentAction } from '../lessons/opponent.js';
import { adviceMemo } from '../logic/advice-memo.js';
import type { ActivityName } from '../logic/activity-queue.js';
import type { AnimQueue, Step } from '../logic/anim.js';
import { finishDeal, markMoved, readRest, writeRest } from '../logic/campaign-deals.js';
import { progressAfterMatch } from '../logic/campaign.js';
import type { CampaignMatchKind } from '../logic/campaign.js';
import { matchLabel, stepAfterGame } from '../logic/difficulty.js';
import type { DifficultyId } from '../logic/difficulty.js';
import { opponentBeats } from '../logic/emptyturn.js';
import type { Beats } from '../logic/emptyturn.js';
import type { InstallPromptHandle } from '../logic/install.js';
import { describe, resultReason, resultTitle } from '../logic/log.js';
import { mistakeNudge } from '../logic/mistakes.js';
import type { UndoNudge } from '../logic/mistakes.js';
import { REPLAY_SPEED } from '../logic/opponent.js';
import { parsePlay, PLAY_KEY, recordPlay } from '../logic/play-record.js';
import { forecastSeeds } from '../logic/seed-forecast.js';
import type { Played, Session } from '../logic/session.js';
import type { Settings } from '../logic/settings.js';
import { countsTowardRecord, recordResult, STATS_KEY } from '../logic/stats.js';
import type { Stats } from '../logic/stats.js';
import { mark as markTiming } from '../logic/timing.js';
import { tutorialAccepts, tutorialFeedback, tutorialLesson, tutorialOpponentAction } from '../logic/tutorial-script.js';
import { forgetAccountClears } from '../menu/account-clears.js';
import { onlineBuildEnabled } from '../online/config.js';
import { getOnlineSession, isOnlineDuel } from '../online/duel-runtime.js';
import { practiceStreaks, syncPracticeStreaks } from '../online/practice-streak-sync.js';
import { queueSeedProof, seedProofKey } from '../online/seed-rewards.js';
import { WARM_SEED_SERVER_AT_DECK, warmSeedServer } from '../online/seed-settle.js';
import { displayEventForPlay } from '../player/display-readout.js';
import type { DisplayEvent } from '../player/display-readout.js';
import type { GlassSurface } from '../player/glass-surface.js';
import type { KeepProgressController } from '../player/keep-progress.js';
import { unlockForLevel } from '../player/opponent-skin.js';
import { outcomeCue } from '../player/outcome-light.js';
import type { SkinUnlockController } from '../player/skin-unlock.js';
import { isStarterRitualPlaying } from '../player/starter-ritual.js';
import type { BoardView } from '../ui/board.js';
import { askAdvice, askBot } from '../ui/botClient.js';
import { anim } from '../ui/effects.js';
import type { ScreenName } from '../ui/screen-motion.js';
import { skinsAllOwned } from '../ui/skinChoice.js';
import { vibrate } from '../ui/sound.js';
import type { Sound } from '../ui/sound.js';
import type { TurnPill } from '../ui/turnpill.js';
import { firstStepRedraws } from '../logic/redraw-follows.js';
import { clearWorthKeeping } from '../player/keep-progress.js';
import { askOpen } from '../ui/one-ask.js';
import { $, BOT, HUMAN, store } from './shared.js';
import type { BotPlan, CoachProgress, DrawUi } from './shared.js';
import type { PactMode } from '../pact-mode/index.js';

export type PlayHooks = {
  /** PACT (/test only, web/src/pact-mode/): null off the /test route. */
  readonly pact: PactMode | null;
  readonly armRevealWatchdog: (steps?: readonly Step[]) => void;
  readonly blitz: BlitzPractice | null;
  readonly blitzMatch: boolean;
  bloomPick: number[];
  readonly board: BoardView;
  botBusy: boolean;
  botPlan: BotPlan | null;
  readonly campaignLevel: CampaignLevel | null;
  campaignProgress: CampaignProgress;
  readonly campaignReplay: boolean;
  readonly caption: (text: string, key: string | null, tone: string) => void;
  readonly coach: CoachProgress;
  readonly displaySteps: WeakMap<Step, DisplayEvent>;
  dragThrowFrom: DOMRect | null;
  draw: DrawUi;
  readonly epoch: number;
  readonly fastForward: () => void;
  /** The animation run is paused / is playing (app/anim-player.ts). */
  readonly paused: boolean;
  readonly pumping: boolean;
  readonly gameDifficulty: DifficultyId | null;
  readonly gameLevel: BotLevel;
  gameOverDismissed: boolean;
  readonly glassSurface: GlassSurface | null;
  guideGoal: Action | null;
  readonly hiddenCards: Set<number>;
  readonly holdThrowSwell: () => void;
  readonly idle: () => Promise<void>;
  inspectKey: string | null;
  readonly installPrompt: InstallPromptHandle;
  readonly keepProgress: KeepProgressController | null;
  readonly lab: {
  camera: ReturnType<typeof import('../player/camera.js').installCamera>;
  overrides: () => Partial<RulesConfig>;
  thinking: (on: boolean) => void;
  watchingChanged: (w: { level: number; pause: number } | null) => void;
} | null;
  readonly lessonActive: () => Lesson | null;
  lessonEscalated: boolean;
  lessonHelloNow: PowerKind | null;
  lessonHelloTimer: number;
  lessonMastery: Mastery;
  readonly lessonNow: Lesson | null;
  readonly lessonOpponentCueOwnsDisplay: () => boolean;
  readonly lessonTierKind: ActionKind | null;
  readonly lessonTierShown: LessonTier;
  lessonWrongInStep: number;
  log: string[];
  readonly markMoment: (steps: readonly Step[], before: State) => void;
  readonly noteActivity: (name: ActivityName) => void;
  readonly noteInstallFinished: (outcome: "won" | "lost" | "draw") => void;
  nudgesThisMatch: number;
  readonly openSheet: HTMLElement | null;
  readonly outcomeSteps: WeakMap<Step, { tone: "good" | "bad"; strength: number; }>;
  readonly paintDraw: () => void;
  readonly pendingLessonInstallOutcomes: ('won' | 'lost' | 'draw')[];
  readonly pill: TurnPill;
  readonly playThrough: () => boolean;
  readonly prefetchFinishBalance: () => void;
  readonly pregameHold: boolean;
  readonly pump: () => Promise<void>;
  readonly queue: AnimQueue;
  quickShow: Beats | null;
  readonly refillTicketShelf: () => void;
  readonly rememberCardRects: () => void;
  readonly removedTiles: WeakMap<Step, Map<string, Tile>>;
  readonly render: () => void;
  readonly renderHud: () => void;
  replaying: boolean;
  replaySpeed: number;
  readonly revealWaitNotice: () => void;
  readonly route: ScreenName | null;
  readonly save: () => boolean | undefined;
  readonly saveCampaignProgress: () => boolean;
  readonly saveLessonMastery: () => void;
  seedRewardMessage: string;
  seedServerWarmed: boolean;
  readonly session: Session | null;
  readonly settings: Settings;
  readonly settleSeedsForCard: (key: string, forecast?: number) => void;
  readonly skinUnlock: SkinUnlockController | null;
  readonly smartCockpit: ReturnType<typeof import('../player/smart-cockpit.js').mountSmartCockpit> | null;
  readonly sound: Sound;
  stats: Stats;
  readonly syncAccountLevel: (opts?: { fresh?: boolean; }) => Promise<void>;
  readonly syncSessionFromOnline: (resetSelection?: boolean) => void;
  readonly syncTurnRim: () => void;
  thinking: boolean;
  throwHeld: Card | null;
  readonly timeScale: () => number;
  readonly trainingRewardDeal: { seed: number; botLevel: number } | null;
  readonly trainingRewardTicketId: string | null;
  readonly tutorialAfterPlay: (p: Played, by: Player) => void;
  tutorialDisplayKey: string;
  readonly tutorialReplay: boolean;
  tutorialStatus: string | null;
  readonly tutorialTransitionPending: boolean;
  undoNudgeShown: (UndoNudge & { state: State }) | null;
  readonly wait: (ms: number, my?: number) => Promise<void>;
  readonly watching: { level: Level; pause: number } | null;
  readonly writeDifficultyStep: (id: DifficultyId, level: Level | null) => void;
};

export function mountPlay(app: PlayHooks) {
  const {
    armRevealWatchdog, board, caption, displaySteps, fastForward, hiddenCards,
    holdThrowSwell, idle, lessonActive, lessonOpponentCueOwnsDisplay, markMoment, noteActivity,
    noteInstallFinished, outcomeSteps, paintDraw, pill, playThrough, prefetchFinishBalance, pump,
    refillTicketShelf, rememberCardRects, removedTiles, render, renderHud, revealWaitNotice, save,
    saveCampaignProgress, saveLessonMastery, settleSeedsForCard, sound, syncAccountLevel,
    syncSessionFromOnline, syncTurnRim, timeScale, tutorialAfterPlay, wait, writeDifficultyStep,
  } = app;
  // State that only this module uses (it was main.ts's; nothing else read or wrote it).
  let lessonInstallTimer = 0;

  // ---------- the coach ----------

  // Worked out once per position; asked of the bot's worker while the move before it animates.
  const advices = adviceMemo(coachAdvice, askAdvice);
  /** Whether the coach has advice to give for the position on the table (and its input). */
  function adviceInput(): CoachInput | null {
    if (isOnlineDuel()) return null; // tutorial coach / hidden-deck hints off online
    if (!app.session || app.coach.tutorial || app.session.state.actor !== HUMAN || app.session.state.phase === 'GAME_OVER') return null;
    // The coach is part of the teaching, not a preference (owner, 2026-10-17: "keep the advice
    // always on in Match Intel"). Its switch is gone from Settings, so nothing can turn it off.
    return { view: app.session.view, step: app.coach.step, enabled: true, taught: app.coach.taught, known: app.coach.known };
  }
  function currentAdvice(): Advice | null {
    const input = adviceInput();
    return input && app.session ? advices.get(app.session.state, input, app.coach.choice) : null;
  }
  /**
   * The coming turn's advice, asked early: called by the redraw that runs while a move animates
   * (app/render.ts), when the next state is already the one the player will act in. Past the
   * coach's first moves there is none to ask for.
   */
  function prefetchAdvice(): void {
    if (!coachActive(app.coach.step, true)) return;
    const input = adviceInput();
    if (input && app.session) advices.prefetch(app.session.state, input, app.coach.choice);
  }

  // ---------- playing moves ----------

  function rememberRemoved(steps: readonly Step[], before: State) {
    for (const s of steps) if (s.k === 'sever' || s.k === 'remove' || s.k === 'megaBomb') {
      const keys = s.k === 'megaBomb' ? s.destroyed : s.keys;
      const former = new Map<string, Tile>();
      for (const key of keys) {
        const tile = before.board[key];
        if (tile) former.set(key, { ...tile });
      }
      removedTiles.set(s, former);
    }
  }

  /**
   * The restart rest (owner, 2026-11-01) only counts deals the player LEFT without a move of their
   * own: their first move makes it a real game, and a finished match clears the count. Only a
   * random-deal campaign level (11+) is counted; the stored record is written only when it changes.
   */
  function noteCampaignDealPlay(by: Player, after: State) {
    if (!app.campaignLevel || app.tutorialReplay || !dealsRandomly(app.campaignLevel)) return;
    const finished = after.phase === 'GAME_OVER';
    if (by !== HUMAN && !finished) return;
    const before = readRest(store);
    const next = finished ? finishDeal(before) : markMoved(before);
    if (next.abandons !== before.abandons || next.open !== before.open) writeRest(store, next);
  }

  /** The deal a campaign win was played on, for its proof: only a random deal names its seed. */
  function campaignDealProof(level: CampaignLevel, state: State): { dealSeed?: number } {
    return dealsRandomly(level) && state.seed !== level.seed ? { dealSeed: state.seed } : {};
  }

  function afterPlay(p: Played, by: Player, advice: Advice | null) {
    syncTurnRim();
    const taught = by === HUMAN ? lessonActive() : null;
    if (taught) {
      // Level 6 teaches Surround with ordinary Grow placements until the final one; count those as
      // the Surround action, or its light could never fade within the lesson.
      const rawKind = actionKindOf(p.before, p.action, p.after);
      const kind = rawKind === 'grow' && taught.goals.some((g) => g.t === 'strangle') && app.lessonTierKind === 'surround'
        ? 'surround' : rawKind;
      if (kind) {
        app.lessonMastery = recordAction(app.lessonMastery, kind, {
          level: taught.level,
          ...(kind === app.lessonTierKind ? { tier: app.lessonTierShown } : {}),
          newActions: taught.newActions,
        });
        saveLessonMastery();
      }
      // A correct action ends the moment: the next step starts from zero wrong taps, and a hello
      // that was on screen has done its job.
      app.lessonWrongInStep = 0;
      app.lessonEscalated = false;
      app.lessonHelloNow = null;
      clearTimeout(app.lessonHelloTimer);
      app.lessonHelloTimer = 0;
    }
    // The sign is the OPPONENT in offline free play (owner, 2026-11-11); online and the teaching levels stay neutral.
    const voice = !isOnlineDuel() && !app.coach.tutorial && !lessonActive() && !app.watching ? 'rival' : 'neutral';
    // Pictures (explosion, snake, 点) are for real games: never in the teaching levels or a replay.
    const signArt = !app.coach.tutorial && !lessonActive() && !app.watching;
    let displayEvent = IS_FUTA04 ? displayEventForPlay(p.before,p.after,p.steps,HUMAN,voice,signArt) : null;
    if (displayEvent?.flavour && app.coach.tutorial && app.coach.tutorial.chapter<5) {
      const {flavour: _flavour,...quiet}=displayEvent;
      displayEvent=quiet;
    }
    // PACT (/test only): the board's result is not the match's result until the pacts are counted, so
    // the display waits for the reveal, which says the real one (web/src/pact-mode/mode.ts).
    if (p.after.phase === 'GAME_OVER' && app.pact?.active()) displayEvent = null;
    app.log.unshift(describe(p.before, p.action, p.after, HUMAN));
    noteCampaignDealPlay(by, p.after);
    // The last turns of a game that can pay Seeds: wake the server now, so the finish card's Seeds land
    // at once instead of after a cold start (online/seed-settle.ts warmSeedServer). Once per game.
    if (!app.seedServerWarmed && onlineBuildEnabled() && p.after.phase !== 'GAME_OVER' && p.after.deck.length <= WARM_SEED_SERVER_AT_DECK
      && ((app.campaignLevel && app.campaignLevel.number >= 11 && !app.tutorialReplay) || (app.gameDifficulty && (app.trainingRewardTicketId || app.trainingRewardDeal)) || lessonActive()?.level === FINAL_LESSON.level)) {
      app.seedServerWarmed = true;
      void warmSeedServer();
      // ...and read the wallet now, so the finish window's balance is fresh before the payout lands.
      prefetchFinishBalance();
    }
    if (p.after.phase === 'GAME_OVER' && p.after.result) {
      app.log.unshift(`${resultTitle(p.after.result, HUMAN)}. ${resultReason(p.after.result, HUMAN)}`);
      // A PACT match (/test only) is its own mode: it never moves the record, streaks or the tier.
      const counts = !app.pact?.active() && countsTowardRecord({
        watching: !!app.watching,
        tutorial: !!app.coach.tutorial,
        campaign: app.campaignLevel !== null,
        replay: app.tutorialReplay || app.campaignReplay,
      });
      if (p.before.phase !== 'GAME_OVER' && counts) {
        app.stats = recordResult(app.stats, p.after.result, HUMAN, ladderLevel(app.gameLevel));
        store.set(STATS_KEY, JSON.stringify(app.stats));
        // The offline record just changed. The account panel listens for this and tells the server, so
        // the same numbers show on the player's other devices (web/src/accounts/mount.ts); signed out,
        // there is no listener doing anything and this costs one dispatched event.
        window.dispatchEvent(new Event('futasaku:offline-game'));
        // The install invitation counts EVERY finished game — offline here, online at the finish
        // screen — and never a tutorial step (the guard above already excludes the tutorial).
        noteFinishedForInstall(p.after.result.winner === HUMAN ? 'won' : p.after.result.winner === null ? 'draw' : 'lost');
        // Player stats in the profile: this game's moves join the record (logic/play-record.ts).
        store.set(PLAY_KEY, JSON.stringify(recordPlay(parsePlay(store.get(PLAY_KEY)), p.after.history ?? [], HUMAN)));
        // PRACTICE STREAKS: the key's numbers move the moment the game ends, then go to the account.
        const streakTier = !FEATURES.practiceStreaks ? null : app.blitzMatch ? 'blitz' : app.gameDifficulty;
        if (streakTier) {
          const w = p.after.result.winner;
          practiceStreaks().finished(streakTier, w === HUMAN ? 'win' : w === null ? 'draw' : 'loss');
          void syncPracticeStreaks();
        }
        // The one-game carry-over, earned by this finished game: a win steps the training tier's next
        // game one bot level UP, a loss one DOWN (and never outside the tier). Anything else clears
        // that tier's pending step. Online duels and campaigns carry a null tier, so they never write.
        if (app.gameDifficulty) {
          const winner = p.after.result.winner;
          const outcome = winner === HUMAN ? 'win' : winner === null ? 'draw' : 'loss';
          writeDifficultyStep(app.gameDifficulty, stepAfterGame(app.gameDifficulty, ladderLevel(app.gameLevel), outcome));
          // The next Practice game's ticket, ready before "Play again" or the menu.
          refillTicketShelf();
        }
        // EXPERIMENTAL Blitz has its OWN ladder (two losses in a row -> bot 8 until a win), so it is
        // recorded separately and never through the tier carry-over above (`gameDifficulty` is null).
        // A normal tier never reaches this line: `blitzMatch` is false, so the key is never touched.
        if (app.blitzMatch) {
          const winner = p.after.result.winner;
          app.blitz?.record(winner === HUMAN ? 'win' : winner === null ? 'draw' : 'loss');
        }
        // Campaign progress: a win unlocks the next level and marks this one completed; a loss
        // removes nothing. Its own record — the classic stats above are never reshaped by it.
        // A TUTORIAL replay returns the SAME record (progressAfterMatch), so a replay can never
        // mark a level, unlock anything, or rewrite the record on its way through.
        // First-session milestones (online/activity-sync.ts): lessons 1, 3 and 10 won, a Practice game.
        if (app.campaignLevel && !app.tutorialReplay && p.after.result.winner === HUMAN) {
          if (app.campaignLevel.number === 1) noteActivity('lesson1_done');
          else if (app.campaignLevel.number === 3) noteActivity('lesson3_done');
          else if (app.campaignLevel.number === 10) noteActivity('lesson10_done');
        }
        if (app.gameDifficulty) noteActivity('practice_done');
        /** This game cleared its campaign level for the first time on this device (the Seeds forecast). */
        let firstClear = false;
        if (app.campaignLevel) {
          const kind: CampaignMatchKind = app.tutorialReplay ? 'tutorial' : 'campaign';
          const after = progressAfterMatch(app.campaignProgress, kind, app.campaignLevel, {
            won: p.after.result.winner === HUMAN,
            score: p.after.result.scores[HUMAN],
            turns: p.after.turnNumber,
          });
          if (after !== app.campaignProgress) {
            // A NEW clear changes the account too. Forget the remembered account answer so the NEXT
            // open asks once more; this session keeps the device half, which already contains this win,
            // so the suggestion stays correct without a second request.
            const advanced = after.completed.length > app.campaignProgress.completed.length;
            firstClear = advanced;
            app.campaignProgress = after;
            saveCampaignProgress();
            if (advanced) {
              // A CHAPTER'S LAST LEVEL, FIRST WIN: the set beaten is yours (player/opponent-skin.ts).
              // The picture rises once the victory card leaves (player/skin-unlock.ts).
              const won = unlockForLevel(app.campaignLevel.id);
              // Quiet while every set is already yours (ui/skinChoice.ts skinsAllOwned, owner 2026-12-03).
              if (won && !skinsAllOwned()) app.skinUnlock?.offer(won);
              forgetAccountClears(store);
              if (clearWorthKeeping(app.campaignLevel.number)) app.keepProgress?.note('level-clear');
              // Signed-in: push the further-ahead snapshot when the network is up (silent if not).
              void syncAccountLevel();
            }
          }
        }
        if (onlineBuildEnabled() && app.session) {
          // Levels 1-9 (lessons) pay no Seeds. Level 10, the final lesson, pays 100 once (owner,
          // 2026-10-24): it is a real game from one authored opening (lessons/final.ts), which the
          // server replays like a Campaign level, so its win sends a proof under the id `lesson-10`.
          const finalLessonWon = app.lessonNow?.level === FINAL_LESSON.level && p.after.result.winner === HUMAN;
          const proof = finalLessonWon
            ? { kind: 'campaign' as const, levelId: FINAL_LESSON.id, actions: [...app.session.log], botVersion: CURRENT_BOT_VERSION }
            : app.campaignLevel && !app.lessonNow && !app.tutorialReplay && p.after.result.winner === HUMAN
            ? { kind: 'campaign' as const, levelId: app.campaignLevel.id, ...campaignDealProof(app.campaignLevel, app.session.state), actions: [...app.session.log], botVersion: CURRENT_BOT_VERSION }
            : app.gameDifficulty && app.trainingRewardTicketId
              ? { kind: 'training' as const, ticketId: app.trainingRewardTicketId, actions: [...app.session.log], botVersion: CURRENT_BOT_VERSION }
              : app.gameDifficulty && app.trainingRewardDeal
                ? { kind: 'training' as const, deal: app.trainingRewardDeal, actions: [...app.session.log], botVersion: CURRENT_BOT_VERSION }
                : null;
          if (proof) {
            queueSeedProof(store, proof);
            // THE AWARD AT ONCE (owner, 2026-11-17; logic/seed-forecast.ts): the server's own rule and
            // today's tally say what this game pays, so the card shows it the moment the game ends and
            // the receipt confirms or corrects it. The level-10 lesson keeps waiting for its receipt.
            // Never a "pending" line (owner report, 2026-10-25): a forecast is a number, and the
            // receipt replaces it.
            const winner = p.after.result.winner;
            const forecast = proof.kind === 'training'
              ? forecastSeeds(store, { kind: 'training', outcome: winner === HUMAN ? 'win' : winner === null ? 'draw' : 'loss' })
              : app.campaignLevel && proof.levelId === app.campaignLevel.id && firstClear
                ? forecastSeeds(store, { kind: 'campaign', level: app.campaignLevel.number })
                : 0;
            app.seedRewardMessage = forecast > 0 ? `+${forecast} Seeds` : '';
            const key = seedProofKey(proof);
            settleSeedsForCard(key, forecast);
          }
        }
      }
    }
    app.log = app.log.slice(0, 300);
    if (by === HUMAN && !app.coach.tutorial) {
      app.coach.step++;
      if (advice?.tip && !app.coach.taught.includes(advice.tip.id)) app.coach.taught.push(advice.tip.id);
      if (advice) app.coach.known = advice.known;
      app.coach.choice = 0;
    }
    for (const s of p.steps) if (s.k === 'draw' && s.player === HUMAN && s.card) hiddenCards.add(s.card.id);
    rememberRemoved(p.steps, p.before);
    const cue = IS_FUTA04 ? outcomeCue(p.steps, HUMAN) : null;
    if (cue) outcomeSteps.set(cue.step, cue);
    if (displayEvent) {
      const anchor = cue?.step ?? p.steps.find(step=>step.k==='sync');
      if (anchor) displaySteps.set(anchor,displayEvent);
    }
    markMoment(p.steps, p.before);
    app.queue.push(p.steps);
    tutorialAfterPlay(p,by);
    // the opponent's turn starts: work it out now, so its pace is known when its turn is shown
    if (p.after.phase === 'DRAW' && p.after.turnPlayer === BOT && (app.pact?.plansAhead() ?? true)) void planBotTurn(p.after).then((plan) => (app.botPlan = plan));
    save();
    // Same rule: the last-turn notices are facts, but a lesson's WAIT line stays the one cue while
    // the opponent is playing (it comes back as the player's own LAST TURN beat on their turn).
    const opponentCue = lessonOpponentCueOwnsDisplay();
    if (!opponentCue && !p.before.deckFinal && p.after.deckFinal) app.smartCockpit?.event({message:p.after.deckFinal.remaining === 2 ? 'FINAL TURNS' : 'FINAL TURN',priority:75,duration:1500,mode:'amber'});
    else if (!opponentCue && p.before.deckFinal?.remaining === 2 && p.after.deckFinal?.remaining === 1) app.smartCockpit?.event({message:'LAST TURN',priority:75,duration:1500,mode:'amber'});
    // One redraw, not two: my own draw's first step shows the new pile at once, before anything can
    // reach the screen, so the page is left to it (logic/redraw-follows.ts). If the step has not
    // played by the end of this task after all (something held the run), the page is drawn then.
    const first = p.steps[0] ?? null;
    const leaveToRun = firstStepRedraws({
      first: first && { k: first.k, mine: by === HUMAN && first.k === 'draw' && first.player === HUMAN },
      runBusy: app.pumping || app.queue.pending !== p.steps.length,
      paused: app.paused,
      instant: timeScale() === 0,
    });
    if (!leaveToRun) render();
    void pump();
    if (leaveToRun) {
      const my = app.epoch;
      setTimeout(() => {
        if (my === app.epoch && app.queue.peek() === first) render();
      }, 0);
    }
    scheduleBot();
  }

  /** The first menu after the last lesson belongs to the Planet's invitation; the help waits a turn. */
  let planetComesFirst = false;

  /** Defer eligible teaching finishes until the main menu. Ordinary matches keep their result invite. */
  function noteFinishedForInstall(outcome: 'won' | 'lost' | 'draw') {
    const taughtLevel = lessonActive()?.level;
    if (taughtLevel !== undefined) {
      if (taughtLevel > 3) app.pendingLessonInstallOutcomes.push(outcome);
      if (taughtLevel === FINAL_LESSON.level) planetComesFirst = true;
      return;
    }
    noteInstallFinished(outcome);
  }

  function drainInstallInvite() {
    if (!app.pendingLessonInstallOutcomes.length || lessonInstallTimer) return;
    if (planetComesFirst) { planetComesFirst = false; return; }
    lessonInstallTimer = window.setTimeout(() => {
      lessonInstallTimer = 0;
      // Moving straight into another screen leaves the invitation for the next return.
      if (app.route !== 'menu' || app.openSheet || !$('game').hidden || !$('gameover').hidden || askOpen()) return;
      for (const outcome of app.pendingLessonInstallOutcomes.splice(0)) app.installPrompt.noteFinished(outcome);
    }, 900);
  }

  // ---------- the undo nudge ----------

  /**
   * A lesson, the tutorial, the coach's opening hints, a watched replay or an online duel already
   * owns guidance here; a second voice would be noise. It is also the rule that keeps the coach and
   * this detector from ever contradicting each other: on a position the coach is advising, the nudge
   * is silent.
   */
  function guidanceOwnsThisPosition(): boolean {
    if (isOnlineDuel() || app.watching) return true;
    if (app.coach.tutorial || lessonActive()) return true;
    return coachActive(app.coach.step, true);
  }

  /**
   * Reads the Grow step the player just ended (`web/src/logic/mistakes.ts`). Only a deliberate
   * EndAct — never the app's own auto-skip — and only while Undo can still take it back: the throw
   * is the deadline, and after it this says nothing at all.
   */
  function noteUndoNudge(p: Played, action: Action, auto: boolean) {
    if (auto || action.t !== 'EndAct' || !app.session) return;
    const nudge = mistakeNudge({
      before: viewFor(p.before, HUMAN),
      after: viewFor(p.after, HUMAN),
      action,
      canUndo: app.session.canUndo,
      lesson: guidanceOwnsThisPosition(),
      shownThisMatch: app.nudgesThisMatch,
    });
    if (!nudge) return;
    app.nudgesThisMatch += 1;
    app.undoNudgeShown = { ...nudge, state: app.session.state };
  }

  /**
   * Play the human's move. True when the move played here and redrew the page itself (offline):
   * a caller that was about to redraw for the tap need not (input.ts `renderThenAutoPlay`).
   */
  function humanPlay(a: Action, opts: { auto?: boolean; flightFrom?: DOMRect } = {}): boolean {
    app.bloomPick = [];

    // Was this throw made from the picked card? Then the Throw pile is swollen right now, and the
    // swell belongs to the flight, not only to the selection.
    const fromPickedPile = a.t === 'Discard' && !!app.session && app.session.pending?.t === 'Discard' && app.session.pending.card === a.card;
    // The » step, taken once in a lesson, is taught: from then on the game moves on by itself.
    if (isOnlineDuel()) {
      void humanPlayOnline(a, opts.flightFrom);
      return false;
    }
    if (!app.session || (app.coach.tutorial && app.tutorialTransitionPending)) return false;
    const lesson=app.coach.tutorial && tutorialLesson(app.coach.tutorial.chapter,app.coach.tutorial.step);
    if (lesson && lesson.action !== 'Next' && !tutorialAccepts(lesson,a,app.session.state)) {
      if (!app.settings.reduceMotion) app.glassSurface?.nudge();
      app.tutorialStatus = tutorialFeedback('wrong', lesson);
      app.tutorialDisplayKey = '';
      render();
      return true;
    }
    // My own move still showing: the new one queues behind it and the animation keeps playing.
    if (playThrough()) {
      if (a.t === 'Discard') app.throwHeld = app.session.view.hand.find((c) => c.id === a.card) ?? null;
    } else fastForward();
    const advice = currentAdvice();
    rememberCardRects();
    let p: Played | null;
    try {
      p = app.session.play(a, HUMAN, opts.auto === undefined ? {} : { auto: opts.auto });
    } catch (error) {
      // A five/six-card Bloom's exact tile assignment is validated on demand by `apply`, and a
      // half-chosen shape can reach here through a preview/commit. Painting must NEVER take the
      // page down: refuse calmly, keep the painted shape on screen, and say why (same refusal
      // language a rejected tap uses).
      console.error('move refused', error);
      board.shake(app.settings.reduceMotion);
      if (app.settings.sound) sound.illegal();
      vibrate(app.settings.vibration, 12);
      if (a.t === 'Bloom') {
        app.draw = { ...app.draw, msg: "That shape can't be placed" };
        paintDraw();
      } else {
        caption("That move can't be placed", null, 'info');
      }
      return false;
    }
    if (!p) return false;
    // The throw is already in the engine and the log; only now does the discard step learn which
    // flight it gets, and that it may continue from where the released ghost was.
    if (a.t === 'Discard' && p.steps.some((step) => step.k === 'discard' && step.player === HUMAN)) {
      if (opts.flightFrom) app.dragThrowFrom = opts.flightFrom;
      if (fromPickedPile) holdThrowSwell();
    }
    // Ending the Grow step is the last instant Undo can still fix a blunder: read it now.
    noteUndoNudge(p, a, !!opts.auto);
    app.inspectKey = null;
    app.guideGoal = null;
    afterPlay(p, HUMAN, advice);
    // v0.6: after a Fruit card, another one in hand stays picked, its targets lit (until the throw)
    if (a.t === 'PlayFruit' && app.session.state.phase === 'ACT') {
      const next = app.session.legal.find((x) => x.t === 'PlayFruit');
      if (next) {
        app.session.tapCard(next.card);
        render();
      }
    }
    return true;
  }

  /**
   * Online Draw: the card is decided by the server, so the tap would otherwise wait with no feedback.
   * A card-back flip started on the tap itself makes that wait read as intentional; the real card
   * still arrives with the normal draw animation when the response lands. Skipped for Reduce motion
   * and the Skip speed, like every other movement.
   */
  function drawFlipCue(): void {
    if (app.settings.reduceMotion || app.settings.speed === 'skip') return;
    const back = $('deck').querySelector<HTMLElement>('.pile-card');
    if (!back) return;
    anim(back, [
      { transform: 'rotateY(0deg)' },
      { transform: 'rotateY(-180deg)' },
      { transform: 'rotateY(-360deg)' },
    ], { duration: 560, easing: 'cubic-bezier(.3,.7,.3,1)', transformOrigin: 'center' } as KeyframeAnimationOptions);
  }

  /** Online: Draw commits, Grow drafts locally, Throw sends the batch. */
  async function humanPlayOnline(a: Action, flightFrom?: DOMRect) {
    const os = getOnlineSession();
    // Same affordance as offline: a throw from the picked card keeps the swollen pile it aimed at.
    const fromPickedPile = a.t === 'Discard' && !!app.session && app.session.pending?.t === 'Discard' && app.session.pending.card === a.card;
    if (!os || !app.session || os.finished) return;
    // THE GATE. The enemy's finished turn is still being shown: nothing may be played, and — just
    // as important — nothing may fast-forward it away. Skipping is the Skip control's job alone.
    if (os.isRevealing) return revealWaitNotice();
    markTiming(
      a.t === 'Draw' ? 'draw:tap' : a.t === 'EndAct' || a.t === 'Discard' ? 'throw:tap' : 'move:tap',
      { action: a.t },
    );
    if (a.t === 'Draw') drawFlipCue();
    fastForward();
    rememberCardRects();
    app.inspectKey = null;
    app.guideGoal = null;
    const result = await os.play(a);
    if (!result.ok) {
      // A refused move must never be silent: the two-phone playtest read an unexplained refusal as
      // "painting is broken". Keep the painted shape on screen and say why it could not be placed
      // (the shared info line above the board), with the same shake a refused tap gets. Committing
      // gestures (Throw / Draw) still resync the board, because their failure means the board moved.
      caption(result.message, null, 'info');
      if (a.t === 'Bloom' || a.t === 'MegaBomb' || a.t === 'Sprout') {
        app.draw = { ...app.draw, msg: result.message };
        board.shake(app.settings.reduceMotion);
        if (app.settings.sound) sound.illegal();
        vibrate(app.settings.vibration, 12);
        paintDraw();
        render();
        return;
      }
      os.refresh();
      // The move did not land: drop the stale taps so the board and the picks agree again.
      syncSessionFromOnline(true);
      paintOnlineHudFromSession();
      render();
      return;
    }
    // A move landed: clear the selection, exactly as the offline Session.play() does.
    syncSessionFromOnline(true);
    if (result.played) {
      // Mid-turn / Draw: animate locally; do not run the bot scheduler.
      let displayEvent = IS_FUTA04 ? displayEventForPlay(result.played.before, result.played.after, result.played.steps, HUMAN, 'neutral', true) : null;
      app.log.unshift(describe(result.played.before, result.played.action, result.played.after, HUMAN));
      markMoment(result.played.steps, result.played.before);
      if (a.t === 'Discard' && result.played.steps.some((step) => step.k === 'discard' && step.player === HUMAN)) {
        if (flightFrom) app.dragThrowFrom = flightFrom;
        if (fromPickedPile) holdThrowSwell();
      }
      app.queue.push(result.played.steps);
      if (displayEvent) app.smartCockpit?.event(displayEvent);
    }
    if (result.catchUp.length) {
      // A confirmed local throw and its aftermath use our normal cadence, like offline.
      // Only an actual catch-up without a local presentation gets the away replay's 2x speed.
      app.replaying = !result.played;
      app.replaySpeed = result.played ? REPLAY_SPEED : 2;
      app.queue.push(result.catchUp);
      armRevealWatchdog(result.catchUp);
    }
    if (result.finished) app.gameOverDismissed = false;
    paintOnlineHudFromSession();
    render();
    void pump().then(() => {
      if (app.replaying) {
        app.replaying = false;
        app.replaySpeed = REPLAY_SPEED;
      }
    });
    if (a.t === 'PlayFruit' && app.session.state.phase === 'ACT') {
      const next = app.session.legal.find((x) => x.t === 'PlayFruit');
      if (next) {
        app.session.tapCard(next.card);
        render();
      }
    }
  }

  /**
   * The duel HUD painter, cached after its first (bundled) import. A reveal ends by calling
   * `paintOnlineHudFromSession()` from a synchronous path, and the turn word must be honest in that
   * very frame — an `import().then()` repaint left the word one sample stale at the boundary.
   */
  let duelHudPaint: ((os: NonNullable<ReturnType<typeof getOnlineSession>>) => void) | null = null;
  function paintOnlineHudFromSession() {
    const os = getOnlineSession();
    if (!os) return;
    // Waiting on the opponent? Poll faster so their finished turn replays almost at once.
    os.driver.sync().setWaiting(!os.myTurn);
    // The rim belongs to this same settled-state repaint: one publisher, one rule, every mode.
    syncTurnRim();
    if (duelHudPaint) {
      duelHudPaint(os);
      return;
    }
    void import('../online/index.js').then(({ duelUiFromSnapshot, renderDuelHud }) => {
      duelHudPaint = (s) => {
        if (getOnlineSession()?.driver !== s.driver) return;
        const hud = document.getElementById('duel-hud');
        const snap = s.driver.snapshot();
        const ui = duelUiFromSnapshot(snap, s.canUndo, s.isRevealing);
        renderDuelHud(hud, ui);
        // The same two words the offline bar reads (You : Opponent) — one source, src/strings.ts.
        const you = document.getElementById('score-you-label');
        const bot = document.getElementById('score-bot-label');
        if (you) you.textContent = ONLINE.scoreYou;
        if (bot) bot.textContent = ONLINE.scoreOpponent;
      };
      duelHudPaint(os);
    });
  }

  /** Where a game is: the same turn, phase and number of events means the same position. */
  const posKey = (s: State) => `${s.seed}|${s.turnNumber}|${s.phase}|${s.actor}|${s.history?.length ?? 0}`;
  const askFor = (st: State, planned: readonly Action[] = []) => {
    // PACT (/test only): the PACT bot, going for its own sealed pact (src/bots/pact)
    if (app.pact?.active()) return app.pact.botMove(st, planned, app.gameLevel, botSeed(st.seed, app.gameLevel, st.turnNumber, st.history?.length ?? 0));
    const taught = lessonActive();
    if (taught) {
      // A script: the lesson's own opponent, here and in the tests alike (lessonOpponentAction).
      // Levels 9 and 10 ask the real bot below, the one a level 10 Seeds proof is replayed against.
      if ('script' in taught.opponent) {
        return Promise.resolve(lessonOpponentAction(taught, st));
      } else {
        const lvl = taught.opponent.bot;
        return askBot(viewFor(st, BOT), lvl, botSeed(st.seed, lvl, st.turnNumber, st.history?.length ?? 0));
      }
    }
    const lesson=app.coach.tutorial && tutorialLesson(app.coach.tutorial.chapter,app.coach.tutorial.step);
    if (lesson?.action==='Opponent') {
      const action=tutorialOpponentAction(legalActions(viewFor(st,BOT)));
      if (action) return Promise.resolve(action);
    }
    return askBot(viewFor(st, BOT), app.gameLevel, botSeed(st.seed, app.gameLevel, st.turnNumber, st.history?.length ?? 0));
  };
  async function planBotTurn(from: State): Promise<BotPlan> {
    const keys: string[] = [];
    const actions: Action[] = [];
    let s = from;
    while (s.phase !== 'GAME_OVER' && s.actor === BOT && s.turnPlayer === BOT && actions.length < 40) {
      const a = await askFor(s, actions);
      keys.push(posKey(s));
      actions.push(a);
      s = apply(s, a);
    }
    return { keys, actions, beats: opponentBeats(actions, timeScale()) };
  }

  function scheduleBot() {
    if (isOnlineDuel()) return; // online: no computer opponent
    if (app.pregameHold || isStarterRitualPlaying()) return; // the ritual is still the only thing on screen
    if (!app.session || app.botBusy || app.tutorialTransitionPending) return;
    const st = app.session.state;
    if (st.phase === 'GAME_OVER') return;
    // the Lab's "Watch a game" (test copy only): a second opponent plays my seat
    if (st.actor !== BOT) return void (IS_TEST && app.watching && scheduleWatch());
    app.botBusy = true;
    const my = app.epoch;
    void (async () => {
      await idle();
      if (my !== app.epoch || !app.session) return;
      // PACT (/test only): the plates finish turning, and at its turn's start the bot picks, answers, calls or raises
      if (app.pact?.active()) {
        try { await app.pact.beforeBotStep(app.session.state); } catch { /* a word at the table never holds the match */ }
        if (my !== app.epoch || !app.session) return;
      }
      const started = performance.now();
      app.thinking = true;
      if (IS_TEST) app.lab?.thinking(true);
      renderHud();
      const st = app.session.state;
      if (st.phase === 'DRAW' && st.turnPlayer === BOT && app.botPlan?.keys[0] !== posKey(st)) app.botPlan = await planBotTurn(st);
      const i = app.botPlan ? app.botPlan.keys.indexOf(posKey(st)) : -1;
      const action = i >= 0 ? app.botPlan!.actions[i]! : await askFor(st);
      // A short think before the bot's turn and before each tile move; housekeeping is quick.
      const grows = action.t === 'Bloom' || action.t === 'Sprout';
      const beat = i >= 0 ? app.botPlan!.beats.think[i]! : (grows ? 300 : 90) * timeScale();
      app.quickShow = i >= 0 && app.botPlan!.beats.quick ? app.botPlan!.beats : null;
      const left = beat - (performance.now() - started);
      if (left > 0) await wait(left, my);
      app.thinking = false;
      if (IS_TEST) app.lab?.thinking(false);
      pill.botMoved();
      if (my !== app.epoch || !app.session) return;
      const p = app.session.play(action, BOT);
      app.botBusy = false;
      if (p) afterPlay(p, BOT, null);
      else render();
    })();
  }
  function scheduleWatch() {
    if (!app.session || app.botBusy || !app.watching) return;
    app.botBusy = true;
    const my = app.epoch;
    // something on my side (a skipped animation, a new deal) can restart the step: try again
    const retry = () => {
      app.botBusy = false;
      if (app.watching && app.session) setTimeout(scheduleBot, 60);
    };
    void (async () => {
      await idle();
      if (my !== app.epoch || !app.session || !app.watching) return retry();
      const st = app.session.state;
      const lvl = app.watching.level;
      const action = await askBot(viewFor(st, HUMAN), lvl, botSeed(st.seed ^ 0x9e3779b9, lvl, st.turnNumber, st.history?.length ?? 0));
      const grows = action.t === 'Bloom' || action.t === 'Sprout';
      await wait(((grows ? 300 : 90) + (app.watching?.pause ?? 0)) * timeScale(), my);
      if (my !== app.epoch || !app.session || !app.watching || app.session.state !== st) return retry();
      const p = app.session.play(action, HUMAN);
      app.botBusy = false;
      if (p) afterPlay(p, HUMAN, null);
      else render();
    })();
  }
  /** The match as the player knows it: its campaign level, or its difficulty (never the bot level). */
  function currentMatchLabel(): string {
    // EXPERIMENTAL Blitz is its own tier, outside DIFFICULTIES: it is named by the mounted feature.
    if (app.blitzMatch) return app.blitz?.label ?? 'Blitz';
    return matchLabel({ campaign: app.campaignLevel?.number ?? null, difficulty: app.gameDifficulty, botLevel: ladderLevel(app.gameLevel) });
  }
  return {
    currentAdvice, prefetchAdvice, rememberRemoved, afterPlay, drainInstallInvite, guidanceOwnsThisPosition, humanPlay,
    paintOnlineHudFromSession, posKey, scheduleBot, currentMatchLabel,
  };
}
