// Continuing a saved match: `continueCampaignMatch` (a saved campaign match resumes as the level it
// belongs to) and `continueGame` (the classic save, or a fresh game when there is none). Moved out of
// main.ts unchanged and mounted where it used to run. `app` carries main.ts's functions and getters
// (setters where these write) for its live state; nothing here keeps a copy.
import type { BotLevel, Level } from '../../../src/bots/levels.js';
import type { CampaignLevel, CampaignProgress } from '../../../src/campaign/index.js';
import type { Action, RulesConfig, State } from '../../../src/engine/index.js';
import { CAMPAIGN } from '../../../src/strings.js';
import { FEATURES, IS_TEST } from '../channel.js';
import { decodeLessonMeta, LESSON_META_KEY, lessonResumable } from '../lessons/lesson-save.js';
import { lessonFor } from '../lessons/lessons.js';
import type { Lesson } from '../lessons/lessons.js';
import { isReplay, LAST_MODE_KEY, parseLastMode } from '../logic/campaign.js';
import type { DifficultyId } from '../logic/difficulty.js';
import { decodeSave, SAVE_KEY } from '../logic/persist.js';
import type { Loaded } from '../logic/persist.js';
import { migrateTutorialProgress, tutorialLesson, tutorialTrackFor } from '../logic/tutorial-script.js';
import { store } from './shared.js';
import type { CoachProgress } from './shared.js';
import type { PactMode } from '../pact-mode/index.js';

export type ContinueGameHooks = {
  /** PACT (/test only, web/src/pact-mode/): null off the /test route. */
  readonly pact: PactMode | null;
  readonly advanceTutorialChapter: (chapter: number | null, track?: string) => void;
  readonly beginSession: (state: State, c: CoachProgress | null, log?: readonly Action[], base?: State | null, holdForRitual?: boolean) => void;
  blitzMap: number | null;
  blitzMatch: boolean;
  campaignLevel: CampaignLevel | null;
  readonly campaignProgress: CampaignProgress;
  campaignReplay: boolean;
  readonly campaignResume: () => { level: CampaignLevel; saved: Loaded<CoachProgress>; } | null;
  gameDifficulty: DifficultyId | null;
  gameLevel: BotLevel;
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
  readonly randomSeed: () => number;
  readonly startCampaignLevel: (level: CampaignLevel) => void;
  readonly startGame: (seed: number, level?: BotLevel, watch?: { level: Level; pause: number; } | null, campaign?: CampaignLevel | null, difficulty?: DifficultyId | null, tutorial?: boolean, blitzStart?: { config: CampaignLevel["config"]; map: number; } | null) => Promise<void>;
  readonly startLessonStage: () => void;
  readonly TRAINING_REWARD_TICKET_KEY: string;
  trainingRewardDeal: { seed: number; botLevel: number } | null;
  trainingRewardTicketId: string | null;
  readonly TUTORIAL_VERSION: 3;
  tutorialReplay: boolean;
  watching: { level: Level; pause: number } | null;
};

export function mountContinueGame(app: ContinueGameHooks) {
  const {
    advanceTutorialChapter, beginSession, campaignResume, randomSeed, startCampaignLevel, startGame,
    startLessonStage, TRAINING_REWARD_TICKET_KEY, TUTORIAL_VERSION,
  } = app;

  /** Resumes a saved campaign match as the level it belongs to (its board comes from the save's base). */
  function continueCampaignMatch(r: { level: CampaignLevel; saved: Loaded<CoachProgress> }) {
    // A lesson resumes only under the very lesson it was started with; a changed lesson starts over.
    const lesson = lessonFor(r.level.number);
    if (lesson) {
      const meta = decodeLessonMeta(store.get(LESSON_META_KEY));
      if (!lessonResumable(meta, lesson)) return startCampaignLevel(r.level);
      app.lessonSeen = new Set(meta!.seen);
    }
    app.lessonNow = lesson;
    app.lessonAnswerText = '';
    app.lessonShownKey = '';
    app.log = [CAMPAIGN.started(r.level.number)];
    app.watching = null;
    if (IS_TEST) {
      document.body.classList.remove('lab-watching');
      app.lab?.watchingChanged(null);
    }
    app.campaignLevel = r.level;
    app.tutorialReplay = false;
    app.campaignReplay = isReplay(app.campaignProgress, r.level);
    app.gameLevel = r.saved.level;
    app.gameDifficulty = null; // a campaign level is not a training tier: it never writes a carry-over
    store.set(LAST_MODE_KEY, 'campaign');
    beginSession(r.saved.state, r.saved.coach, r.saved.actions, r.saved.base ?? null);
    if (app.lessonNow) startLessonStage();
  }

  function continueGame() {
    // Continue resumes whichever offline match the player last played: the campaign match when one is
    // unfinished and newer, otherwise the classic saved game (unchanged).
    if (FEATURES.campaign && parseLastMode(store.get(LAST_MODE_KEY)) === 'campaign') {
      const campaign = campaignResume();
      if (campaign) return continueCampaignMatch(campaign);
    }
    continueClassic();
  }

  /** The classic saved match when it is unfinished (PACT's key resumes its own match with it). */
  function savedClassic(): { seed: number; level: number } | null {
    const saved = decodeSave<CoachProgress>(store.get(SAVE_KEY));
    return saved && saved.state.phase !== 'GAME_OVER' && !saved.coach?.tutorial ? { seed: saved.seed, level: saved.level } : null;
  }

  /** The classic saved game, whatever the last mode was. */
  function continueClassic() {
    const saved = decodeSave<CoachProgress>(store.get(SAVE_KEY));
    if (!saved) return startGame(randomSeed());
    const lesson = saved.coach?.tutorial;
    if (lesson) {
      if (lesson.version !== TUTORIAL_VERSION) {
        // v3 split the tutorial into a core run and extra lessons and trimmed some steps:
        // restart the saved chapter from its first step, in the track it now belongs to.
        // Old 10-chapter saves map to the matching chapter by lesson family.
        const chapter = lesson.version === 2 && tutorialLesson(lesson.chapter, 0)
          ? lesson.chapter
          : migrateTutorialProgress(lesson).chapter;
        return advanceTutorialChapter(chapter, tutorialTrackFor(chapter));
      }
    }
    app.log = ['Welcome back.'];
    app.watching = null;
    if (IS_TEST) {
      document.body.classList.remove('lab-watching');
      app.lab?.watchingChanged(null);
    }
    app.gameLevel = saved.level;
    // A resumed training game keeps its tier, so finishing it still earns the one-game carry-over.
    app.gameDifficulty = saved.difficulty ?? null;
    // EXPERIMENTAL Blitz: a resumed Blitz match keeps its 15 s clock and its own ladder. The flag is
    // inert on every channel the feature is off for, even if a save carried it.
    app.blitzMatch = FEATURES.blitz && !!saved.blitz;
    app.blitzMap = app.blitzMatch ? saved.map ?? null : null;
    try {
      const ticket = JSON.parse(store.get(TRAINING_REWARD_TICKET_KEY) ?? 'null') as { seed?: number; id?: string; deal?: { seed?: unknown; botLevel?: unknown } } | null;
      app.trainingRewardTicketId = app.gameDifficulty && ticket?.seed === saved.seed && typeof ticket.id === 'string' ? ticket.id : null;
      // A resumed game dealt without a ticket keeps its deal, so its win is still paid.
      const d = ticket?.deal;
      app.trainingRewardDeal = app.gameDifficulty && !app.trainingRewardTicketId && ticket?.seed === saved.seed && d
        && typeof d.seed === 'number' && typeof d.botLevel === 'number' ? { seed: d.seed, botLevel: d.botLevel } : null;
    } catch { app.trainingRewardTicketId = null; app.trainingRewardDeal = null; }
    app.campaignLevel = null; // a resumed classic match is never a campaign match
    app.tutorialReplay = false;
    app.campaignReplay = false;
    store.set(LAST_MODE_KEY, 'classic');
    // PACT (/test only): a PACT match comes back with its secret picks and its calls
    app.pact?.armResume(saved.seed, saved.level);
    beginSession(saved.state, saved.coach, saved.actions, saved.base);
  }
  return { continueCampaignMatch, continueGame, continueClassic, savedClassic };
}
