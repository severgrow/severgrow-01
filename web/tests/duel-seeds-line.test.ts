// THE DUEL RESULT CARD'S SEEDS LINE (owner report, 2026-10-24: "double check if seeds are being
// paid out each game like initially planned - there was some issues with 'seeds pending' or shit
// like that").
//
// Online duels DO pay: `settleOnline` writes one receipt per seat (friend 15/4, queue 30/8,
// draw 6/12 — server/src/seeds/config.ts), and the auditor found it working on production. But the
// finish card said NOTHING, so a 15-Seed win was silent and the player only found the money later
// in the menu wallet. That is the perception bug this file guards.
//
// THE RULE: the card shows what the server REPORTED for this seat, and nothing when it reported
// nothing. It must never derive an amount, because the client cannot know the two things that
// decide it:
//   * a daily cap (`mode_daily_limit`, `opponent_daily_limit`, `global_daily_limit`) pays 0 and
//     writes a 0-value receipt — server/src/seeds/rewards.ts `planSeedReward`;
//   * a resignation or a timeout pays nothing at all, by design (`settleOnline` returns early).
// A guessed "+15" that the wallet never received is worse than silence, so silence is the default.
//
// The report IS carried now: `settleOnline` returns each seat's award, `MatchViewPayload.seeds`
// carries it through the finished view, and `server/tests/duel-seeds-report.test.ts` proves both
// seats get their own figure. The client still reads it as an OPTIONAL field (`MatchDriverSnapshot
// .seeds`, web/src/online/types.ts), because a payload without one means "nothing was paid".
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { duelSeedsMessage, seedReward } from '../src/ui/seed-reveal.js';
import { mainSource } from './helpers/main-source.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const main = mainSource();
const snapshotTypes = read('../src/online/types.ts');
const reveal = read('../src/ui/seed-reveal.ts');

describe('a duel shows the Seeds it actually paid — and nothing it cannot know', () => {
  it('shows NOTHING when the server reported no award (a payload with no field)', () => {
    // The whole point of the guard: absent means no line at all — never a zero, never a guess.
    expect(duelSeedsMessage(null)).toBe('');
    expect(duelSeedsMessage(undefined)).toBe('');
    expect(seedReward(duelSeedsMessage(null))).toEqual({ kind: 'none' });
  });

  it('shows the amount the server reported, as the campaign card does', () => {
    expect(duelSeedsMessage({ awarded: 15, reason: null })).toBe('+15 Seeds');
    expect(duelSeedsMessage({ awarded: 4, reason: null })).toBe('+4 Seeds');
    // It must parse back through the ONE parser the card uses, as a real animated award.
    expect(seedReward(duelSeedsMessage({ awarded: 15, reason: null }))).toEqual({ kind: 'award', amount: 15 });
  });

  it('a cap is a calm notice, never "+0", and a draw that pays nothing stays silent', () => {
    for (const reason of ['mode_daily_limit', 'opponent_daily_limit', 'global_daily_limit']) {
      expect(duelSeedsMessage({ awarded: 0, reason })).toBe('Seed limit reached today');
    }
    // A draw's own denial is not a limit: the house pays nothing for it, so there is nothing to say.
    expect(duelSeedsMessage({ awarded: 0, reason: 'no_draw_reward' })).toBe('');
    expect(duelSeedsMessage({ awarded: 0, reason: null })).toBe('');
  });

  it('never paints a broken number from a junk payload', () => {
    for (const awarded of [Number.NaN, -1, -0.5, Number.POSITIVE_INFINITY]) {
      expect(duelSeedsMessage({ awarded, reason: null }), String(awarded)).toBe('');
    }
    // A fraction is floored, not rounded up: the wallet stores whole Seeds.
    expect(duelSeedsMessage({ awarded: 14.9, reason: null })).toBe('+14 Seeds');
  });
});

describe('the shared Seeds paragraph cannot leak between modes', () => {
  it('the duel branch RESETS the line before it paints its own', () => {
    // `seedRewardMessage` is module-level and shared by offline, campaign, lessons and duels. If the
    // duel branch simply left it alone, the previous offline game's "+15 Seeds" would appear on a
    // duel's card. `clearGoSeeds()` is that reset, and it must come before the paint.
    const fn = main.indexOf('function renderGameOver()');
    const start = main.indexOf('if (isOnlineDuel()) {', fn);
    expect(fn, 'the finish card renderer must exist').toBeGreaterThan(-1);
    expect(start, 'the duel branch must exist').toBeGreaterThan(fn);
    const branch = main.slice(start, main.indexOf('const won = info.title === RESULT.won;', start));
    const reset = branch.indexOf('clearGoSeeds();');
    const assign = branch.indexOf('duelSeedsMessage(');
    const paint = branch.indexOf('paintGoSeeds();');
    expect(reset, 'the duel branch resets the shared paragraph').toBeGreaterThan(-1);
    expect(assign, 'the duel branch assigns its own message').toBeGreaterThan(reset);
    expect(paint, 'the duel branch paints it').toBeGreaterThan(assign);
  });

  it('the amount comes from the server payload, never from the mode or the outcome', () => {
    // A client-side rate table would be a guess: caps and resignations both pay 0. The SERVER's
    // clock is passed alongside (a wrong phone clock must not word the cap's wait).
    expect(main).toMatch(/duelSeedsMessage\(snapshot\.seeds \?\? null, snapshot\.serverNow\)/);
    expect(main).not.toMatch(/SEED_ECONOMY/);
    expect(main).not.toMatch(/friend:\s*\{\s*win:/);
  });

  it('the field is optional, and it is named where the client reads it', () => {
    // The snapshot's optional field, and the shape it carries (awarded plus the denial reason).
    expect(snapshotTypes).toMatch(/seeds\?: SettledSeeds;/);
    expect(reveal).toMatch(/export type SettledSeeds = \{ awarded: number; reason: string \| null \};/);
    // The doc names where the server fills it, so the next agent does not have to rediscover it.
    expect(snapshotTypes).toMatch(/MatchViewPayload/);
    expect(snapshotTypes).toMatch(/settleOnline/);
  });
});

describe('the server rules the client mirrors', () => {
  // OWNER RULE CHANGE (2026-12-01): "pay the winner when the opponent quits". This test used to pin
  // "a resignation and a timeout still pay nothing — if that changes, this fails on purpose", and it
  // did. The decision it asked for: the client keeps showing exactly what the server reports per
  // seat (never a guessed amount), so the winner's card shows the paid win and the quitter's card
  // shows no line. What stays pinned is that the server still treats both reasons as a forfeit:
  // only the winner is settled, and only after real play.
  it('a resignation and a timeout pay only the winner, after real play', () => {
    const service = read('../../server/src/seeds/service.ts');
    const guard = /async settleOnline[\s\S]{0,900}?const seats = /.exec(service)?.[0] ?? '';
    expect(guard).toContain("'resigned'");
    expect(guard).toContain("'timeout'");
    expect(guard).toContain('forfeitPaysFromTurn');
    expect(service).toMatch(/if \(forfeit && match\.result\.winner !== seat\.seat\) continue;/);
  });
});
