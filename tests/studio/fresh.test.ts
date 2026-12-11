// CONTENT STUDIO — new moments on every press.
//
// OWNER, 2026-12-11: "the clips generate the same moments all the time - make it very easy to refresh
// the moments for completely new scenarios". Before this, a press took the best-ranked moments that
// were not KEPT in the plan, so until something was kept every press dealt the same clips.
// The page now remembers what it has SHOWN (a list, oldest first) and the planner deals around it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Moment } from '../../src/studio/moments.js';
import {
  SEEN_CAP, acceptPlan, boardOf, emptyState, freshMomentsFor, markSeen, momentsFor, parseSeen, planWeek, unseenCount, usedMomentIds,
} from '../../src/studio/planner.js';

const library = (JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[] }).moments;
const idsOf = (plan: { clips: { momentIds: string[] }[] }): string[] => plan.clips.flatMap((c) => c.momentIds);

describe('the list of moments already shown', () => {
  it('keeps each moment once, the newest at the end', () => {
    expect(markSeen([], ['a', 'b'])).toEqual(['a', 'b']);
    expect(markSeen(['a', 'b', 'c'], ['a'])).toEqual(['b', 'c', 'a']);
    expect(markSeen(['a', 'b'], ['c', 'c', 'b'])).toEqual(['a', 'c', 'b']);
  });

  it('never grows without end', () => {
    const many = Array.from({ length: SEEN_CAP + 50 }, (_, i) => `m${i}`);
    const kept = markSeen([], many);
    expect(kept.length).toBe(SEEN_CAP);
    expect(kept.at(-1)).toBe(`m${SEEN_CAP + 49}`);
  });

  it('reads a stored list back and drops anything that is not a moment id', () => {
    expect(parseSeen(['a', 7, null, 'b', 'a', '', 'x'.repeat(40), { id: 'c' }])).toEqual(['b', 'a']);
    expect(parseSeen('abc')).toEqual([]);
    expect(parseSeen(null)).toEqual([]);
  });

  it('counts what is left to show', () => {
    expect(unseenCount(library, new Set(), [])).toBe(library.length);
    expect(unseenCount(library, new Set([library[0]!.id]), [library[1]!.id, library[2]!.id, 'gone'])).toBe(library.length - 3);
    // a moment both kept and shown is counted once
    expect(unseenCount(library, new Set([library[0]!.id]), [library[0]!.id])).toBe(library.length - 1);
  });
});

describe('every press deals moments not shown before', () => {
  it('with nothing shown yet, a week is exactly the week it always was', () => {
    const before = planWeek(library, emptyState(), 7, '2026-12-11');
    const now = planWeek(library, emptyState(), 7, '2026-12-11', { seen: [] });
    expect(now.clips).toEqual(before.clips);
    expect(now.recycled).toBe(0);
  });

  it('two presses in a row share no moment, though nothing was kept', () => {
    const state = emptyState();
    let seen: string[] = [];
    const first = planWeek(library, state, 7, '2026-12-11', { seen });
    seen = markSeen(seen, idsOf(first));
    const second = planWeek(library, state, 7, '2026-12-11', { seen });
    expect(second.clips.length).toBe(first.clips.length);
    expect(idsOf(second).filter((id) => idsOf(first).includes(id))).toEqual([]);
    expect(second.recycled).toBe(0);
  });

  it('eight presses of a week show fifty-six different moments; after that only what has run out comes round', () => {
    const state = emptyState();
    let seen: string[] = [];
    const all: string[] = [];
    let recycled = 0;
    for (let press = 0; press < 10; press++) {
      const plan = planWeek(library, state, 7, '2026-12-11', { seen });
      expect(plan.clips.length, `press ${press + 1}`).toBe(7);
      all.push(...idsOf(plan));
      seen = markSeen(seen, idsOf(plan));
      recycled += plan.recycled;
      // the library has eight explainer moments and a week shows one: eight presses repeat nothing
      if (press === 7) expect(new Set(all).size).toBe(56);
    }
    // every repeat is one the plan reported
    expect(new Set(all).size).toBe(all.length - recycled);
    expect(recycled).toBeLessThanOrEqual(2);
  });

  it('a new press also moves to other boards than the press before, where the library has them', () => {
    const state = emptyState();
    const first = planWeek(library, state, 7, '2026-12-11', { seen: [] });
    const boards = new Set([...first.moments.values()].flat().map(boardOf));
    const second = planWeek(library, state, 7, '2026-12-11', { seen: idsOf(first), avoid: boards });
    expect(second.clips.length).toBe(7);
    const again = [...second.moments.values()].flat().map(boardOf).filter((b) => boards.has(b));
    expect(again).toEqual([]);
    // and still no board twice inside the press
    const inside = [...second.moments.values()].flat().map(boardOf);
    expect(new Set(inside).size).toBe(inside.length);
  });

  it('a kept moment never comes back, shown or not', () => {
    const first = planWeek(library, emptyState(), 7, '2026-12-11');
    const state = acceptPlan(emptyState(), first.clips);
    const kept = usedMomentIds(state);
    let seen: string[] = [];
    for (let press = 0; press < 80; press++) {
      const plan = planWeek(library, state, 7, '2026-12-11', { seen });
      expect(idsOf(plan).filter((id) => kept.has(id)), `press ${press + 1}`).toEqual([]);
      seen = markSeen(seen, idsOf(plan));
    }
  });
});

describe('when everything of a kind has been shown', () => {
  // every moment a format can use, in the order one press after another deals them
  const round = (format: Parameters<typeof momentsFor>[0]): string[] => {
    const out: string[] = [];
    let seen: string[] = [];
    for (;;) {
      const pick = freshMomentsFor(format, library, new Set(), seen, 0);
      if (!pick.moments || pick.recycled) return out;
      out.push(pick.moments[0]!.id);
      seen = markSeen(seen, pick.moments.map((m) => m.id));
    }
  };

  it('a format goes through all of its moments before any comes round again', () => {
    for (const format of ['flip', 'comeback', 'blitz', 'spot'] as const) {
      const all = round(format);
      expect(all.length, format).toBeGreaterThan(3);
      expect(new Set(all).size, format).toBe(all.length);
    }
  });

  it('then the one shown longest ago comes round, and the page is told so', () => {
    const all = round('comeback');
    let seen = [...all];
    const again = freshMomentsFor('comeback', library, new Set(), seen, 0);
    expect(again.recycled).toBe(true);
    expect(again.moments![0]!.id).toBe(all[0]);
    seen = markSeen(seen, [all[0]!]);
    const next = freshMomentsFor('comeback', library, new Set(), seen, 0);
    expect(next.recycled).toBe(true);
    expect(next.moments![0]!.id).toBe(all[1]);
  });

  // OWNER CHANGED THE RULE (2026-12-11: "there need to be more of them"): the library is several
  // times what it was, so sixty presses of a week (420 clips) no longer bring anything round. The
  // check that used to end "some had to come round" now says none does; coming round, and saying
  // so, is checked on a library cut down to the size the old one had.
  const presses = (lib: typeof library, count: number): { recycled: number } => {
    const state = emptyState();
    let seen: string[] = [];
    let last: string[] = [];
    let recycled = 0;
    for (let press = 0; press < count; press++) {
      const plan = planWeek(lib, state, 7, '2026-12-11', { seen });
      expect(plan.clips.length, `press ${press + 1}`).toBe(7);
      const ids = idsOf(plan);
      expect(new Set(ids).size, `press ${press + 1}: no moment twice in one press`).toBe(ids.length);
      expect(ids.filter((id) => last.includes(id)), `press ${press + 1}`).toEqual([]);
      recycled += plan.recycled;
      seen = markSeen(seen, ids);
      last = ids;
    }
    return { recycled };
  };

  it('a week never comes back short: sixty presses in a row each deal seven clips, no two neighbours share a moment, and nothing has to come round', () => {
    expect(presses(library, 60).recycled).toBe(0);
  });

  it('a small library still never comes back short: its moments come round, and it is said', () => {
    const small = library.filter((_, i) => i % 6 === 0);
    expect(small.length).toBeLessThan(450);
    expect(presses(small, 60).recycled).toBeGreaterThan(0);
  });

  it('says there is nothing only when nothing fits at all', () => {
    expect(freshMomentsFor('flip', [], new Set(), ['a'], 0)).toEqual({ moments: null, recycled: false });
    const every = new Set(library.map((m) => m.id));
    expect(freshMomentsFor('flip', library, every, [], 0)).toEqual({ moments: null, recycled: false });
  });
});

describe('swapping one clip for another moment', () => {
  it('gives a moment that is not on the page and was not shown', () => {
    const state = emptyState();
    const plan = planWeek(library, state, 7, '2026-12-11');
    const seen = markSeen([], idsOf(plan));
    const clip = plan.clips.find((c) => c.format === 'spot')!;
    const swap = freshMomentsFor('spot', library, usedMomentIds(state), seen, 0, { difficulty: clip.difficulty ?? undefined });
    expect(swap.recycled).toBe(false);
    expect(seen).not.toContain(swap.moments![0]!.id);
  });

  it('a story swaps a lost game for a won one and back', () => {
    let seen: string[] = [];
    const kinds: (string | undefined)[] = [];
    for (let turn = 0; turn < 4; turn++) {
      const pick = freshMomentsFor('story', library, new Set(), seen, 0, { tale: turn });
      kinds.push(pick.moments![0]!.story?.kind);
      seen = markSeen(seen, [pick.moments![0]!.id]);
    }
    const lost = kinds.map((k) => k === 'heartbreak' || k === 'lastWord');
    expect(lost).toEqual([true, false, true, false]);
  });
});
