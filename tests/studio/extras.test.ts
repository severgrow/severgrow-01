// CONTENT STUDIO — the extras: who finds it, the posting calendar, the runway, the answer clip.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { apply, viewFor } from '../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../src/bots/levels.js';
import type { Moment } from '../../src/studio/moments.js';
import { rebuildMoment } from '../../src/studio/moments.js';
import { TIER_BOTS, addDays, botCheck, postingCalendar, runway, runwayLine } from '../../src/studio/extras.js';
import { acceptPlan, emptyState, planWeek } from '../../src/studio/planner.js';
import { buildAnswerScript, buildScript, wordsOnScreen } from '../../src/studio/script.js';
import { postKit } from '../../src/studio/postkit.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[] };
const puzzles = library.moments.filter((m) => m.kinds.includes('puzzle'));

describe('who finds it', () => {
  it('reports exactly what the game’s own bots play, every time', () => {
    for (const m of puzzles.slice(0, 6)) {
      const check = botCheck(m);
      expect(botCheck(m)).toEqual(check);
      const state = rebuildMoment(m);
      const hard = chooseLevelAction(viewFor(state, 0), TIER_BOTS.hard, botSeed(state.seed, TIER_BOTS.hard, state.turnNumber, state.history?.length ?? 0));
      expect(check.hard).toBe(JSON.stringify(apply(state, hard).board) === JSON.stringify(apply(state, m.key).board));
      if (check.line) expect(check.line).toMatch(/bot misses this one\./);
      if (check.easy && check.medium && check.hard) expect(check.line).toBeNull();
    }
    expect([TIER_BOTS.easy, TIER_BOTS.medium, TIER_BOTS.hard]).toEqual([4, 7, 9]);
  }, 120_000);
});

describe('the posting calendar', () => {
  it('adds days across months, years and leap days', () => {
    expect(addDays('2026-12-02', 0)).toBe('2026-12-02');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });

  it('writes one reminder per clip, with the caption inside', () => {
    const plan = planWeek(library.moments, emptyState(), 7, '2026-12-02');
    const entries = plan.clips.map((clip) => {
      const kit = postKit(buildScript(clip.format, plan.moments.get(clip.id)!, { number: clip.number, hookVariant: clip.hookVariant }));
      return { clip, caption: kit.caption, hashtags: kit.hashtags, link: kit.links.tiktok };
    });
    const ics = postingCalendar(entries, '2026-12-03', 18);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)!.length).toBe(7);
    expect(ics.match(/BEGIN:VALARM/g)!.length).toBe(7);
    expect(ics).toContain('DTSTART:20261203T180000');
    expect(ics).toContain('DTSTART:20261209T180000');
    expect(ics).toContain('SUMMARY:Post p001: Spot the Move');
    expect(ics).toContain('from=tiktok&c=p001');
    for (const line of ics.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75);
  });
});

describe('the runway', () => {
  it('counts what is left and shrinks as clips are made', () => {
    const fresh = runway(library.moments, emptyState());
    expect(fresh.find((r) => r.format === 'spot')!.left).toBe(puzzles.length);
    const plan = planWeek(library.moments, emptyState(), 7, '2026-12-02');
    const after = runway(library.moments, acceptPlan(emptyState(), plan.clips));
    expect(after.find((r) => r.format === 'spot')!.left).toBeLessThan(puzzles.length);
    expect(runwayLine(fresh)).toMatch(/^\d+ unused Spot the Move positions: about \d+ weeks at four a week\./);
    expect(runwayLine([{ format: 'spot', left: 40 }, { format: 'howto', left: 1 }])).toContain('Running low: How to Play in 15 Seconds');
  });
});

describe('the answer clip', () => {
  it('shows the same puzzle’s real answer, short, numbered, with no question', () => {
    const m = puzzles[0]!;
    const s = buildAnswerScript(m, 14);
    expect(s.id).toBe('p014');
    expect(s.answerClip).toBe(true);
    expect(s.hookText).toBe('THE ANSWER.');
    expect(s.countdown.length).toBe(0);
    expect(s.durationMs).toBeGreaterThanOrEqual(8_000);
    // (a little longer since the display says its one line of character before the score: owner, 2026-12-02)
    expect(s.durationMs).toBeLessThanOrEqual(13_500);
    expect(s.voice).not.toBeNull();
    expect(JSON.stringify(s.scenes[0]!.states[1]!.board)).toBe(JSON.stringify(apply(rebuildMoment(m), m.key).board));
    for (let t = 0; t <= s.durationMs; t += 50) expect(wordsOnScreen(s, t)).toBeLessThanOrEqual(6);
    expect(() => buildAnswerScript(library.moments.find((x) => !x.kinds.includes('puzzle'))!, 1)).toThrow();
  });
});
