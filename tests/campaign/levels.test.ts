// CAMPAIGN MODE — Phase A: every level's board is legal and playable, the campaign is well formed,
// and a level is REPRODUCIBLE (same id → identical terrain, homes and opening deal).
import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_CELLS,
  CAMPAIGN_CHAPTERS,
  CAMPAIGN_HOMES,
  CAMPAIGN_LEVELS,
  CAMPAIGN_SMALL_CELLS,
  CAMPAIGN_SMALL_HOMES,
  CampaignError,
  campaignChecks,
  campaignLevelById,
  campaignLevelByNumber,
  campaignOpening,
  currentLevel,
  freshProgress,
  isUnlocked,
  nextCampaignLevel,
  parseProgress,
  recordCampaignResult,
  validateCampaign,
  validateLevel,
} from '../../src/campaign/index.js';
import type { CampaignProgress } from '../../src/campaign/index.js';
import { TUTORIAL_BOARD_RADIUS } from '../../web/src/logic/tutorial-script.js';

describe('campaign levels: the definition is well formed', () => {
  it('the whole campaign validates (no throw): ten chapters of ten, levels 1-100', () => {
    expect(() => validateCampaign()).not.toThrow();
    expect(CAMPAIGN_LEVELS).toHaveLength(100);
    expect(CAMPAIGN_LEVELS.map((l) => l.number)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    // Chapters are contiguous and each holds exactly its ten levels.
    expect(CAMPAIGN_CHAPTERS.map((c) => c.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const chapter of CAMPAIGN_CHAPTERS) expect(chapter.levels).toHaveLength(10);
    for (const level of CAMPAIGN_LEVELS) {
      expect(CAMPAIGN_CHAPTERS[level.chapter - 1]!.levels).toContain(level);
    }
  });

  it('ids are stable, unique and ordered; lookups agree', () => {
    const ids = CAMPAIGN_LEVELS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const level of CAMPAIGN_LEVELS) {
      expect(campaignLevelById(level.id)).toBe(level);
      expect(campaignLevelByNumber(level.number)).toBe(level);
    }
    expect(campaignLevelById('c1-99')).toBeNull();
    // 31-100 now exist (chapters IV-X), so 100 is the last built level.
    expect(nextCampaignLevel(30)).toBe(campaignLevelByNumber(31));
    expect(nextCampaignLevel(40)).toBe(campaignLevelByNumber(41));
    expect(nextCampaignLevel(50)).toBe(campaignLevelByNumber(51));
    expect(nextCampaignLevel(60)).toBe(campaignLevelByNumber(61));
    expect(nextCampaignLevel(70)).toBe(campaignLevelByNumber(71));
    expect(nextCampaignLevel(90)).toBe(campaignLevelByNumber(91));
    expect(nextCampaignLevel(100)).toBeNull();
    // The id carries the chapter and the level, the shape the Seeds parser and proof verifier read.
    for (const level of CAMPAIGN_LEVELS) expect(level.id, level.id).toMatch(new RegExp(`^c${level.chapter}-\\d+$`));
    expect(nextCampaignLevel(1)).toBe(CAMPAIGN_LEVELS[1]);
  });

  it('every level uses an existing bot and a non-negative integer seed; the rivals only from 71', () => {
    for (const level of CAMPAIGN_LEVELS) {
      expect(level.botLevel).toBeGreaterThanOrEqual(1);
      // 1-9 are the ladder; 10-12 the rivals, which exist only for the final arc.
      expect(level.botLevel).toBeLessThanOrEqual(level.number >= 71 ? 12 : 9);
      expect(Number.isSafeInteger(level.seed)).toBe(true);
      expect(level.seed).toBeGreaterThanOrEqual(0);
      expect(level.name.trim().length).toBeGreaterThan(0);
    }
  });

  it('every level board passes the validation layer', () => {
    const checks = campaignChecks();
    expect([...checks.keys()]).toEqual(CAMPAIGN_LEVELS.map((l) => l.id));
    for (const [id, c] of checks) {
      const number = CAMPAIGN_LEVELS.find((l) => l.id === id)!.number;
      // The small tutorial map (19 hexes) cannot hold 20 open; its floor is that minus the four
      // hexes it may lose to rock. Levels 1-3 and the level-9 real game use it; every other level
      // keeps the product board's original floor of 20.
      const small = number <= 3 || number === 9;
      expect(c.openCells, id).toBeGreaterThanOrEqual(small ? 15 : 20);
      expect(c.minHomeOpenNeighbours, id).toBeGreaterThanOrEqual(3);
    }
  });

  it('no authored board draws rock or gold inside a root zone (the generator eligibility rule)', () => {
    const checks = campaignChecks();
    for (const level of CAMPAIGN_LEVELS.filter((l) => !l.homeZoneStone)) {
      expect(checks.get(level.id)!.terrainInRootZone, level.id).toEqual([]);
    }
  });

  it('the one exception: a flagged board may put STONE (never gold) in the PLAYER\'s home zone', () => {
    // Owner decision 2026-11-12 (Uneven Ground): at most two boards, from 71 on, may crowd the
    // player's home with stone. The home still keeps three open neighbours (the validator throws
    // below that), the bot's zone stays clear, and gold never sits in a zone.
    const checks = campaignChecks();
    const flagged = CAMPAIGN_LEVELS.filter((l) => l.homeZoneStone);
    expect(flagged.length).toBeGreaterThanOrEqual(1);
    expect(flagged.length).toBeLessThanOrEqual(2);
    const playerZone = new Set(['-2,2', '-1,2', '-1,1', '-2,1', '-3,2', '-3,3', '-2,3']);
    for (const level of flagged) {
      expect(level.number, level.id).toBeGreaterThanOrEqual(71);
      const inZone = checks.get(level.id)!.terrainInRootZone;
      expect(inZone.length, level.id).toBeGreaterThan(0);
      for (const k of inZone) {
        expect(playerZone.has(k), `${level.id}: ${k} is not in the player's zone`).toBe(true);
        expect(level.config.board!.rock, `${level.id}: ${k} must be stone`).toContain(k);
      }
      expect(checks.get(level.id)!.minHomeOpenNeighbours, level.id).toBeGreaterThanOrEqual(3);
    }
  });

  it('no level has a single hex that decides the game (no chokepoint between the homes)', () => {
    // The design rule for Chapter III in particular: a board must never leave one hex whose removal
    // alone cuts the two homes apart. Removing any single open hex, the homes stay connected.
    const checks = campaignChecks();
    for (const level of CAMPAIGN_LEVELS) {
      expect(checks.get(level.id)!.singleHexChokepoints, level.id).toEqual([]);
    }
  });

  it('the authored boards match the design rock counts exactly', () => {
    const rocks = new Map(CAMPAIGN_LEVELS.map((l) => [l.number, l.config.board!.rock.length]));
    expect([...rocks.entries()]).toEqual([
      // Chapter I (design pack): 0,0,1,0,2,1,2,0,3,3
      [1, 0], [2, 0], [3, 1], [4, 0], [5, 2],
      [6, 1], [7, 2], [8, 0], [9, 3], [10, 3],
      // Chapter II (design pack): 2,3,4,1,4,4,5,2,5,5
      [11, 2], [12, 3], [13, 4], [14, 1], [15, 4],
      [16, 4], [17, 5], [18, 2], [19, 5], [20, 5],
      // Chapter III (design pack): 4,5,4,5,6,4,6,2,6,6
      [21, 4], [22, 5], [23, 4], [24, 5], [25, 6],
      [26, 4], [27, 6], [28, 2], [29, 6], [30, 6],
      // Chapter IV (2026-10-18): authored here, so the counts are pinned like the design pack.
      // Mirror symmetry gives even rock counts; gold is centre + pairs, so it stays odd.
      [31, 4], [32, 4], [33, 6], [34, 6], [35, 6],
      [36, 8], [37, 8], [38, 4], [39, 8], [40, 10],
      // Chapter V (2026-10-18): gold-led, so stone stays light (2-8) and gold carries 7-9.
      [41, 2], [42, 2], [43, 6], [44, 4], [45, 6],
      [46, 2], [47, 6], [48, 6], [49, 8], [50, 8],
      // Chapter VI (2026-10-18): the route chapter, so stone is heavy (6-14) and gold is scarce.
      [51, 8], [52, 10], [53, 10], [54, 12], [55, 6],
      [56, 12], [57, 12], [58, 12], [59, 14], [60, 14],
      // Chapter VII (2026-10-18): the finale, heaviest stone in the campaign (10-16).
      [61, 10], [62, 10], [63, 6], [64, 12], [65, 12],
      [66, 12], [67, 14], [68, 12], [69, 14], [70, 16],
      // Chapter VIII (2026-11-12): rivers. The centre is stone, so the counts are odd as often as even.
      [71, 3], [72, 5], [73, 5], [74, 5], [75, 7],
      [76, 3], [77, 9], [78, 5], [79, 4], [80, 9],
      // Chapter IX (2026-11-12): uneven ground. Light stone; the unfairness is in WHERE it sits: the
      // bot-favoured boards close the player's exits two steps from home (measured, CAMPAIGN-71-100 C).
      [81, 7], [82, 5], [83, 5], [84, 0], [85, 5],
      [86, 2], [87, 5], [88, 6], [89, 6], [90, 7],
      // Chapter X (2026-11-12): callbacks with the late tools.
      [91, 0], [92, 5], [93, 5], [94, 4], [95, 7],
      [96, 7], [97, 7], [98, 5], [99, 9], [100, 9],
    ]);
  });

  it('chapter V stays gold-led: every board carries more gold than stone, and 7-9 gold', () => {
    // The chapter's whole premise is "value, not space". If a later edit adds stone and drops gold,
    // the chapter stops being Gold Country even though every board might still be legal.
    const chapter = CAMPAIGN_LEVELS.filter((l) => l.chapter === 5);
    expect(chapter).toHaveLength(10);
    const gold = chapter.map((l) => l.config.board!.gold.length);
    expect(gold).toEqual([9, 9, 7, 9, 7, 9, 9, 9, 9, 9]);
    for (const level of chapter) {
      const b = level.config.board!;
      expect(b.gold.length, level.id).toBeGreaterThan(b.rock.length);
      expect(b.gold.length, level.id).toBeGreaterThanOrEqual(7);
      expect(b.gold.length, level.id).toBeLessThanOrEqual(9);
      // Gold is centre + pairs, so the count is odd, exactly like chapters II-IV.
      expect(b.gold.length % 2, level.id).toBe(1);
    }
    // The finale is the richest board in the campaign.
    const finale = chapter.at(-1)!;
    const richest = Math.max(...CAMPAIGN_LEVELS.map((l) => l.config.board!.gold.length));
    expect(finale.config.board!.gold.length).toBe(richest);
  });

  it('chapter VI stays rock-led: stone outweighs gold, and pressure climbs across the chapter', () => {
    // Chapter V was "value"; this one is "the long way". If an edit makes a board gold-heavy, the
    // chapter stops doing its job even though every board might still be legal.
    const chapter = CAMPAIGN_LEVELS.filter((l) => l.chapter === 6);
    expect(chapter).toHaveLength(10);
    const rock = chapter.map((l) => l.config.board!.rock.length);
    expect(rock).toEqual([8, 10, 10, 12, 6, 12, 12, 12, 14, 14]);
    for (const level of chapter) {
      const b = level.config.board!;
      // Every level is stone-led except the one declared breather, which is deliberately softer:
      // fewer stones and more gold, so it plays as relief rather than as another squeeze.
      if (level.breather) {
        expect(b.gold.length, level.id).toBeGreaterThan(b.rock.length);
      } else {
        expect(b.rock.length, level.id).toBeGreaterThan(b.gold.length);
      }
      // Every rock shape is a mirrored pair, so the count is even.
      expect(b.rock.length % 2, level.id).toBe(0);
      expect(b.rock.length, level.id).toBeLessThanOrEqual(14);
    }
    // Pressure (rock + gold) never falls except at the declared breather, level 55.
    let previous = 0;
    for (const level of chapter) {
      const pressure = level.config.board!.rock.length + level.config.board!.gold.length;
      if (level.breather) {
        expect(level.number, 'the only breather is 55').toBe(55);
        expect(pressure).toBeLessThan(previous);
      } else {
        expect(pressure, `${level.id} pressure must not fall`).toBeGreaterThanOrEqual(previous);
      }
      previous = pressure;
    }
    // The finale is the heaviest board of the chapter, as a finale should be.
    const finale = chapter.at(-1)!;
    const heaviest = Math.max(...chapter.map((l) => l.config.board!.rock.length + l.config.board!.gold.length));
    expect(finale.config.board!.rock.length + finale.config.board!.gold.length).toBe(heaviest);
  });

  it('chapter VII closes the campaign: the heaviest chapter, and the heaviest board is the last', () => {
    const chapter = CAMPAIGN_LEVELS.filter((l) => l.chapter === 7);
    expect(chapter).toHaveLength(10);
    expect(chapter.map((l) => l.config.board!.rock.length)).toEqual([10, 10, 6, 12, 12, 12, 14, 12, 14, 16]);
    // Pressure climbs, with the single breather (63) as the only dip.
    let previous = 0;
    for (const level of chapter) {
      const pressure = level.config.board!.rock.length + level.config.board!.gold.length;
      if (level.breather) {
        expect(level.number, 'the only breather in the finale is 63').toBe(63);
        expect(pressure).toBeLessThan(previous);
      } else {
        expect(pressure, `${level.id} pressure must not fall`).toBeGreaterThanOrEqual(previous);
      }
      previous = pressure;
    }
    // The last board is the hardest in the whole campaign, by stone.
    const finale = chapter.at(-1)!;
    const mostRock = Math.max(...CAMPAIGN_LEVELS.map((l) => l.config.board!.rock.length));
    expect(finale.config.board!.rock.length).toBe(mostRock);
    // And it still leaves room to play: the floor is 20 open hexes.
    expect(37 - finale.config.board!.rock.length).toBeGreaterThanOrEqual(20);
    // Every level in the finale is stone-led except the breather.
    for (const level of chapter) {
      const b = level.config.board!;
      if (level.breather) expect(b.gold.length, level.id).toBeGreaterThan(b.rock.length);
      else expect(b.rock.length, level.id).toBeGreaterThan(b.gold.length);
    }
  });

  it('uses gold as well as rocks across the whole campaign (every level but the first has gold off the centre)', () => {
    for (const level of CAMPAIGN_LEVELS) {
      expect(level.config.board!.gold.length, level.id).toBeGreaterThanOrEqual(1);
    }
    // 1-70 always carry the gold centre. From 71 the centre may be stone (owner decision 2026-11-12):
    // with the centre gold and its two neighbours protected, every board 4-70 shared one four-step
    // route through the middle, so the final arc is allowed to break it (see the route test below).
    for (const level of CAMPAIGN_LEVELS.filter((l) => l.number <= 70)) {
      expect(level.config.board!.gold, level.id).toContain('0,0');
    }
    // The refinement: every level from 2 on rewards growth on gold beyond the bare centre.
    for (const level of CAMPAIGN_LEVELS.filter((l) => l.number > 1)) {
      expect(level.config.board!.gold.length, level.id).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps the difficulty ramp NON-DECREASING for 1-30, apart from the one deliberate spike at 13', () => {
    const teaching = CAMPAIGN_LEVELS.filter((l) => l.number <= 30).map((l) => l.botLevel);
    // The conceptual guard. The old curve rose to bot 5 at level 20 and then dropped back to bot 4
    // at level 21 — a silently descending difficulty curve, invisible in code and obvious to a
    // player, which nothing pinned. Through the teaching levels, a bot level may never fall.
    //
    // ONE sanctioned exception (owner, 2026-10-20): level 13 "The Detour" is a DELIBERATE spike to
    // bot 8, two rungs above its neighbours. It is pinned here by level number, and the ramp must
    // resume at the rung it left: level 14 returns to level 12's bot, so only that one level is
    // raised. Every other step still never falls — a second spike or a permanent lift fails below.
    const SPIKE = 13;
    expect(teaching[SPIKE - 1], 'level 13 is a deliberate spike to bot 8').toBe(8);
    for (let i = 1; i < teaching.length; i++) {
      const levelNumber = i + 1;
      // Skip only the two steps the spike touches: climbing into 13, and dropping back out at 14.
      if (levelNumber === SPIKE || levelNumber === SPIKE + 1) continue;
      expect(
        teaching[i]!,
        `level ${levelNumber} (bot ${teaching[i]}) is easier than level ${i} (bot ${teaching[i - 1]})`,
      ).toBeGreaterThanOrEqual(teaching[i - 1]!);
    }
    // The spike really is a spike (up then straight back), not the start of a raised plateau.
    expect(teaching[SPIKE - 1]!).toBeGreaterThan(teaching[SPIKE - 2]!);
    expect(teaching[SPIKE]!).toBe(teaching[SPIKE - 2]!);
    // Anchored at both ends: the campaign opens on the easiest bot and tops out on the hardest.
    expect(teaching[0]).toBe(1);
    expect(teaching.at(-1)).toBe(9);
  });

  it('from 31 the bot repeats at the top, and may dip only on a flagged breather', () => {
    // There is no AI above 9 in 31-70, so those levels carry difficulty in the BOARD. The owner
    // allows an occasional bot 8 as a breather. That is a design decision, so it is explicit in the
    // data (`breather: true`) instead of an invisible curve — and the rules below are stricter than
    // "it may drop": a dip must be declared, can never be consecutive, and is capped.
    const late = CAMPAIGN_LEVELS.filter((l) => l.number >= 31 && l.number <= 70);
    expect(late.length).toBeGreaterThan(0);
    let breathers = 0;
    for (const [i, level] of late.entries()) {
      expect(level.botLevel, level.id).toBeGreaterThanOrEqual(8);
      expect(level.botLevel, level.id).toBeLessThanOrEqual(9);
      if (level.botLevel === 8) {
        expect(level.breather, `${level.id} uses bot 8 without being a breather`).toBe(true);
        breathers++;
      } else {
        expect(!!level.breather, `${level.id} is flagged a breather but uses bot ${level.botLevel}`).toBe(false);
      }
      if (i > 0) expect(!!level.breather && !!late[i - 1]!.breather, `${level.id} follows a breather`).toBe(false);
    }
    // Never a quarter of the extension: a breather is punctuation, not the rule.
    expect(breathers).toBeLessThanOrEqual(Math.floor(late.length / 4));
  });

  it('71-100: each chapter brings its rival, which never appears before its debut; breathers are bot 9', () => {
    // The final arc (owner decision 2026-11-12): VIII Ironwood (10), IX Strangler Fig (11), X Night
    // Bloom (12). A rival may come back later (98 and 99 give 10 and 11 their best boards), never
    // early. Bot 9 is the arc's floor: the chapter openers before the debut and the breathers.
    const debut: Record<number, number> = { 10: 74, 11: 83, 12: 91 };
    const arc = CAMPAIGN_LEVELS.filter((l) => l.number >= 71);
    expect(arc).toHaveLength(30);
    let breathers = 0;
    for (const [i, level] of arc.entries()) {
      expect([9, 10, 11, 12], level.id).toContain(level.botLevel);
      if (level.botLevel >= 10) expect(level.number, `${level.id} uses bot ${level.botLevel} before its debut`).toBeGreaterThanOrEqual(debut[level.botLevel]!);
      if (level.breather) {
        breathers++;
        expect(level.botLevel, `${level.id} is a breather against a rival`).toBe(9);
      }
      if (i > 0) expect(!!level.breather && !!arc[i - 1]!.breather, `${level.id} follows a breather`).toBe(false);
    }
    expect(breathers).toBe(3);
    // Each debut is where the data says.
    for (const [bot, n] of Object.entries(debut)) expect(campaignLevelByNumber(n)!.botLevel).toBe(Number(bot));
  });

  it('81 is fair under the side-keeping mirror (q,r) -> (r,q): each flank stays on its own side', () => {
    // The chapter's opener is lopsided to look at and fair to play: the mirror swaps the two homes
    // and maps the stone flank and the gold flank onto themselves.
    const b = campaignLevelByNumber(81)!.config.board!;
    const m = (k: string) => k.split(',').reverse().join(',');
    expect(m(b.homes[0])).toBe(b.homes[1]);
    for (const k of b.rock) expect(b.rock, k).toContain(m(k));
    for (const k of b.gold) expect(b.gold, k).toContain(m(k));
    expect(campaignLevelByNumber(81)!.uneven).toBeUndefined();
  });

  it('uneven boards are declared, live in the final arc, and only a handful are harsh', () => {
    // Owner decision 2026-11-12: from the final arc, a board may be unfair on purpose; it says whom
    // it favours, and 3-4 may go past the usual bound (\`harsh\`). The balance report holds them to it.
    for (const level of CAMPAIGN_LEVELS) {
      if (level.uneven || level.harsh || level.homeZoneStone) expect(level.number, level.id).toBeGreaterThanOrEqual(71);
      if (level.harsh) expect(level.uneven, `${level.id} is harsh but not declared uneven`).toBeDefined();
      if (level.homeZoneStone) expect(level.uneven, level.id).toBe('bot');
    }
    const harsh = CAMPAIGN_LEVELS.filter((l) => l.harsh).length;
    expect(harsh).toBeGreaterThanOrEqual(3);
    expect(harsh).toBeLessThanOrEqual(4);
    // At least one board is unfair in the player's favour: unfair is a tool, not only a wall.
    expect(CAMPAIGN_LEVELS.some((l) => l.uneven === 'player')).toBe(true);
  });

  it('ships the approved bot ladder exactly, so the rebalance cannot be quietly undone', () => {
    // Owner-approved 2026-10-16: L1-3 the deliberately easy intro, then short rungs of 2-6 levels,
    // each step worth roughly 63-72% to the stronger bot, up to bot 9 at the top.
    // Owner exception 2026-10-20: level 13 is a deliberate spike to bot 8 (the 12-14 rung is 5,
    // except that one level); level 14 returns to 5. The rest of the ladder is unchanged.
    expect(CAMPAIGN_LEVELS.filter((l) => l.number <= 30).map((l) => l.botLevel)).toEqual([
      1, 1, 1,
      2, 2,
      3, 3, 3,
      4, 4, 4,
      5, 8, 5,
      6, 6, 6,
      7, 7, 7,
      8, 8, 8, 8,
      9, 9, 9, 9, 9, 9,
    ]);
    // Chapters IV-VII (2026-10-18): bot 9 throughout, with breathers at 31 (re-entry after the
    // finale), 38 (gold-heavy), 46 (the open board), 55 (before the squeeze) and 63 (before the
    // finale). Pinned so a later edit is a decision.
    expect(CAMPAIGN_LEVELS.filter((l) => l.number >= 31 && l.number <= 70).map((l) => l.botLevel)).toEqual([
      8, 9, 9, 9, 9, 9, 9, 8, 9, 9,
      9, 9, 9, 9, 9, 8, 9, 9, 9, 9,
      9, 9, 9, 9, 8, 9, 9, 9, 9, 9,
      9, 9, 8, 9, 9, 9, 9, 9, 9, 9,
    ]);
    // Chapters VIII-X (2026-11-12): the rivals. Breathers at 76, 84 and 93 (bot 9).
    expect(CAMPAIGN_LEVELS.filter((l) => l.number >= 71).map((l) => l.botLevel)).toEqual([
      9, 9, 9, 10, 10, 9, 10, 10, 10, 10,
      9, 9, 11, 9, 11, 11, 11, 11, 11, 11,
      12, 12, 9, 12, 12, 12, 12, 10, 11, 12,
    ]);
  });

  it('levels 1-3 and level 9 use the tutorial small map (radius 2); the rest the product hexagon', () => {
    for (const level of CAMPAIGN_LEVELS) {
      const board = level.config.board!;
      // Owner direction 2026-10-17, after playing the guided levels: the three discovery levels use
      // the tutorial's map. Level 9 joined them on 2026-11-01, when it became a real game from
      // scratch on the small map (the /2/ line's opening for this level). Chapters IV-VII stay on
      // the product hexagon (a bigger map was considered and set aside: 61 hexes at 360 px gives
      // ~36 px hexes, under the 44 px tap target the cockpit uses).
      const small = level.number <= 3 || level.number === 9;
      const expectedRadius = small ? TUTORIAL_BOARD_RADIUS : 3;
      const expectedCells = small ? CAMPAIGN_SMALL_CELLS : CAMPAIGN_CELLS;
      const expectedHomes = small ? CAMPAIGN_SMALL_HOMES : CAMPAIGN_HOMES;
      expect(level.config.boardRadius, level.id).toBe(expectedRadius);
      expect(level.config.rootStyle, level.id).toBe('ring2');
      expect([...board.cells].sort(), level.id).toEqual([...expectedCells].sort());
      expect(board.homes, level.id).toEqual([...expectedHomes]);
    }
    // The tutorial map really is the smaller board (19 hexes vs 37) — the point of the change.
    expect(CAMPAIGN_SMALL_CELLS).toHaveLength(19);
    expect(CAMPAIGN_CELLS).toHaveLength(37);
    expect(TUTORIAL_BOARD_RADIUS).toBe(2);
  });
  it('raises terrain pressure chapter by chapter, so the late game is not more of the same', () => {
    // 31-70 carry difficulty in the board (there is no bot above 9 there), so chapters I-VII must
    // actually escalate. Measured as mean rocks + gold per chapter: IV is rock-led, V gold-led, VI
    // rock-heavy and gold-light, VII both — different compositions, non-decreasing pressure. The
    // final arc (VIII-X) is held to a different rule (the route test below): pressure was used up
    // by VII, and the arc's difficulty comes from the rivals and from where the stone sits.
    const pressure = CAMPAIGN_CHAPTERS.filter((c) => c.number <= 7).map((chapter) => {
      const total = chapter.levels.reduce((n, l) => n + l.config.board!.rock.length + l.config.board!.gold.length, 0);
      return { chapter: chapter.number, mean: total / chapter.levels.length };
    });
    for (let i = 1; i < pressure.length; i++) {
      expect(
        pressure[i]!.mean,
        `chapter ${pressure[i]!.chapter} (${pressure[i]!.mean.toFixed(1)}) is lighter than chapter ${pressure[i - 1]!.chapter} (${pressure[i - 1]!.mean.toFixed(1)})`,
      ).toBeGreaterThanOrEqual(pressure[i - 1]!.mean);
    }
    // And the extension really is denser than the teaching chapters: 31+ averages more terrain.
    const early = CAMPAIGN_LEVELS.filter((l) => l.number <= 30);
    const late = CAMPAIGN_LEVELS.filter((l) => l.number >= 31 && l.number <= 70);
    const mean = (ls: typeof early) => ls.reduce((n, l) => n + l.config.board!.rock.length + l.config.board!.gold.length, 0) / ls.length;
    expect(mean(late)).toBeGreaterThan(mean(early));
  });
});

describe('campaign levels: the final arc breaks the old spine', () => {
  // Every board 4-70 has the same shortest route between the homes: four steps through the centre
  // (docs/game/CAMPAIGN-71-100.md, A1). The arc exists to change that, so it is pinned here.
  const route = (level: (typeof CAMPAIGN_LEVELS)[number]): number => {
    const b = level.config.board!;
    const rock = new Set(b.rock);
    const open = new Set(b.cells.filter((k) => !rock.has(k)));
    const dist = new Map([[b.homes[0], 0]]);
    const queue = [b.homes[0]];
    while (queue.length) {
      const k = queue.shift()!;
      const [q, r] = k.split(',').map(Number) as [number, number];
      for (const [dq, dr] of [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const) {
        const n = `${q + dq},${r + dr}`;
        if (open.has(n) && !dist.has(n)) {
          dist.set(n, dist.get(k)! + 1);
          queue.push(n);
        }
      }
    }
    return dist.get(b.homes[1])!;
  };

  it('4-70 all share the four-step route (the finding the arc answers)', () => {
    for (const level of CAMPAIGN_LEVELS.filter((l) => l.number >= 4 && l.number <= 70)) expect(route(level), level.id).toBe(4);
  });

  it('71-100: at least half the boards stone the centre, and the route is longer on average', () => {
    const arc = CAMPAIGN_LEVELS.filter((l) => l.number >= 71);
    const stoned = arc.filter((l) => l.config.board!.rock.includes('0,0')).length;
    expect(stoned).toBeGreaterThanOrEqual(15);
    const mean = arc.reduce((n, l) => n + route(l), 0) / arc.length;
    expect(mean).toBeGreaterThan(5);
    // Chapter VIII is the rivers chapter: every one of its boards is longer than four steps.
    for (const level of arc.filter((l) => l.chapter === 8)) expect(route(level), level.id).toBeGreaterThan(4);
  });

  it('no two boards in the whole campaign are identical (rock, gold and map size)', () => {
    // Level 14 shipped identical to lesson 6, and 60 with level 59's exact stone: both fixed
    // 2026-11-12 (the old openings stay verifiable, frozen.ts RETIRED_OPENINGS).
    const seen = new Map<string, string>();
    for (const level of CAMPAIGN_LEVELS) {
      const b = level.config.board!;
      const k = `${level.config.boardRadius}|${[...b.rock].sort().join(' ')}|${[...b.gold].sort().join(' ')}`;
      expect(seen.get(k), `${level.id} repeats ${seen.get(k)}`).toBeUndefined();
      seen.set(k, level.id);
    }
  });

  it('no board 71-100 repeats an earlier board (rock and gold), so the arc is never more of the same', () => {
    const key = (l: (typeof CAMPAIGN_LEVELS)[number]) => `${[...l.config.board!.rock].sort().join(' ')}|${[...l.config.board!.gold].sort().join(' ')}`;
    const seen = new Map<string, string>();
    for (const level of CAMPAIGN_LEVELS) {
      const k = key(level);
      if (level.number >= 71) expect(seen.get(k), `${level.id} repeats ${seen.get(k)}`).toBeUndefined();
      if (!seen.has(k)) seen.set(k, level.id);
    }
  });
});

describe('campaign levels: the validation layer fails loudly and specifically', () => {
  // A product-board (radius 3) level as the base: these checks are about OTHER rules, so the board
  // must not trip the radius/hexagon check first. Level 11 is the first full-hexagon level.
  const base = CAMPAIGN_LEVELS.find((l) => l.number === 11)!;
  const withBoard = (rock: string[], gold: string[] = ['0,0'], homes = [...CAMPAIGN_HOMES] as [string, string]) => ({
    ...base,
    id: 'broken',
    config: { ...base.config, boardRadius: 3, board: { cells: [...CAMPAIGN_CELLS], rock, gold, homes } },
  });

  it('names the level and the problem on an impossible config', () => {
    const bad = { ...base, id: 'bad-seed', seed: 1.5 };
    expect(() => validateLevel(bad)).toThrow(CampaignError);
    expect(() => validateLevel(bad)).toThrow(/campaign level bad-seed/);
  });

  it('rejects a hex that is both rock and gold', () => {
    expect(() => validateLevel(withBoard(['0,1'], ['0,1']))).toThrow(/both rock and gold/);
  });

  it('rejects a rock on a home (the engine refuses it first, and the level is named)', () => {
    expect(() => validateLevel(withBoard([CAMPAIGN_HOMES[0]]))).toThrow(CampaignError);
    expect(() => validateLevel(withBoard([CAMPAIGN_HOMES[0]]))).toThrow(/campaign level broken/);
    expect(() => validateLevel(withBoard([CAMPAIGN_HOMES[0]]))).toThrow(/INVALID_BOARD|is terrain/);
  });

  it('rejects a hex walled off from both homes', () => {
    // Three rocks close every approach to the edge hex 3,0: it is on the board but unreachable.
    expect(() => validateLevel(withBoard(['3,-1', '2,0', '2,1']))).toThrow(/3,0 is walled off/);
  });

  it('rejects a board whose cells do not match its declared radius', () => {
    // A radius-3 cell list on a level declared as the tutorial's radius-2 map: caught up front.
    const bad = {
      ...CAMPAIGN_LEVELS[0]!,
      id: 'wrong-radius',
      config: { ...CAMPAIGN_LEVELS[0]!.config, board: { cells: [...CAMPAIGN_CELLS], rock: [], gold: ['0,0'], homes: [...CAMPAIGN_HOMES] as [string, string] } },
    };
    expect(() => validateLevel(bad)).toThrow(/is not the 2-ring hexagon/);
  });

  it('rejects a board so full of rock that too little is left to play', () => {
    // The tutorial map minus its two homes and the centre, filled with rock: 3 open hexes, far below
    // the small map's floor of 15. The level is refused loudly, and named.
    const rock = CAMPAIGN_SMALL_CELLS.filter((k) => k !== '0,0' && !CAMPAIGN_SMALL_HOMES.includes(k));
    const bad = {
      ...CAMPAIGN_LEVELS[0]!,
      id: 'cramped',
      config: { ...CAMPAIGN_LEVELS[0]!.config, board: { cells: [...CAMPAIGN_SMALL_CELLS], rock: [...rock], gold: ['0,0'], homes: [...CAMPAIGN_SMALL_HOMES] as [string, string] } },
    };
    expect(() => validateLevel(bad)).toThrow(CampaignError);
    expect(() => validateLevel(bad)).toThrow(/campaign level cramped/);
    expect(() => validateLevel(bad)).toThrow(/too cramped to play/);
  });

  it('rejects a level whose config the engine refuses (a bad board)', () => {
    const bad = {
      ...base,
      id: 'engine-refuses',
      config: { ...base.config, board: { cells: [...CAMPAIGN_CELLS], rock: [], gold: [], homes: [CAMPAIGN_HOMES[0], CAMPAIGN_HOMES[0]] as [string, string] } },
    };
    expect(() => validateLevel(bad)).toThrow(/INVALID_BOARD/);
  });

});

describe('campaign levels: reproducible', () => {
  it('the same level id always yields the same seed, terrain, homes and opening hands', () => {
    for (const level of CAMPAIGN_LEVELS) {
      const a = campaignOpening(level);
      const b = campaignOpening(campaignLevelById(level.id)!);
      expect(b.seed).toBe(a.seed);
      expect(b.terrain).toEqual(a.terrain);
      expect(b.board).toEqual(a.board);
      expect(b.hands).toEqual(a.hands);
      expect(b.deck).toEqual(a.deck);
      expect(b.discard).toEqual(a.discard);
      expect(b.startingPlayer).toBe(a.startingPlayer);
      expect(b.turnPlayer).toBe(a.turnPlayer);
      expect(b.config).toEqual(a.config);
    }
  });

  it('every campaign level differs from at least one other level (seeds and boards are not copies)', () => {
    const signatures = new Set(
      CAMPAIGN_LEVELS.map((l) => `${l.seed}|${JSON.stringify(l.config.board!.rock)}|${l.botLevel}`),
    );
    expect(signatures.size).toBe(CAMPAIGN_LEVELS.length);
  });

  it('the opening is on the authored board (homes are the authored homes, rock is rock)', () => {
    const level = CAMPAIGN_LEVELS[6]!; // First Obstacle, two rocks
    const s = campaignOpening(level);
    expect(s.config.board!.rock).toEqual(['-3,0', '-3,1']);
    expect(s.terrain['-3,0']).toBe('rock');
    expect(s.terrain['0,0']).toBe('rich');
    for (const home of CAMPAIGN_HOMES) {
      expect(s.board[home]?.root).toBe(true);
      expect(s.terrain[home]).toBe('normal');
    }
  });
});

describe('campaign progress: the unlock rule', () => {
  it('level 1 is open by default and nothing else is', () => {
    const p = freshProgress();
    expect(p.unlocked).toBe(1);
    expect(currentLevel(p).number).toBe(1);
  });

  it('a win unlocks the next level and marks this one completed; a loss removes nothing', () => {
    const l1 = CAMPAIGN_LEVELS[0]!;
    const l2 = CAMPAIGN_LEVELS[1]!;
    let p = freshProgress();
    p = recordCampaignResult(p, l1, { won: true, score: 7, turns: 12 });
    expect(p.unlocked).toBe(2);
    expect(p.completed).toContain(l1.id);
    expect(currentLevel(p).number).toBe(2);

    // A loss at level 2 changes nothing about progress.
    const afterLoss = recordCampaignResult(p, l2, { won: false, score: 9, turns: 31 });
    expect(afterLoss.unlocked).toBe(2);
    expect(afterLoss.completed).toEqual(p.completed);
    expect(afterLoss.best[l2.id]).toEqual({ won: false, score: 9, turns: 31 });
    // The best result keeps a win over a loss, and the higher score over the lower.
    const back = recordCampaignResult(afterLoss, l2, { won: true, score: 4, turns: 20 });
    expect(back.best[l2.id]!.won).toBe(true);
    expect(back.best[l2.id]!.score).toBe(4);
  });

  it('a completed level stays replayable and does not move the unlock pointer backwards', () => {
    let p = freshProgress();
    p = recordCampaignResult(p, CAMPAIGN_LEVELS[0]!, { won: true, score: 5, turns: 8 });
    p = recordCampaignResult(p, CAMPAIGN_LEVELS[1]!, { won: true, score: 5, turns: 8 });
    p = recordCampaignResult(p, CAMPAIGN_LEVELS[2]!, { won: true, score: 5, turns: 8 });
    // Replay an earlier level and lose: unlocked stays at 4, completed keeps all three.
    const replay = recordCampaignResult(p, CAMPAIGN_LEVELS[0]!, { won: false, score: 1, turns: 30 });
    expect(replay.unlocked).toBe(4);
    expect(replay.completed).toEqual(p.completed);
  });

  it('lists progress after a full campaign run (every chapter built)', () => {
    let p = freshProgress();
    for (const level of CAMPAIGN_LEVELS) p = recordCampaignResult(p, level, { won: true, score: 10, turns: 10 });
    const last = CAMPAIGN_LEVELS.at(-1)!.number;
    expect(p.completed).toHaveLength(CAMPAIGN_LEVELS.length);
    expect(p.unlocked).toBe(last + 1);
    // The campaign as built is finished: Continue sits on the last level.
    expect(currentLevel(p).number).toBe(last);
  });
});

describe('campaign progress: strict order, no skipping', () => {
  // THE RULE (owner, 2026-10-19): every level 1-70 must be won IN ORDER to finish the campaign.
  // Access therefore comes from the COMPLETED LIST, never from a stored counter: a counter can
  // disagree with the record, and that disagreement is exactly how a player could skip ahead.
  const win = (p: CampaignProgress, n: number) =>
    recordCampaignResult(p, CAMPAIGN_LEVELS[n - 1]!, { won: true, score: 10, turns: 10 });

  it('opens exactly one level beyond the completed run, never more', () => {
    let p = freshProgress();
    for (let n = 1; n <= 5; n++) p = win(p, n);
    expect(isUnlocked(p, CAMPAIGN_LEVELS[5]!)).toBe(true);
    expect(isUnlocked(p, CAMPAIGN_LEVELS[6]!)).toBe(false);
    expect(isUnlocked(p, CAMPAIGN_LEVELS[69]!)).toBe(false);
  });

  it('a completed later level does not open the levels after it while an earlier one is missing', () => {
    // The hole this closes: level 4 completed while 3 is not. Before, `unlocked` could say 5 and
    // levels 5+ were playable, which is a skip. Now the gap is the frontier.
    const p: CampaignProgress = {
      version: 1,
      unlocked: 70,
      completed: [CAMPAIGN_LEVELS[0]!.id, CAMPAIGN_LEVELS[1]!.id, CAMPAIGN_LEVELS[3]!.id],
      best: {},
    };
    expect(currentLevel(p).number).toBe(3);
    expect(isUnlocked(p, CAMPAIGN_LEVELS[2]!)).toBe(true);
    expect(isUnlocked(p, CAMPAIGN_LEVELS[3]!)).toBe(false);
    expect(isUnlocked(p, CAMPAIGN_LEVELS[4]!)).toBe(false);
  });

  it('ignores a stored unlocked counter that disagrees with the completed list', () => {
    // A legacy or edited save cannot grant access the record does not support.
    const p = parseProgress(JSON.stringify({ version: 1, unlocked: 70, completed: [CAMPAIGN_LEVELS[0]!.id] }));
    expect(isUnlocked(p, CAMPAIGN_LEVELS[1]!)).toBe(true);
    expect(isUnlocked(p, CAMPAIGN_LEVELS[2]!)).toBe(false);
    expect(currentLevel(p).number).toBe(2);
  });

  it('cannot finish the campaign without every level: a gap leaves it unfinished', () => {
    // Win everything EXCEPT level 40. Even with 69 of 70 done, the campaign is not complete and
    // nothing past the gap opens.
    let p = freshProgress();
    for (let n = 1; n <= 70; n++) if (n !== 40) p = win(p, n);
    expect(p.completed).toHaveLength(69);
    expect(currentLevel(p).number).toBe(40);
    expect(isUnlocked(p, CAMPAIGN_LEVELS[39]!)).toBe(true);
    expect(isUnlocked(p, CAMPAIGN_LEVELS[40]!)).toBe(false);
    // And winning 40 is what finishes it.
    const done = win(p, 40);
    expect(done.completed).toHaveLength(70);
    expect(isUnlocked(done, CAMPAIGN_LEVELS[69]!)).toBe(true);
  });

  it('replaying a completed level never opens anything new', () => {
    // A replay win of level 1 when the frontier is 6 must not move the frontier.
    let p = freshProgress();
    for (let n = 1; n <= 5; n++) p = win(p, n);
    const replay = win(p, 1);
    expect(isUnlocked(replay, CAMPAIGN_LEVELS[5]!)).toBe(true);
    expect(isUnlocked(replay, CAMPAIGN_LEVELS[6]!)).toBe(false);
    expect(replay.unlocked).toBe(6);
  });
});

