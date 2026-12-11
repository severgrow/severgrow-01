// CONTENT STUDIO — a different deal on every press, leaning to the most extreme moments.
//
// Owner, 2026-12-11: "it's still doing the same scenarios over and over again on the /content ---
// they should be more exciting, more extreme, and they always should be random, so there need to be
// more of them --- rework".
//
// The planner stays pure: the page hands it a number (the roll of that press), and the same roll
// gives the same answer. Without a roll nothing here changes anything (the command line and every
// older test still get the fixed order).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Moment } from '../../src/studio/moments.js';
import { EXTREME, beatsOf, exciting, extremeOf, measureBeats } from '../../src/studio/excitement.js';
import { FORMATS, fits } from '../../src/studio/script.js';
import type { FormatId } from '../../src/studio/script.js';
import { boardOf, emptyState, formatWeights, freshMomentsFor, markSeen, momentsFor, movesOf, planWeek, roller, weekRotation } from '../../src/studio/planner.js';
import { KIND_FORMAT, LIBRARY_QUOTA, STORY_SHARE, chooseLibrary, perBoardFor, retiredOf } from '../../src/studio/finder.js';
import { MOMENT_KINDS, verifyMoment } from '../../src/studio/moments.js';
import type { MomentKind } from '../../src/studio/moments.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[]; retired?: Moment[]; games: number };
const poolOf = (format: FormatId): Moment[] => library.moments.filter((m) => (format === 'emh' ? m.kinds.includes('puzzle') : fits(format, [m]) === null));
const even = Object.fromEntries(FORMATS.map((f) => [f, 1])) as ReturnType<typeof formatWeights>;
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

describe('how extreme a moment is', () => {
  it('adds up what the clip shows: every point the lead moves, every tile that changes, an ending, a lead turned over', () => {
    for (const m of library.moments.slice(0, 80)) {
      const format: FormatId = m.story ? (movesOf('saga') === m.story.line.length ? 'saga' : 'story') : 'flip';
      let want = 0;
      for (const b of beatsOf(m, format)) want += Math.abs(b.lead) * EXTREME.lead + b.tiles * EXTREME.tiles + (b.ends ? EXTREME.ends : 0) + (b.turnsOver ? EXTREME.turnsOver : 0);
      expect(extremeOf(m, format), m.id).toBeCloseTo(want, 9);
    }
  });

  it('a bigger swing or a bigger flip is more extreme; a comeback from further behind is too', () => {
    const one = library.moments.filter((m) => !m.story && !m.then);
    const big = one.filter((m) => m.metrics.swing >= 14 && m.metrics.changed >= 8);
    const small = one.filter((m) => m.metrics.swing <= 6 && m.metrics.changed <= 4);
    expect(big.length).toBeGreaterThan(0);
    expect(small.length).toBeGreaterThan(0);
    expect(Math.min(...big.map((m) => extremeOf(m, 'flip')))).toBeGreaterThan(Math.max(...small.filter((m) => !m.metrics.wins && !m.metrics.finalTurnWin).map((m) => extremeOf(m, 'flip'))));
    const backs = poolOf('comeback');
    const a = backs[0]!;
    // the same move, filmed as a comeback, counts the hole it climbs out of
    expect(extremeOf(a, 'comeback')).toBeCloseTo(extremeOf(a, 'flip') + (a.metrics.scoreBefore[1] - a.metrics.scoreBefore[0]) * EXTREME.deficit, 9);
  });

  it('a near miss is as extreme as the move the missing card would have made', () => {
    const m = poolOf('close')[0]!;
    expect(extremeOf(m, 'close')).toBeGreaterThan(extremeOf(m, 'spot'));
  });
});

describe('the moves of every saved moment are measured once, when the library is made', () => {
  it('and what is saved is exactly what the engine measures now', () => {
    let saved = 0;
    for (const m of library.moments) {
      if (!m.beats) continue;
      saved++;
      expect(m.beats, m.id).toEqual(measureBeats(m));
    }
    // (the page reads the saved numbers instead of replaying two thousand games on the first press)
    expect(saved).toBe(library.moments.length);
  }, 240_000);
});

describe('a roll: the same number, the same deal', () => {
  it('gives numbers between 0 and 1, the same run for the same seed, another for another', () => {
    const a = roller(7);
    const b = roller(7);
    const c = roller(8);
    const run = (r: () => number): number[] => Array.from({ length: 50 }, r);
    const first = run(a);
    expect(run(b)).toEqual(first);
    expect(run(c)).not.toEqual(first);
    for (const v of first) expect(v >= 0 && v < 1).toBe(true);
    expect(new Set(first).size).toBeGreaterThan(45);
  });
});

describe('one pick, rolled', () => {
  const used = new Set<string>();

  it('is a different moment from press to press, for every format', () => {
    for (const format of FORMATS) {
      const picks = new Set<string>();
      for (let roll = 1; roll <= 60; roll++) picks.add(momentsFor(format, library.moments, used, 0, { rand: roller(roll) })!.map((m) => m.id).join('+'));
      const size = poolOf(format).length;
      // sixty presses show at least twenty different moments (or most of a small pool)
      expect(picks.size, format).toBeGreaterThanOrEqual(Math.min(20, Math.floor(size * 0.4)));
    }
  });

  it('is the same moment for the same roll', () => {
    for (const format of FORMATS) expect(momentsFor(format, library.moments, used, 0, { rand: roller(11) })).toEqual(momentsFor(format, library.moments, used, 0, { rand: roller(11) }));
  });

  it('leans to the extreme: half the picks come from the most extreme quarter, and the mildest still get their turn', () => {
    for (const format of ['flip', 'spot', 'close', 'ab'] as FormatId[]) {
      const pool = poolOf(format).sort((a, b) => extremeOf(b, format) - extremeOf(a, format));
      const cut = extremeOf(pool[Math.floor(pool.length / 4)]!, format);
      const half = extremeOf(pool[Math.floor(pool.length / 2)]!, format);
      const got: number[] = [];
      for (let roll = 1; roll <= 400; roll++) got.push(extremeOf(momentsFor(format, library.moments, used, 0, { rand: roller(roll * 31) })![0]!, format));
      expect(got.filter((v) => v >= cut).length / got.length, format).toBeGreaterThan(0.4);
      expect(mean(got), format).toBeGreaterThan(mean(pool.map((m) => extremeOf(m, format))));
      expect(got.filter((v) => v < half).length, format).toBeGreaterThan(20);
    }
  });

  it('keeps every other rule: never a used moment, only exciting ones when asked, the asked difficulty, another board where there is one', () => {
    const gone = new Set(poolOf('flip').slice(0, 30).map((m) => m.id));
    for (let roll = 1; roll <= 80; roll++) {
      const rand = roller(roll);
      const flip = momentsFor('flip', library.moments, gone, 0, { rand, exciting: true })![0]!;
      expect(gone.has(flip.id)).toBe(false);
      expect(exciting(flip, 'flip')).toBe(true);
      const hard = momentsFor('spot', library.moments, used, 0, { rand, difficulty: 'hard' })![0]!;
      expect(hard.difficulty).toBe('hard');
      const boards = new Set(poolOf('flip').slice(0, 10).map(boardOf));
      expect(boards.has(boardOf(momentsFor('flip', library.moments, used, 0, { rand, boards })![0]!))).toBe(false);
      const three = momentsFor('emh', library.moments, used, 0, { rand })!;
      expect(three.map((m) => m.difficulty)).toEqual(['easy', 'medium', 'hard']);
      expect(new Set(three.map(boardOf)).size).toBe(3);
      const won = momentsFor('spot', library.moments, used, 0, { rand, won: true })![0]!;
      expect(won.metrics.wins || won.metrics.finalTurnWin).toBe(true);
    }
  });

  it('tells both kinds of story: lost games and won ones, about half each', () => {
    for (const format of ['story', 'saga'] as FormatId[]) {
      let lost = 0;
      for (let roll = 1; roll <= 200; roll++) {
        const kind = momentsFor(format, library.moments, used, 0, { rand: roller(roll) })![0]!.story!.kind;
        if (kind === 'heartbreak' || kind === 'lastWord') lost++;
      }
      expect(lost, format).toBeGreaterThan(60);
      expect(lost, format).toBeLessThan(140);
    }
  });

  it('never shows a moment again while another fits, and then the one shown longest ago', () => {
    let seen: string[] = [];
    const pool = poolOf('comeback');
    for (let press = 0; press < pool.length; press++) {
      const pick = freshMomentsFor('comeback', library.moments, used, seen, 0, { rand: roller(press + 1) });
      expect(pick.recycled, `press ${press}`).toBe(false);
      expect(seen.includes(pick.moments![0]!.id), `press ${press}`).toBe(false);
      seen = markSeen(seen, [pick.moments![0]!.id]);
    }
    const round = freshMomentsFor('comeback', library.moments, used, seen, 0, { rand: roller(999) });
    expect(round.recycled).toBe(true);
    expect(round.moments![0]!.id).toBe(seen[0]);
  });

  it('changes nothing when no roll is given', () => {
    for (const format of FORMATS) for (let skip = 0; skip < 4; skip++) expect(momentsFor(format, library.moments, used, skip, {})).toEqual(momentsFor(format, library.moments, used, skip));
  });
});

describe('a week, rolled', () => {
  const formats = (roll: number, n = 7, moves?: 1 | 2 | 3): FormatId[] => weekRotation(n, even, undefined, moves, roller(roll)).map((d) => d.format);

  it('still holds what a week should: two puzzles or more, a flip, a comeback, one explainer, a story', () => {
    for (let roll = 1; roll <= 120; roll++) {
      const week = formats(roll);
      expect(week.length).toBe(7);
      expect(week.filter((f) => f === 'spot').length, `${roll}`).toBeGreaterThanOrEqual(2);
      expect(week.filter((f) => f === 'flip').length, `${roll}`).toBeGreaterThanOrEqual(1);
      expect(week.filter((f) => f === 'comeback').length, `${roll}`).toBeGreaterThanOrEqual(1);
      expect(week.filter((f) => f === 'howto').length, `${roll}`).toBe(1);
      expect(week.filter((f) => f === 'story' || f === 'saga').length, `${roll}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('comes in a different order every time, and one clip of the seven is a wild card', () => {
    const orders = new Set<string>();
    const firsts = new Set<string>();
    const wild = new Set<string>();
    for (let roll = 1; roll <= 120; roll++) {
      const week = formats(roll);
      orders.add(week.join());
      firsts.add(week[0]!);
      // what the week holds beyond two puzzles, a flip, a comeback, the explainer and a story
      const rest = [...week];
      for (const f of ['spot', 'spot', 'flip', 'comeback', 'howto'] as FormatId[]) rest.splice(rest.indexOf(f), 1);
      const tale = rest.findIndex((f) => f === 'story' || f === 'saga');
      rest.splice(tale, 1);
      expect(rest.length).toBe(1);
      wild.add(rest[0]!);
    }
    expect(orders.size).toBeGreaterThan(80);
    expect(firsts.size).toBeGreaterThanOrEqual(5);
    expect(wild.size).toBeGreaterThanOrEqual(5);
    expect(wild.has('howto')).toBe(false);
  });

  it('never puts the same format twice running', () => {
    for (let roll = 1; roll <= 120; roll++) {
      for (const n of [7, 10, 14]) {
        const week = formats(roll, n);
        for (let i = 1; i < week.length; i++) expect(week[i] === week[i - 1], `${roll}: ${week.join(' ')}`).toBe(false);
      }
    }
  });

  it('mixes puzzle difficulty, and keeps a week of one-, two- or three-move clips what it was', () => {
    for (let roll = 1; roll <= 40; roll++) {
      const spots = weekRotation(10, even, undefined, undefined, roller(roll)).filter((d) => d.format === 'spot').map((d) => d.difficulty);
      expect(new Set(spots).size, `${roll}`).toBeGreaterThanOrEqual(Math.min(3, spots.length));
      expect(new Set(formats(roll, 7, 2))).toEqual(new Set(['story']));
      expect(new Set(formats(roll, 7, 3))).toEqual(new Set(['saga']));
      for (const f of formats(roll, 9, 1)) expect(movesOf(f)).toBe(1);
    }
  });

  it('is the same week for the same roll, and the fixed week when there is none', () => {
    expect(formats(5)).toEqual(formats(5));
    expect(weekRotation(7, even).map((d) => d.format)).toEqual(['spot', 'flip', 'spot', 'comeback', 'spot', 'howto', 'story']);
  });
});

describe('Generate, pressed again and again', () => {
  it('deals other moments every time: two presses in a row share nothing, and thirty presses never repeat one', () => {
    let seen: string[] = [];
    const all = new Set<string>();
    let total = 0;
    const orders = new Set<string>();
    for (let press = 1; press <= 30; press++) {
      const plan = planWeek(library.moments, emptyState(), 7, '2026-12-11', { exciting: true, seen, roll: press * 7919 });
      expect(plan.clips.length, `press ${press}: ${plan.skipped.join(' ')}`).toBe(7);
      expect(plan.recycled, `press ${press}`).toBe(0);
      const ids = plan.clips.flatMap((c) => c.momentIds);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) {
        expect(all.has(id), `press ${press} shows ${id} again`).toBe(false);
        all.add(id);
      }
      total += ids.length;
      // no board twice in one press
      const boards = ids.map((id) => boardOf(library.moments.find((m) => m.id === id)!));
      expect(new Set(boards).size, `press ${press}`).toBe(boards.length);
      for (const clip of plan.clips) for (const m of plan.moments.get(clip.id)!) expect(exciting(m, clip.format), `${clip.id}`).toBe(true);
      orders.add(plan.clips.map((c) => c.format).join());
      seen = markSeen(seen, ids);
    }
    expect(all.size).toBe(total);
    expect(orders.size).toBeGreaterThan(20);
  }, 120_000);

  it('is the same deal for the same roll, and another deal for another', () => {
    const deal = (roll: number): string => planWeek(library.moments, emptyState(), 7, '2026-12-11', { roll }).clips.map((c) => `${c.format}:${c.momentIds.join('+')}`).join(' ');
    expect(deal(42)).toBe(deal(42));
    const deals = new Set(Array.from({ length: 25 }, (_, i) => deal(i + 1)));
    expect(deals.size).toBe(25);
  });

  it('is what it always was when no roll is given', () => {
    const a = planWeek(library.moments, emptyState(), 7, '2026-12-11');
    expect(a.clips.map((c) => c.format)).toEqual(['spot', 'flip', 'spot', 'comeback', 'spot', 'howto', 'story']);
    expect(planWeek(library.moments, emptyState(), 7, '2026-12-11').clips).toEqual(a.clips);
  });
});

describe('what the library keeps of everything the games held', () => {
  const none = Object.fromEntries(MOMENT_KINDS.map((k) => [k, 0])) as Record<MomentKind, number>;

  it('is the most extreme end of each kind, exciting ones first', () => {
    for (const kind of ['fullFlip', 'blast', 'nearMiss', 'comeback'] as MomentKind[]) {
      const format = KIND_FORMAT[kind];
      const pool = library.moments.filter((m) => m.kinds.includes(kind));
      const want = Math.min(12, Math.floor(pool.length / 4));
      const kept = chooseLibrary(library.moments, { ...none, [kind]: want });
      expect(kept.length, kind).toBe(want);
      const lively = pool.filter((m) => exciting(m, format)).length;
      // exciting ones first: nothing weaker is kept while enough exciting ones are there
      if (lively >= want * 3) for (const m of kept) expect(exciting(m, format), `${kind} ${m.id}`).toBe(true);
      // and they are the extreme end: the mildest kept is more extreme than the pool's middle
      const middle = pool.map((m) => extremeOf(m, format)).sort((a, b) => a - b)[Math.floor(pool.length / 2)]!;
      expect(Math.min(...kept.map((m) => extremeOf(m, format))), kind).toBeGreaterThanOrEqual(middle);
    }
  });

  it('never lets one board take over a kind: a twelfth of its share at most, four where the share is small', () => {
    expect(perBoardFor(12)).toBe(4);
    expect(perBoardFor(240)).toBe(20);
    const kept = chooseLibrary(library.moments, { ...none, bloom: 60 });
    const perBoard = new Map<string, number>();
    for (const m of kept) perBoard.set(boardOf(m), (perBoard.get(boardOf(m)) ?? 0) + 1);
    expect(Math.max(...perBoard.values())).toBeLessThanOrEqual(perBoardFor(60));
    expect(perBoard.size).toBeGreaterThanOrEqual(12);
  });

  it('spreads puzzles over easy, medium and hard, and stories over their four kinds by their shares', () => {
    const kept = chooseLibrary(library.moments, { ...none, puzzle: 30, story: 31 });
    for (const d of ['easy', 'medium', 'hard']) expect(kept.filter((m) => m.kinds.includes('puzzle') && m.difficulty === d).length, d).toBe(10);
    // 31 stories are a tenth of the whole share: 12 + 3 + 12 + 4 (the two lost endings are rare)
    expect(STORY_SHARE).toEqual({ strikeBack: 120, heartbreak: 30, rally: 120, lastWord: 40 });
    for (const k of ['strikeBack', 'heartbreak', 'rally', 'lastWord'] as const) expect(kept.filter((m) => m.story?.kind === k).length, k).toBe(STORY_SHARE[k] / 10);
  });

  it('sets apart the moments of the library before that were not chosen again: they are retired, not dealt', () => {
    const before = [...library.moments.slice(0, 10), ...library.moments.slice(-15)];
    const chosen = chooseLibrary(library.moments, { ...none, bomb: 5 });
    const retired = retiredOf(before, chosen);
    // each moment of the library before is in exactly one of the two
    for (const m of before) expect(chosen.some((k) => k.id === m.id) !== retired.some((k) => k.id === m.id), m.id).toBe(true);
    expect(retired.every((m) => before.includes(m))).toBe(true);
    expect(new Set(retired.map((m) => m.id)).size).toBe(retired.length);
    // and choosing never depends on what was there before
    expect(chooseLibrary(library.moments, { ...none, bomb: 5 }).map((m) => m.id)).toEqual(chosen.map((m) => m.id));
  });

  it('a plan saved before 2026-12-11 still finds its moments: each is dealt or retired in the saved file, never both, never lost', () => {
    // the first three and the last three of the library of 341, a puzzle from its mild end and a lost story
    const old = ['s7662435d', 's7a5b9fbe', 's028a0cb0', 'm58a2cd4a', 'm08a112e4', 'm746b6ee8', 'm75192508', 'sd8299324'];
    const retired = library.retired ?? [];
    for (const id of old) expect(Number(library.moments.some((m) => m.id === id)) + Number(retired.some((m) => m.id === id)), id).toBe(1);
    // the retired are real moments too, and they are apart: no pick can reach them
    expect(retired.length).toBeGreaterThan(0);
    for (const m of retired) {
      expect(verifyMoment(m), m.id).toEqual({ ok: true, reason: 'ok' });
      expect(library.moments.some((k) => k.id === m.id), m.id).toBe(false);
    }
    const dealt = new Set<string>();
    for (let press = 0; press < 40; press++) for (const ms of planWeek(library.moments, emptyState(), 7, '2026-12-11', { roll: press }).moments.values()) for (const m of ms) dealt.add(m.id);
    for (const m of retired) expect(dealt.has(m.id), m.id).toBe(false);
  });

  it('asks for several times what it used to (341 moments in all before 2026-12-11)', () => {
    expect(Object.values(LIBRARY_QUOTA).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(1800);
  });
});

describe('the library is big enough to keep that up', () => {
  it('holds well over a thousand moments from thousands of games, and every format has plenty of exciting ones', () => {
    expect(library.moments.length).toBeGreaterThanOrEqual(1400);
    expect(library.games).toBeGreaterThanOrEqual(9000);
    // (before 2026-12-11: spot 168, flip 182, comeback 28, emh 168, ab 161, blitz 120, howto 4, close 30, story 18, saga 11)
    const floor: Record<FormatId, number> = { spot: 450, flip: 700, comeback: 100, emh: 450, ab: 450, blitz: 300, howto: 150, close: 140, story: 140, saga: 150 };
    for (const f of FORMATS) expect(poolOf(f).filter((m) => exciting(m, f)).length, f).toBeGreaterThanOrEqual(floor[f]);
  });

  it('is more extreme than the library before, format by format (the same measure on both)', () => {
    // `extremeOf` averaged over the exciting moments each format could use in the library of 341
    // (2026-12-03), measured by this same code before that library was replaced
    const before: Record<FormatId, number> = { spot: 34.1, flip: 37.45, comeback: 46.64, emh: 34.1, ab: 34.38, blitz: 32.77, howto: 35.25, close: 57.47, story: 70.39, saga: 102.91 };
    const now = (f: FormatId): number => mean(poolOf(f).filter((m) => exciting(m, f)).map((m) => extremeOf(m, f)));
    for (const f of FORMATS) expect(now(f), f).toBeGreaterThan(before[f]);
    // by a real margin where it shows most: puzzles, flips, comebacks, the explainer and the stories
    for (const f of ['spot', 'flip', 'comeback', 'howto', 'story'] as FormatId[]) expect(now(f) / before[f], f).toBeGreaterThanOrEqual(1.15);
    // in the game's own terms: a flip changes more tiles, a comeback starts from further behind
    expect(mean(poolOf('flip').map((m) => m.metrics.changed))).toBeGreaterThanOrEqual(8); // it was 6.4
    expect(mean(poolOf('flip').map((m) => m.metrics.swing))).toBeGreaterThanOrEqual(14); // it was 11.8
    expect(mean(poolOf('comeback').map((m) => m.metrics.scoreBefore[1] - m.metrics.scoreBefore[0]))).toBeGreaterThanOrEqual(6.5); // it was 5.25
  });

  it('deals it that way: a hundred and fifty rolled presses in a row are more extreme than the fixed order was over thirty', () => {
    // (the fixed order on the library of 341, thirty presses, by which time 40 of its clips had come round again)
    const before: Partial<Record<FormatId, number>> = { spot: 37.9, flip: 49, comeback: 48.7, howto: 35.5, story: 68.4 };
    const dealt = new Map<FormatId, number[]>();
    let seen: string[] = [];
    let firstRound = 0;
    for (let press = 1; press <= 150; press++) {
      const plan = planWeek(library.moments, emptyState(), 7, '2026-12-11', { seen, exciting: true, roll: 1000 + press * 7919 });
      if (plan.recycled && !firstRound) firstRound = press;
      for (const c of plan.clips) for (const m of plan.moments.get(c.id)!) dealt.set(c.format, [...(dealt.get(c.format) ?? []), extremeOf(m, c.format)]);
      seen = markSeen(seen, plan.clips.flatMap((c) => plan.moments.get(c.id)!.map((m) => m.id)));
    }
    for (const [f, was] of Object.entries(before) as [FormatId, number][]) expect(mean(dealt.get(f)!), f).toBeGreaterThan(was * 1.05);
    // and nothing came round for eighty presses (it used to on the fifth); the comebacks are the
    // first to run out, a little over a hundred of them at more than one a press
    expect(firstRound === 0 || firstRound > 80).toBe(true);
  });
});
