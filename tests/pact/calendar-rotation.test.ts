// PACT (docs/PACT.md): the ISO week (pure arithmetic, no clock) and this week's twelve and deal of three.
import { describe, expect, it } from 'vitest';
import { PACTS, activePacts, dealOffer, isWeekKey, isoWeek, isoWeekday, isoWeeksInYear, pactById, weekKeyOf } from '../../src/pact/index.js';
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

  it('activates twelve: four goals, four end pacts, four vows, the same every time', () => {
    const a = activePacts(week);
    expect(a).toHaveLength(12);
    expect(a.filter((p) => p.kind === 'goal')).toHaveLength(4);
    expect(a.filter((p) => p.kind === 'end')).toHaveLength(4);
    expect(a.filter((p) => p.kind === 'vow')).toHaveLength(4);
    expect(new Set(a.map((p) => p.id)).size).toBe(12);
    expect(activePacts(week).map((p) => p.id)).toEqual(a.map((p) => p.id));
  });

  it('rotates: across a year every pact rests some weeks and plays some weeks', () => {
    const seen = new Map<string, number>();
    for (let w = 1; w <= 52; w++) for (const p of activePacts(`2027-W${String(w).padStart(2, '0')}` as WeekKey)) seen.set(p.id, (seen.get(p.id) ?? 0) + 1);
    for (const p of PACTS) {
      expect(seen.get(p.id) ?? 0, p.id).toBeGreaterThan(5);
      expect(seen.get(p.id) ?? 0, p.id).toBeLessThan(52);
    }
  });

  it('deals one goal, one end pact and one vow from the week, at least two wanting something in common', () => {
    const active = new Set(activePacts(week).map((p) => p.id));
    for (let seed = 1; seed <= 300; seed++) {
      const offer = dealOffer(week, seed);
      expect(offer.map((id) => pactById(id).kind)).toEqual(['goal', 'end', 'vow']);
      for (const id of offer) expect(active.has(id)).toBe(true);
      const [a, b, c] = offer.map(pactById);
      const share = (x: typeof a, y: typeof a) => x!.tags.some((t) => y!.tags.includes(t));
      expect(share(a, b) || share(a, c) || share(b, c)).toBe(true);
      expect(dealOffer(week, seed)).toEqual(offer);
    }
  });

  it('different matches get different deals', () => {
    const deals = new Set(Array.from({ length: 60 }, (_, i) => dealOffer(week, 1000 + i).join()));
    expect(deals.size).toBeGreaterThan(20);
  });
});
