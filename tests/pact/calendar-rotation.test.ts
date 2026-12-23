// PACT (docs/PACT.md): the ISO week (pure arithmetic, no clock) and the deal of three.
import { describe, expect, it } from 'vitest';
import { LOOK_ALIKE, PACTS, dealOffer, isWeekKey, looksAlike, isoWeek, isoWeekday, isoWeeksInYear, pactById, pactTables, tableWeights, weekKeyOf } from '../../src/pact/index.js';
import type { WeekKey } from '../../src/pact/index.js';

describe('ISO week', () => {
  it('names known days the way the ISO calendar does', () => {
    expect(isoWeekday(2026, 12, 17)).toBe(4); // a Thursday
    expect(weekKeyOf(2026, 12, 17)).toBe('2026-W51');
    expect(weekKeyOf(2026, 1, 1)).toBe('2026-W01'); // 2026 starts on a Thursday
    expect(weekKeyOf(2021, 1, 3)).toBe('2020-W53'); // a Sunday still in the old year's week 53
    expect(weekKeyOf(2024, 12, 30)).toBe('2025-W01'); // a Monday already in the new year's week 1
    expect(weekKeyOf(2027, 1, 1)).toBe('2026-W53');
    expect(weekKeyOf(2028, 2, 29)).toBe('2028-W09');
    expect(isoWeeksInYear(2026)).toBe(53);
    expect(isoWeeksInYear(2025)).toBe(52);
  });

  it('every day of seven years maps to a week that exists, in order, seven days a week', () => {
    // (the test, not the pure code, may use the platform calendar to walk the days and check weekdays)
    const runs: { key: string; days: number }[] = [];
    for (let t = Date.UTC(2024, 0, 1); t <= Date.UTC(2030, 11, 31); t += 86_400_000) {
      const day = new Date(t);
      const [y, m, d] = [day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()];
      expect(isoWeekday(y, m, d)).toBe(((day.getUTCDay() + 6) % 7) + 1);
      const k = weekKeyOf(y, m, d);
      expect(isWeekKey(k)).toBe(true);
      if (runs.at(-1)?.key === k) runs.at(-1)!.days++;
      else runs.push({ key: k, days: 1 });
    }
    // 2024-01-01 is a Monday, so every week from the first is whole (the last may be cut short)
    for (const r of runs.slice(0, -1)) expect(r.days, r.key).toBe(7);
    for (let i = 1; i < runs.length; i++) expect(runs[i]!.key > runs[i - 1]!.key).toBe(true);
  });

  it('refuses things that are not dates', () => {
    expect(() => isoWeek(2026, 13, 1)).toThrow();
    expect(() => isoWeek(2026, 1, 0)).toThrow();
    expect(isWeekKey('2026-W54')).toBe(false);
    expect(isWeekKey('2025-W53')).toBe(false);
    expect(isWeekKey('2026-W5')).toBe(false);
  });
});

describe('the week and the deal', () => {
  const week: WeekKey = '2026-W51';

  // The owner's rule (2026-12-17): the three on the table look different on the board, so reading
  // the other player's play for Call It pays. Look-alike pairs come from the bots' reader
  // (src/pact/lookalike.ts, made by src/sim/pact-reader-train.ts). The deal keeps every pact's share and
  // avoids look-alikes within that. pact-1.0: nine pacts, all of them in every week (nothing rests).
  const kindsOf = (offer: readonly string[]) => offer.map((id) => pactById(id).kind);
  const alikeIn = (offer: readonly string[]) => offer.filter((x, i) => offer.some((y, j) => i < j && looksAlike(x, y))).length;
  const weeks = Array.from({ length: 18 }, (_, i) => `2027-W${String(1 + 3 * i).padStart(2, '0')}` as WeekKey).filter(isWeekKey);

  it('deals one goal, one end pact and one vow, the same way every time', () => {
    for (const wk of weeks) for (let seed = 1; seed <= 60; seed++) {
      const offer = dealOffer(wk, seed);
      expect(kindsOf(offer)).toEqual(['goal', 'end', 'vow']);
      expect(dealOffer(wk, seed)).toEqual(offer);
    }
  });

  it('there are 27 tables, and every pact gets its even share of the deals, look-alikes or not', () => {
    const tables = pactTables();
    expect(new Set(tables.map((t) => t.join())).size).toBe(27);
    const weights = tableWeights(tables);
    const total = weights.reduce((x, y) => x + y, 0);
    for (const p of PACTS) {
      const share = tables.reduce((sum, t, i) => sum + (t.includes(p.id) ? weights[i]! : 0), 0) / total;
      expect(share, p.id).toBeCloseTo(1 / 3, 9);
    }
    // and the seeded draw follows the weights
    const seen = new Map<string, number>();
    for (let seed = 0; seed < 8000; seed++) for (const id of dealOffer(week, seed)) seen.set(id, (seen.get(id) ?? 0) + 1);
    for (const p of PACTS) {
      expect(seen.get(p.id)! / (8000 / 3), p.id).toBeGreaterThan(0.9);
      expect(seen.get(p.id)! / (8000 / 3), p.id).toBeLessThan(1.1);
    }
  });

  // no fair deal (every pact keeping its even share) can avoid every look-alike pair; this one stays
  // clear of them well more often than a plain even draw would
  it('look-alike pacts share a table as rarely as those shares allow', () => {
    const tables = pactTables();
    const weights = tableWeights(tables);
    const total = weights.reduce((x, y) => x + y, 0);
    const dealt = tables.reduce((sum, t, i) => sum + (alikeIn(t) === 0 ? weights[i]! : 0), 0) / total;
    const even = tables.filter((t) => alikeIn(t) === 0).length / tables.length; // a plain even draw
    expect(dealt).toBeGreaterThanOrEqual(even);
    // a lean, not a ban: every one of the 27 tables is still dealt
    for (const [i, t] of tables.entries()) expect(weights[i]! / total, t.join()).toBeGreaterThan(1 / 27 / 8);
  });

  it('the look-alike list names real pacts of different kinds, each pair once, either way round', () => {
    const seen = new Set<string>();
    for (const [a, b] of LOOK_ALIKE) {
      expect(pactById(a).kind).not.toBe(pactById(b).kind);
      const k = [a, b].sort().join('|');
      expect(seen.has(k)).toBe(false);
      seen.add(k);
      expect(looksAlike(a, b)).toBe(true);
      expect(looksAlike(b, a)).toBe(true);
    }
    expect(looksAlike('hearth', 'hearth')).toBe(false);
  });

  it('different matches get different deals', () => {
    const deals = new Set(Array.from({ length: 60 }, (_, i) => dealOffer(week, 1000 + i).join()));
    // of the 27 tables there are (it was "more than 20" of the bigger pool's 60)
    expect(deals.size).toBeGreaterThanOrEqual(18);
  });
});
