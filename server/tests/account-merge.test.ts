// GUEST → EXISTING ACCOUNT: KEEP THE BEST OF BOTH (owner decision, 2026-11-18, accounts pass).
// The pure rules the merge transaction applies; the transaction itself is checked on real Postgres
// in account-merge-postgres.integration.test.ts.
import { describe, expect, it } from 'vitest';
import { betterBest, mergeBlitzStreak, mergePracticeStreak, unionCampaignProgress, seedsCarriedByMerge } from '../src/accounts/merge-rules.js';

describe('campaign progress from both', () => {
  it('every cleared level from either, and the better result per level', () => {
    const account = { completed: ['c1-01', 'c1-02', 'c1-03'], best: { 'c1-02': { won: true, score: 20, turns: 14 }, 'c1-03': { won: false, score: 9, turns: 30 } } };
    const guest = { completed: ['c1-01', 'c1-04'], best: { 'c1-02': { won: true, score: 25, turns: 18 }, 'c1-03': { won: true, score: 5, turns: 40 }, 'c1-04': { won: true, score: 11, turns: 12 } } };
    const merged = unionCampaignProgress(account, guest);
    expect(merged.completed).toEqual(['c1-01', 'c1-02', 'c1-03', 'c1-04']);
    expect(merged.best['c1-02']).toEqual({ won: true, score: 25, turns: 18 }); // higher score
    expect(merged.best['c1-03']).toEqual({ won: true, score: 5, turns: 40 }); // a win beats a loss
    expect(merged.best['c1-04']).toEqual({ won: true, score: 11, turns: 12 }); // only the guest had it
  });

  it('is the same in either order, and merging twice changes nothing', () => {
    const a = { completed: ['c1-01'], best: { 'c1-01': { won: true, score: 7, turns: 9 } } };
    const b = { completed: ['c2-11'], best: { 'c1-01': { won: true, score: 7, turns: 8 } } };
    expect(unionCampaignProgress(a, b)).toEqual(unionCampaignProgress(b, a));
    const once = unionCampaignProgress(a, b);
    expect(unionCampaignProgress(once, b)).toEqual(once);
  });

  it('on an equal score the shorter win is better', () => {
    expect(betterBest({ won: true, score: 10, turns: 20 }, { won: true, score: 10, turns: 15 })).toEqual({ won: true, score: 10, turns: 15 });
  });
});

describe('streaks from both', () => {
  it('practice: the higher best, and the account\'s current streak', () => {
    expect(mergePracticeStreak({ current: 2, best: 4 }, { current: 6, best: 9 })).toEqual({ current: 2, best: 9 });
    expect(mergePracticeStreak({ current: 3, best: 8 }, { current: 1, best: 2 })).toEqual({ current: 3, best: 8 });
  });

  it('practice: a key only the guest played takes the guest\'s numbers', () => {
    expect(mergePracticeStreak(null, { current: 2, best: 5 })).toEqual({ current: 2, best: 5 });
  });

  it('online Blitz: the higher best; the account keeps its own current streak', () => {
    expect(mergeBlitzStreak({ current: 1, best: 3 }, { current: 4, best: 7 })).toEqual({ current: 1, best: 7 });
    expect(mergeBlitzStreak(null, { current: 4, best: 7 })).toEqual({ current: 0, best: 7 });
  });
});

// OWNER DECISION 2026-12-01 ("close the Seeds farming hole"): the guest's Seeds are still added, but
// never Seeds the account was already paid for, and Seeds from repeatable play only up to one day's cap.
describe('the Seeds a merged guest brings (seedsCarriedByMerge)', () => {
  const base = { balance: 0, duplicatePaid: 0, repeatablePaid: 0, repeatableMergedToday: 0, dailyRepeatableCap: 1200 };

  it('an honest guest brings everything', () => {
    expect(seedsCarriedByMerge({ ...base, balance: 340, repeatablePaid: 140 })).toEqual({ carried: 340, withheld: 0, repeatable: 140 });
  });

  it('Seeds for a reward the account already holds are not brought twice', () => {
    expect(seedsCarriedByMerge({ ...base, balance: 300, duplicatePaid: 200 })).toEqual({ carried: 100, withheld: 200, repeatable: 0 });
  });

  it('a guest whose every reward the account already has brings nothing', () => {
    expect(seedsCarriedByMerge({ ...base, balance: 8000, duplicatePaid: 8000 })).toEqual({ carried: 0, withheld: 8000, repeatable: 0 });
  });

  it('repeatable Seeds are brought only up to what is left of the day\'s cap across ALL merges', () => {
    expect(seedsCarriedByMerge({ ...base, balance: 1000, repeatablePaid: 1000 })).toEqual({ carried: 1000, withheld: 0, repeatable: 1000 });
    expect(seedsCarriedByMerge({ ...base, balance: 1000, repeatablePaid: 1000, repeatableMergedToday: 1000 }))
      .toEqual({ carried: 200, withheld: 800, repeatable: 200 });
    expect(seedsCarriedByMerge({ ...base, balance: 1000, repeatablePaid: 1000, repeatableMergedToday: 1200 }))
      .toEqual({ carried: 0, withheld: 1000, repeatable: 0 });
  });

  it('one-time Seeds are untouched by the repeatable cap', () => {
    expect(seedsCarriedByMerge({ ...base, balance: 1500, repeatablePaid: 1300 })).toEqual({ carried: 1400, withheld: 100, repeatable: 1200 });
  });

  it('never withholds more than the guest has, and never carries a negative or broken amount', () => {
    expect(seedsCarriedByMerge({ ...base, balance: 50, duplicatePaid: 400 })).toEqual({ carried: 0, withheld: 50, repeatable: 0 });
    expect(seedsCarriedByMerge({ ...base, balance: 0, duplicatePaid: 10 })).toEqual({ carried: 0, withheld: 0, repeatable: 0 });
    expect(seedsCarriedByMerge({ ...base, balance: 100, repeatablePaid: 300, dailyRepeatableCap: 1200 })).toEqual({ carried: 100, withheld: 0, repeatable: 100 });
  });
});
