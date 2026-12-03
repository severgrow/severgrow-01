// THE CAMPAIGN'S SKINS, chapter by chapter.
//
// OWNER CHANGED THE RULE (2026-12-03): this file used to pin a placeholder seam ("every chapter wears
// today's default art"). The owner set the chapter skins: "1-10 garden vs volc, 11-20 volc vs garden,
// 21-30 sakura vs dune, 31 dune vs sakura --- etc." and answered "Your exact pairs"; Void is the
// finale and unlocks only at level 100; beating a chapter unlocks the set you beat (free for campaign
// and practice). Levels 61-100 are filled in to that pattern (Cap, then Void) and said so to the owner.
// OWNER CHANGED THE RULE AGAIN (2026-12-03, "give 2 or 3 for progression and the rest to be sold",
// then "Ok do it"): only Dune (30), Ocean (60) and Void (100) are earned; Sakura (40), Toxic (50) and
// Cap (80) are sold, so their chapters no longer unlock them. The pairs themselves are unchanged.
import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_SKIN_CHAPTERS,
  LAST_SKIN_CHAPTER,
  campaignSkinsFor,
  chapterFinaleId,
  chapterUnlock,
  unlockForLevel,
  unlockedByCampaign,
} from '../src/player/opponent-skin.js';
import { CAMPAIGN_LEVELS } from '../../src/campaign/levels.js';
import { EARNED_SKIN_LEVEL, FREE_SKINS, SKINS_FOR_SALE } from '../src/ui/skin-ids.js';
import { CAMPAIGN_SKIN_LEVELS, SKINS_FOR_SALE as SERVER_FOR_SALE } from '../../server/src/seeds/types.js';

describe('the campaign wears the owner\'s pairs', () => {
  it('names both sides of every chapter', () => {
    expect(LAST_SKIN_CHAPTER).toBe(10);
    expect(CAMPAIGN_SKIN_CHAPTERS.map((c) => `${c.mine}/${c.theirs}`)).toEqual([
      'forest/ash', 'ash/forest', 'sakura/dune', 'dune/sakura', 'water/toxic',
      'toxic/water', 'cap/random', 'random/cap', 'dune/void', 'random/void',
    ]);
  });
  it('resolves every one of the 100 levels to two different sets, and Void only in the finale', () => {
    for (const level of CAMPAIGN_LEVELS) {
      const { mine, theirs } = campaignSkinsFor(level.number);
      expect(mine, `level ${level.number}`).not.toBe(theirs);
      if (level.number <= 80) expect([mine, theirs], `level ${level.number}`).not.toContain('void');
      expect(mine, `level ${level.number}`).not.toBe('void');
    }
    expect(campaignSkinsFor(1)).toEqual({ mine: 'forest', theirs: 'ash' });
    expect(campaignSkinsFor(15)).toEqual({ mine: 'ash', theirs: 'forest' });
    expect(campaignSkinsFor(30)).toEqual({ mine: 'sakura', theirs: 'dune' });
    expect(campaignSkinsFor(85)).toEqual({ mine: 'dune', theirs: 'void' });
    expect(campaignSkinsFor(100).theirs).toBe('void');
  });
  it('a random side is fixed per level (a retry looks the same) and varies across a chapter', () => {
    expect(campaignSkinsFor(64)).toEqual(campaignSkinsFor(64));
    const seen = new Set(Array.from({ length: 10 }, (_, i) => campaignSkinsFor(61 + i).theirs));
    expect(seen.size).toBeGreaterThan(2);
  });
  it('never throws on a number outside the campaign: it answers the nearest chapter', () => {
    for (const n of [0, -3, 101, 1e9, Number.NaN, 2.5]) expect(() => campaignSkinsFor(n)).not.toThrow();
    expect(campaignSkinsFor(0)).toEqual({ mine: 'forest', theirs: 'ash' });
  });
});

describe('beating a chapter unlocks the set you beat', () => {
  it('unlocks at the end of chapters 1, 3, 6 and 10: Dune at 30, Ocean at 60, Void at 100', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(chapterUnlock)).toEqual(
      ['ash', null, 'dune', null, null, 'water', null, null, null, 'void']);
  });
  it('the earned sets are exactly the store list of earned sets, at its levels; the sold ones are never earned', () => {
    const earned = Object.fromEntries(CAMPAIGN_SKIN_CHAPTERS.map((c, i) => [c.unlocks, (i + 1) * 10])
      .filter(([id]) => id && !(FREE_SKINS as readonly string[]).includes(id as string)));
    expect(earned).toEqual(EARNED_SKIN_LEVEL);
    for (const id of SKINS_FOR_SALE) expect(CAMPAIGN_SKIN_CHAPTERS.some((c) => c.unlocks === id), id).toBe(false);
    // the server reads the same list from its own verified record
    expect(CAMPAIGN_SKIN_LEVELS).toEqual(EARNED_SKIN_LEVEL);
    expect([...SERVER_FOR_SALE]).toEqual([...SKINS_FOR_SALE]);
  });
  it('a sold set is still worn in its chapters: you play it before you buy it', () => {
    expect(campaignSkinsFor(35).theirs).toBe('sakura');
    expect(campaignSkinsFor(45).theirs).toBe('toxic');
    expect(campaignSkinsFor(65).mine).toBe('cap');
  });
  it('Garden and Volcano are free from the start; the earned sets come from cleared chapters', () => {
    expect(unlockedByCampaign([])).toEqual(['forest', 'ash']);
    expect(unlockedByCampaign(['c3-30'])).toEqual(['forest', 'ash', 'dune']);
    expect(unlockedByCampaign(['c1-10', 'c3-30', 'c3-29', 'c4-40', 'c10-100'])).toEqual(['forest', 'ash', 'dune', 'void']);
    // Only the chapter's last level counts.
    expect(unlockedByCampaign(['c10-99', 'c3-21'])).toEqual(['forest', 'ash']);
  });
  it('the level ids it reads are the campaign\'s own', () => {
    for (let c = 1; c <= 10; c++) expect(CAMPAIGN_LEVELS.find((l) => l.id === chapterFinaleId(c))?.number, `chapter ${c}`).toBe(c * 10);
  });
  it('a won level names the set it unlocks only when it closes a chapter', () => {
    expect(unlockForLevel('c1-10')).toBe('ash');
    expect(unlockForLevel('c1-09')).toBeNull();
    expect(unlockForLevel('c2-20')).toBeNull();
    expect(unlockForLevel('c10-100')).toBe('void');
    expect(unlockForLevel('nonsense')).toBeNull();
  });
});
