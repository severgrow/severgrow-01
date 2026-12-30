// The campaign screen: the chapter list drawn from the level data, and the saved unfinished campaign
// match it offers to resume. Moved out of main.ts unchanged; main.ts mounts it and passes what it
// shares (the progress record, sound, the level starter) through `app`. `app.campaignProgress` is a
// getter for main.ts's live record, which main.ts replaces on every change: each function reads it
// once when it runs, and nothing here keeps it.
import { CAMPAIGN_CHAPTERS, CAMPAIGN_LEVELS, campaignLevelById, completedCount, currentLevel, isCompleted, isUnlocked } from '../../../src/campaign/index.js';
import type { CampaignLevel, CampaignProgress } from '../../../src/campaign/index.js';
import { CAMPAIGN } from '../../../src/strings.js';
import { $, store } from './shared.js';
import type { CoachProgress } from './shared.js';
import { CAMPAIGN_SAVE_KEY, decodeCampaignSave, resumeOffersPlace } from '../logic/campaign.js';
import { LESSON_META_KEY, savedLessonGoesOn } from '../lessons/lesson-save.js';
import { lessonFor } from '../lessons/lessons.js';
import { decodeSave } from '../logic/persist.js';
import type { Loaded } from '../logic/persist.js';
import type { Sound } from '../ui/sound.js';

export type CampaignScreenHooks = {
  readonly campaignProgress: CampaignProgress;
  readonly sound: Sound;
  readonly startCampaignLevel: (level: CampaignLevel) => void;
};

export function mountCampaignScreen(app: CampaignScreenHooks) {
  const { sound, startCampaignLevel } = app;

  /** The saved unfinished campaign match: the level it belongs to and its replayed state, or null. */
  function campaignResume(): { level: CampaignLevel; saved: Loaded<CoachProgress> } | null {
    const { campaignProgress } = app;
    const raw = decodeCampaignSave(store.get(CAMPAIGN_SAVE_KEY));
    if (!raw) return null;
    const level = campaignLevelById(raw.levelId);
    if (!level) return null;
    // A save can only resume a level the record actually opened. A stale or edited save pointing at a
    // level the player has not reached is ignored, so it cannot become a shortcut past the order rule.
    if (!isUnlocked(campaignProgress, level)) return null;
    // ...and it can only be offered on the player's PLACE (owner, 2026-10-24). A save on a level
    // behind progress is a replay in progress: offering it here is exactly how a replay of level 1
    // used to make the campaign "resume" level 1 and strand the player behind their own progress.
    if (!resumeOffersPlace(campaignProgress, level)) return null;
    // A lesson that changed since starts over, so "Continue" would not be true (2026-12-30).
    if (!savedLessonGoesOn(store.get(LESSON_META_KEY), lessonFor(level.number))) return null;
    const saved = decodeSave<CoachProgress>(raw.match);
    if (!saved || saved.state.phase === 'GAME_OVER') return null;
    return { level, saved };
  }

  /** One level tile: completed, the current level, an unlocked level, or locked. */
  function campaignTile(level: CampaignLevel, currentId: string): HTMLButtonElement {
    const { campaignProgress } = app;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'campaign-tile';
    b.dataset.level = level.id;
    const unlocked = isUnlocked(campaignProgress, level);
    const completed = isCompleted(campaignProgress, level.id);
    b.dataset.state = completed ? 'completed' : !unlocked ? 'locked' : level.id === currentId ? 'current' : 'open';
    b.disabled = !unlocked;
    const num = document.createElement('span');
    num.className = 'ct-num';
    num.textContent = String(level.number).padStart(2, '0');
    // Level NAMES are gone (owner, 2026-10-16: numbers only). The tile is the number alone; the name
    // span is not created at all, so no empty node is left behind for CSS to size around.
    b.append(num);
    const label = CAMPAIGN.levelLabel(level.number);
    if (completed) {
      const mark = document.createElement('span');
      mark.className = 'ct-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = '✓';
      b.append(mark);
      b.setAttribute('aria-label', `${label}. ${CAMPAIGN.completed}.`);
    } else if (!unlocked) {
      b.setAttribute('aria-label', `${label}. ${CAMPAIGN.locked}.`);
    } else if (b.dataset.state === 'current') {
      b.setAttribute('aria-label', `${label}. ${CAMPAIGN.current}.`);
    } else {
      b.setAttribute('aria-label', label);
    }
    b.addEventListener('click', () => {
      sound.unlock();
      startCampaignLevel(level);
    });
    return b;
  }

  /** The campaign screen: a compact chapter list drawn from the level data. Nothing here is static. */
  function renderCampaignScreen() {
    const { campaignProgress } = app;
    $('campaign-heading').textContent = CAMPAIGN.heading;
    const total = CAMPAIGN_LEVELS.length;
    $('campaign-progress').textContent = CAMPAIGN.progress(completedCount(campaignProgress), total);
    const resume = campaignResume();
    const hint = $('campaign-resume-hint');
    hint.hidden = !resume;
    if (resume) hint.textContent = CAMPAIGN.resumeHint;
    $('campaign-continue').textContent = resume ? CAMPAIGN.resume : CAMPAIGN.play;
    const here = currentLevel(campaignProgress).id;
    $('campaign-chapters').replaceChildren(
      ...CAMPAIGN_CHAPTERS.map((chapter) => {
        const block = document.createElement('section');
        block.className = 'campaign-chapter';
        block.dataset.chapter = chapter.id;
        const head = document.createElement('div');
        head.className = 'campaign-chapter-head';
        const words = CAMPAIGN.chapters[chapter.id];
        const name = document.createElement('h3');
        name.className = 'campaign-chapter-name';
        // Chapter TITLES are gone too (owner, 2026-10-16): the chapter number only. The subtitle keeps
        // describing the ground ahead without naming it.
        name.textContent = CAMPAIGN.chapterName(chapter.number);
        const sub = document.createElement('p');
        sub.className = 'campaign-chapter-sub';
        sub.textContent = words?.subtitle ?? '';
        head.append(name, sub);
        const grid = document.createElement('div');
        grid.className = 'campaign-grid';
        grid.append(...chapter.levels.map((level) => campaignTile(level, here)));
        block.append(head, grid);
        return block;
      }),
    );
    orientCampaignList();
  }

  /**
   * THE LIST OPENS ON THE PLAYER'S PLACE (owner, 2026-10-24). The current tile is painted already;
   * this brings it into view, so returning from a finished level always shows the level the player is
   * working on, not the top of chapter I. The chapters column is the scroller on the product screen
   * (the head's Back and Continue stay put); a channel where the column fits falls back to the screen.
   */
  function orientCampaignList() {
    const chapters = $('campaign-chapters');
    const tile = chapters.querySelector<HTMLElement>('.campaign-tile[data-state="current"]');
    if (!tile) return;
    const screen = $('campaign');
    const scroller = chapters.scrollHeight > chapters.clientHeight + 1 ? chapters : screen;
    const r = tile.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    // Centre the tile in the visible column. Reading the rects first forces the layout, so this is
    // exact even though the list was just rebuilt; the assignment is instant (no animation to outrun).
    scroller.scrollTop += r.top - box.top - Math.max(0, (box.height - r.height) / 2);
  }
  return { campaignResume, renderCampaignScreen };
}
