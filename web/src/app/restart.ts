// Restart (owner brief, 2026-10-22): whether a restart has real progress to lose, `requestRestart`
// (at once on a fresh turn, else the confirmation) and `restartCurrentMatch` (a lesson reopens, a
// campaign level deals again, a practice match restarts its tier). Moved out of main.ts unchanged and
// mounted where it used to run. `app` carries main.ts's functions and getters (setters where these
// write) for its live state; nothing here keeps a copy.
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import { isUnlocked } from '../../../src/campaign/index.js';
import type { CampaignLevel, CampaignProgress } from '../../../src/campaign/index.js';
import { PAUSE } from '../../../src/strings.js';
import type { BlitzPractice } from '../blitz/practice.js';
import type { DifficultyId } from '../logic/difficulty.js';
import type { Session } from '../logic/session.js';
import { isOnlineDuel } from '../online/duel-runtime.js';
import { $ } from './shared.js';
import type { FaceDown } from '../face-down/index.js';

export type RestartHooks = {
  /** Face Down (/test only, web/src/face-down/): null everywhere else. */
  readonly faceDown: FaceDown | null;
  readonly blitz: BlitzPractice | null;
  readonly blitzMatch: boolean;
  readonly campaignDealFor: (level: CampaignLevel) => number | null;
  readonly campaignLevel: CampaignLevel | null;
  readonly campaignProgress: CampaignProgress;
  readonly closeAllSheets: () => void;
  readonly fastForward: () => void;
  readonly gameDifficulty: DifficultyId | null;
  readonly gameLevel: BotLevel;
  gameOverDismissed: boolean;
  readonly randomSeed: () => number;
  restarting: boolean;
  readonly session: Session | null;
  readonly sheet: (id: string | null) => void;
  readonly showScreen: (name: "menu" | "levels" | "campaign" | "game") => void;
  readonly startBlitzMatch: (map: CampaignLevel) => Promise<void>;
  readonly startGame: (seed: number, level?: BotLevel, watch?: { level: Level; pause: number; } | null, campaign?: CampaignLevel | null, difficulty?: DifficultyId | null, tutorial?: boolean, blitzStart?: { config: CampaignLevel["config"]; map: number; } | null) => Promise<void>;
  readonly tutorialReplay: boolean;
};

export function mountRestart(app: RestartHooks) {
  const {
    campaignDealFor, closeAllSheets, fastForward, randomSeed, sheet, showScreen, startBlitzMatch,
    startGame,
  } = app;

  /**
   * Restart (owner brief, 2026-10-22). It resets the match the player is IN, instead of walking them
   * out to a level list:
   *   - a lesson (levels 1-10) reopens on its one authored opening; from level 11 a campaign level
   *     deals a fresh random hand (owner, 2026-11-01), counted by the restart rest (`campaignDealFor`);
   *   - a practice match restarts its same tier with a fresh deal;
   *   - a finished match is not pausable, so this only ever runs while a match is in progress.
   * A confirmation appears only when there is real progress to lose; a fresh turn restarts at once.
   * The restarting flag is released by `startGame` itself, so two quick taps cannot start two games.
   */
  function restartHasConsequence(): boolean {
    if (!app.session) return false;
    const st = app.session.state;
    return st.turnNumber > 1 || (st.history?.length ?? 0) > 0;
  }

  function requestRestart(): void {
    if (!app.session || app.restarting || isOnlineDuel() || $('game').hidden) return;
    if (!restartHasConsequence()) {
      void restartCurrentMatch();
      return;
    }
    const campaign = !!app.campaignLevel;
    $('restart-title').textContent = campaign ? PAUSE.restartLevelTitle : PAUSE.restartMatchTitle;
    $('restart-body').textContent = campaign ? PAUSE.restartLevelBody : PAUSE.restartMatchBody;
    $('restart-confirm').textContent = campaign ? PAUSE.restartLevel : PAUSE.restartMatch;
    $('restart-cancel').textContent = PAUSE.keepPlaying;
    sheet('sheet-restart');
  }

  async function restartCurrentMatch(): Promise<void> {
    if (!app.session || app.restarting || isOnlineDuel()) return;
    app.restarting = true;
    // Close the plate first (the pause state is released), then take the board back to its opening.
    closeAllSheets();
    fastForward();
    const campaign = app.campaignLevel;
    const level = app.gameLevel;
    const difficulty = app.gameDifficulty;
    if (campaign) {
      // The same order rule as the campaign's one entry point: a stale/edited save cannot skip ahead.
      if (!isUnlocked(app.campaignProgress, campaign)) {
        app.restarting = false;
        showScreen('campaign');
        return;
      }
      const deal = app.tutorialReplay ? campaign.seed : campaignDealFor(campaign);
      if (deal === null) {
        app.restarting = false;
        return;
      }
      app.gameOverDismissed = true;
      await startGame(deal, campaign.botLevel, null, campaign, null, app.tutorialReplay);
      return;
    }
    // EXPERIMENTAL Blitz: "New game" opens a fresh Blitz match on a new random board, at the
    // ladder's current bot level. Leaving a match unfinished records nothing.
    if (app.blitzMatch && app.blitz) {
      await startBlitzMatch(app.blitz.newMap());
      return;
    }
    if (app.faceDown?.active()) { app.faceDown.again(); return; }
    await startGame(randomSeed(), level, null, null, difficulty);
  }
  return { requestRestart, restartCurrentMatch };
}
