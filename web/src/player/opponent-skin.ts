/**
 * THE CAMPAIGN'S SKINS, chapter by chapter (owner, 2026-12-03: "1-10 garden vs volc, 11-20 volc vs
 * garden, 21-30 sakura vs dune, 31 dune vs sakura --- etc.", answered "Your exact pairs").
 *
 * Each chapter of ten levels names the player's set and the computer's. A pair is played from both
 * sides; Cap and Void close the campaign, and Void (the special one) appears only in the last twenty
 * levels and unlocks only at level 100. Beating a chapter's last level unlocks the set beaten, for
 * the campaign and practice (owner: "Finishing a chapter unlocks that opponent's set").
 * OWNER CHANGED THE RULE (2026-12-03, "give 2 or 3 for progression and the rest to be sold"): only
 * Dune (level 30), Ocean (60) and Void (100) are earned; Sakura, Toxic and Cap are sold
 * (ui/skin-ids.ts SKINS_FOR_SALE). Their chapters still dress you in them: you play them first.
 *
 * 'random' is a set picked by the level number (a retry shows the same), never Void, never the
 * other side's. Pure and deterministic: no DOM, no storage, no clock. Painted by ui/skinChoice.ts
 * (setMatchSkins) where skins are on at all.
 */
import { CAMPAIGN_LEVELS } from '../../../src/campaign/levels.js';
import { FREE_SKINS, SKIN_IDS, type SkinId } from '../ui/skin-ids.js';

type Side = SkinId | 'random';
export type CampaignSkinChapter = { readonly mine: Side; readonly theirs: Side; readonly unlocks: SkinId | null };

export const CAMPAIGN_SKIN_CHAPTERS: readonly CampaignSkinChapter[] = Object.freeze([
  { mine: 'forest', theirs: 'ash', unlocks: 'ash' },        //  1-10
  { mine: 'ash', theirs: 'forest', unlocks: null },         // 11-20 (Garden is yours from the start)
  { mine: 'sakura', theirs: 'dune', unlocks: 'dune' },      // 21-30
  { mine: 'dune', theirs: 'sakura', unlocks: null },        // 31-40 (Sakura is sold)
  { mine: 'water', theirs: 'toxic', unlocks: null },        // 41-50 (Toxic is sold)
  { mine: 'toxic', theirs: 'water', unlocks: 'water' },     // 51-60
  { mine: 'cap', theirs: 'random', unlocks: null },         // 61-70
  { mine: 'random', theirs: 'cap', unlocks: null },         // 71-80 (Cap is sold)
  { mine: 'dune', theirs: 'void', unlocks: null },          // 81-90
  { mine: 'random', theirs: 'void', unlocks: 'void' },      // 91-100: Void, only here
] as const satisfies readonly CampaignSkinChapter[]);

/** The chapters the campaign has (1-based, ten levels each). */
export const LAST_SKIN_CHAPTER = CAMPAIGN_SKIN_CHAPTERS.length;
/** The sets every player has from the start. */
export const STARTING_SKINS: readonly SkinId[] = FREE_SKINS;

const chapterOf = (levelNumber: number): number => {
  const n = Number.isFinite(levelNumber) ? Math.floor(levelNumber) : 1;
  return Math.min(LAST_SKIN_CHAPTER, Math.max(1, Math.ceil(n / 10)));
};

/** A fixed pick per level: a well-mixed hash of its number. */
const pick = (levelNumber: number, not: SkinId | null): SkinId => {
  const pool = SKIN_IDS.filter((id) => id !== 'void' && id !== not);
  let h = (Math.floor(Number.isFinite(levelNumber) ? levelNumber : 1) * 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return pool[h % pool.length]!;
};

/** Both sides of a campaign level: the player's set and the computer's. */
export const campaignSkinsFor = (levelNumber: number): { mine: SkinId; theirs: SkinId } => {
  const chapter = CAMPAIGN_SKIN_CHAPTERS[chapterOf(levelNumber) - 1]!;
  const theirs = chapter.theirs === 'random' ? pick(levelNumber, chapter.mine === 'random' ? null : chapter.mine) : chapter.theirs;
  const mine = chapter.mine === 'random' ? pick(levelNumber + 1000, theirs) : chapter.mine;
  return { mine, theirs };
};

/** The set a chapter unlocks when its last level is beaten, or null. */
export const chapterUnlock = (chapter: number): SkinId | null => CAMPAIGN_SKIN_CHAPTERS[chapter - 1]?.unlocks ?? null;

/** The id of a chapter's last level (the one whose win unlocks its set), read from the campaign. */
export const chapterFinaleId = (chapter: number): string | undefined =>
  CAMPAIGN_LEVELS.find((l) => l.number === chapter * 10)?.id;

/** The set a won level unlocks: its chapter's set when it is that chapter's last level, else null. */
export const unlockForLevel = (levelId: string): SkinId | null => {
  const level = CAMPAIGN_LEVELS.find((l) => l.id === levelId);
  return level && level.number % 10 === 0 ? chapterUnlock(level.number / 10) : null;
};

/** The sets the campaign has given this player: the starting pair, then each cleared chapter's. */
export const unlockedByCampaign = (completedLevelIds: readonly string[]): SkinId[] => {
  const out = [...STARTING_SKINS];
  CAMPAIGN_SKIN_CHAPTERS.forEach((chapter, i) => {
    const finale = chapterFinaleId(i + 1);
    if (chapter.unlocks && finale && completedLevelIds.includes(finale) && !out.includes(chapter.unlocks)) out.push(chapter.unlocks);
  });
  return out;
};
