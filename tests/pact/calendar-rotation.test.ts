// PACT (docs/PACT.md): the ISO week (pure arithmetic, no clock) and this week's twelve and deal of three.
import { describe, expect, it } from 'vitest';
import { LOOK_ALIKE, PACTS, activePacts, dealOffer, isWeekKey, looksAlike, isoWeek, isoWeekday, isoWeeksInYear, pactById, tableWeights, weekKeyOf, weekTables } from '../../src/pact/index.js';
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

  it('activates up to four of each kind and always rests at least one of each, the same every time', () => {
    const a = activePacts(week);
    for (const k of ['goal', 'end', 'vow'] as const) {
      const pool = PACTS.filter((p) => p.kind === k).length;
      expect(a.filter((p) => p.kind === k), k).toHaveLength(Math.min(4, pool - 1));
    }
    expect(new Set(a.map((p) => p.id)).size).toBe(a.length);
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

  // The owner's rule (2026-12-17): the three on the table look different on the board, so reading
  // the other player's play for Call It pays. Look-alike pairs come from the bots' reader
  // (src/pact/lookalike.ts, made by src/sim/pact-reader-train.ts). GENTLE looks like every goal, so a
  // strict "never two alike" deal would never deal it (nor STRONGHOLD, BASTION, MERCY with the
  // longer list first tried): the deal keeps every pact's share and avoids look-alikes within that.
  const kindsOf = (offer: readonly string[]) => offer.map((id) => pactById(id).kind);
  const alikeIn = (offer: readonly string[]) => offer.filter((x, i) => offer.some((y, j) => i < j && looksAlike(x, y))).length;
  const tablesOf = (w: WeekKey): string[][] => {
    const a = activePacts(w);
    const ids = (k: string) => a.filter((p) => p.kind === k).map((p) => p.id);
    return ids('goal').flatMap((g) => ids('end').flatMap((e) => ids('vow').map((v) => [g, e, v])));
  };

  it('deals one goal, one end pact and one vow from the week, the same way every time', () => {
    for (let w = 1; w <= 52; w += 3) {
      const wk = `2027-W${String(w).padStart(2, '0')}` as WeekKey;
      const active = new Set(activePacts(wk).map((p) => p.id));
      for (let seed = 1; seed <= 60; seed++) {
        const offer = dealOffer(wk, seed);
        expect(kindsOf(offer)).toEqual(['goal', 'end', 'vow']);
        for (const id of offer) expect(active.has(id)).toBe(true);
        expect(dealOffer(wk, seed)).toEqual(offer);
      }
    }
  });

  it('every active pact gets its even share of the week\'s deals, look-alikes or not', () => {
    for (let w = 1; w <= 52; w++) {
      const wk = `2027-W${String(w).padStart(2, '0')}` as WeekKey;
      const tables = weekTables(wk);
      expect(tables.map((t) => t.join()).sort()).toEqual(tablesOf(wk).map((t) => t.join()).sort());
      const weights = tableWeights(tables);
      const total = weights.reduce((x, y) => x + y, 0);
      for (let slot = 0; slot < 3; slot++) {
        const ids = [...new Set(tables.map((t) => t[slot]!))];
        for (const id of ids) {
          const share = tables.reduce((sum, t, i) => sum + (t[slot] === id ? weights[i]! : 0), 0) / total;
          expect(share, `${wk} ${id}`).toBeCloseTo(1 / ids.length, 9);
        }
      }
    }
    // and the seeded draw follows the weights
    const seen = new Map<string, number>();
    for (let seed = 0; seed < 8000; seed++) for (const id of dealOffer(week, seed)) seen.set(id, (seen.get(id) ?? 0) + 1);
    for (const p of activePacts(week)) {
      const even = 8000 / activePacts(week).filter((q) => q.kind === p.kind).length;
      expect(seen.get(p.id)! / even, p.id).toBeGreaterThan(0.9);
      expect(seen.get(p.id)! / even, p.id).toBeLessThan(1.1);
    }
  });

  // pact-0.7 dealt about three tables in four that look different. The owner's pact-0.8 pool
  // (2026-12-18: at least half the goal and end pacts point at the other player) has more pacts
  // that attack, and attacks look alike on the board (src/pact/lookalike.ts): no fair deal now
  // passes 66% (every pact keeping its even share), and this one reaches 65%.
  it('look-alike pacts share a table as rarely as those shares allow: about two deals in three look different', () => {
    let dealt = 0;
    let even = 0;
    for (let w = 1; w <= 52; w++) {
      const tables = weekTables(`2027-W${String(w).padStart(2, '0')}` as WeekKey);
      const weights = tableWeights(tables);
      const total = weights.reduce((x, y) => x + y, 0);
      dealt += tables.reduce((sum, t, i) => sum + (alikeIn(t) === 0 ? weights[i]! : 0), 0) / total / 52;
      even += tables.filter((t) => alikeIn(t) === 0).length / tables.length / 52; // a plain even draw
    }
    expect(dealt).toBeGreaterThan(0.62);
    expect(dealt - even).toBeGreaterThan(0.1);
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
    expect(deals.size).toBeGreaterThan(20);
  });
});
