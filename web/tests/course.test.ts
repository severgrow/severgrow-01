// THE SHORT COURSE (owner, 2026-12-27): three games instead of ten lessons. A player who only follows the
// light must meet each idea in order, win each game, and read far less than the ten lessons ask for.
import { describe, expect, it } from 'vitest';
import { apply, coordKey, legalActions, viewFor } from '../../src/engine/index.js';
import type { Action, State } from '../../src/engine/index.js';
import { CAMPAIGN_LEVELS } from '../../src/campaign/index.js';
import { campaignOpening } from '../../src/campaign/play.js';
import { COURSE, COURSE_GAMES } from '../src/lessons/course.js';
import { FINAL_LESSON, finalLessonOpening } from '../src/lessons/final.js';
import {
  LESSONS, goalDone, goalReachable, graduates, lessonAllows, lessonBeat, lessonFor, lessonLocked, lessonOpening,
  suggestMove, teachingLessons, tutorialLessonFor,
} from '../src/lessons/lessons.js';
import type { BeatCtx, Lesson } from '../src/lessons/lessons.js';
import { lessonOpponentAction } from '../src/lessons/opponent.js';
import { firstOf, firstsKnown, freshMastery, decodeMastery, recordAction, recordFirst } from '../src/lessons/mastery.js';
import type { FirstId } from '../src/lessons/mastery.js';
import { tapAnswer } from '../src/lessons/answer.js';
import { SHORT_COURSE_LIVE, shortCourseOnRoute } from '../src/test-route.js';

type Told = { id: string; line: string; turn: number };
const turnsOf = (s: State) => (s.history ?? []).filter((e) => e.t === 'Discard' && e.player === 0).length;

/** Follow the light to the end; where it is silent, end the turn, or throw the lowest card. */
const follow = (lesson: Lesson, firsts: ReadonlySet<FirstId> = new Set()): { end: State; told: Told[]; taps: number; moves: string[] } => {
  let s = lessonOpening(lesson);
  const known = new Set(firsts);
  const ctx = { card: null as number | null, placing: null as BeatCtx['placing'], throwPending: null as number | null, seen: new Set<string>(), powerSeen: new Set<never>(), firsts: known };
  const told: Told[] = [];
  const moves: string[] = [];
  let taps = 0;
  const go = (a: Action) => {
    if (s.actor === 0) moves.push(`${turnsOf(s) + 1}:${a.t}${a.t === 'Sprout' ? ` ${coordKey(a.coord)}` : ''}`);
    s = apply(s, a); ctx.card = null; ctx.placing = null; ctx.throwPending = null;
  };
  for (let i = 0; i < 1500 && s.phase !== 'GAME_OVER'; i++) {
    if (s.actor !== 0) { go(lessonOpponentAction(lesson, s)); continue; }
    const beat = lessonBeat(lesson, s, ctx);
    taps++;
    if (beat?.explain) {
      told.push({ id: beat.id, line: beat.line ?? '', turn: turnsOf(s) + 1 });
      ctx.seen.add(beat.id);
      const first = firstOf(beat.id);
      if (first) known.add(first);
      continue;
    }
    const legal = legalActions(viewFor(s, 0));
    const move = suggestMove(lesson, s) ?? legal.find((a) => a.t === 'EndAct') ?? legal[0]!;
    if (!beat) { go(move); continue; }
    const lit = beat.lit;
    if (lit.t === 'card' && s.phase === 'ACT' && ctx.card !== lit.id) { ctx.card = lit.id; continue; }
    if (lit.t === 'card') { ctx.throwPending = lit.id; continue; }
    if (lit.t === 'bloom') { ctx.placing = move.t === 'MegaBomb' ? 'blast' : 'bloom'; continue; }
    if (lit.t === 'hex') expect(tapAnswer(s, ctx.card, { t: 'hex', key: lit.key }, lit, lessonLocked(lesson, s), ctx.placing !== null), beat.id).toBeNull();
    go(ctx.throwPending !== null ? { t: 'Discard', card: ctx.throwPending } : move);
  }
  return { end: s, told, taps, moves };
};

const game = (n: number) => COURSE.find((l) => l.level === n)!;

describe('the switch', () => {
  it('is on /test only, and the ten lessons are untouched everywhere else', () => {
    expect(SHORT_COURSE_LIVE).toBe(false);
    expect(shortCourseOnRoute('/test/')).toBe(true);
    expect(shortCourseOnRoute('/')).toBe(false);
    expect(lessonFor(1, false)).toBe(LESSONS[0]);
    expect(lessonFor(1, true)).toBe(COURSE[0]);
    expect(tutorialLessonFor(5)?.goals).toEqual([{ t: 'bloom' }]);
    expect(teachingLessons(true).map((l) => l.level)).toEqual([1, 2, 3]);
    expect(teachingLessons(false)).toHaveLength(10);
  });
  it('covers levels 1-10 with its own lesson versions, so an old half-played lesson never resumes into it', () => {
    expect(COURSE.map((l) => l.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const l of COURSE) expect(LESSONS.some((o) => o.level === l.level && o.version === l.version)).toBe(false);
    expect(COURSE.filter(graduates).map((l) => l.level)).toEqual([COURSE_GAMES]);
    expect(LESSONS.filter(graduates).map((l) => l.level)).toEqual([10]);
  });
});

describe('game 1: Draw, Grow, Throw, take, surround', () => {
  it('ends in a knock-out in five turns or fewer, with a take and a withering on the way', () => {
    const { end, told } = follow(game(1));
    expect(end.result?.winner).toBe(0);
    expect(end.result?.reason).toBe('strangle');
    expect(turnsOf(end) + 1).toBeLessThanOrEqual(5);
    for (const g of game(1).goals) expect(goalDone(g, end), g.t).toBe(true);
    expect(told.map((t) => t.id)).toContain('1:withered');
  });
  it('says at most one new thing at a time, and nine sentences in all', () => {
    const { told } = follow(game(1));
    expect(told.length).toBeLessThanOrEqual(9);
    expect(told.filter((t) => t.turn === 1).length).toBeLessThanOrEqual(5);
    expect(new Set(told.map((t) => t.line)).size).toBe(told.length);
  });
  it('never mentions a power, a rock or gold', () => {
    const { told } = follow(game(1));
    expect(told.map((t) => t.line).join(' ')).not.toMatch(/Bloom|Bomb|Blast|rock|[Gg]old/);
    const s = lessonOpening(game(1));
    expect(s.config.boardRadius).toBe(2);
    expect(Object.values(s.terrain)).not.toContain('rock');
    expect(Object.values(s.terrain)).not.toContain('gold');
  });
});

describe('game 2: gold, a Bloom, a Bomb, a win on points', () => {
  it('gives one new thing a turn, in order, on the full board', () => {
    const { end, told, moves } = follow(game(2));
    expect(lessonOpening(game(2)).config.boardRadius).toBe(3);
    expect(moves).toContain('1:Sprout 0,0');
    expect(moves).toContain('2:Bloom');
    expect(moves).toContain('3:PlayFruit');
    expect(end.result?.winner).toBe(0);
    expect(end.result?.reason).toBe('deck_exhaustion');
    expect(turnsOf(end)).toBeLessThanOrEqual(6);
    for (const g of game(2).goals) expect(goalDone(g, end), g.t).toBe(true);
    expect(told.length).toBeLessThanOrEqual(7);
  });
  it('the Blast waits for a real game', () => {
    expect(lessonAllows(game(2), { t: 'MegaBomb', cards: [1, 2], target: { q: 0, r: 0 } })).toBe(false);
    expect(lessonAllows(game(3), { t: 'MegaBomb', cards: [1, 2], target: { q: 0, r: 0 } })).toBe(true);
  });
});

describe('game 3: a real match', () => {
  it('is a normal shuffle on the open board against the gentlest bot; you start', () => {
    const s = lessonOpening(game(3));
    expect(s.config.boardRadius).toBe(3);
    expect(s.actor).toBe(0);
    expect(game(3).opponent).toEqual({ bot: 1 });
    expect(s.hands[0]).toHaveLength(7);
  });
  it('a Bloom is there within two turns, and following the light wins', () => {
    const { end, moves } = follow(game(3));
    expect(end.result?.winner).toBe(0);
    expect(moves.some((m) => /^[12]:Bloom/.test(m))).toBe(true);
  });
});

describe('no course game can get stuck', () => {
  const rng = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (const n of [1, 2, 3]) {
    it(`game ${n} always finishes, whatever is played`, { timeout: 120_000 }, () => {
      for (let i = 1; i <= 15; i++) {
        const rand = rng(i * 77 + n);
        let s = lessonOpening(game(n));
        for (let k = 0; k < 900 && s.phase !== 'GAME_OVER'; k++) {
          expect(goalReachable(game(n), s)).toBe(true);
          const legal = legalActions(viewFor(s, 0));
          s = apply(s, s.actor === 0 ? legal[Math.floor(rand() * legal.length)]! : lessonOpponentAction(game(n), s));
        }
        expect(s.phase).toBe('GAME_OVER');
      }
    });
  }
});

describe('levels 4-10 are ordinary games', () => {
  it("each plays its own campaign board, deal and bot; level 10 stays the match the server pays for", () => {
    for (const l of COURSE.filter((x) => x.level > COURSE_GAMES)) {
      const campaign = CAMPAIGN_LEVELS.find((c) => c.number === l.level)!;
      expect(lessonOpening(l)).toEqual(l.level === 10 ? finalLessonOpening() : campaignOpening(campaign));
      expect(l.opponent).toEqual({ bot: l.level === 10 ? FINAL_LESSON.botLevel : campaign.botLevel });
      expect(l.intro).toEqual([]);
      expect(l.finish.learned).toBe('');
      expect(l.guide).toBe('idle');
      expect(l.locked).toBe(false);
    }
  });
});

describe('first-time sentences', () => {
  it('are said once ever, never two in a turn, and never for something already done', () => {
    const { told } = follow(game(4));
    const firsts = told.filter((t) => t.id.startsWith('first:'));
    expect(firsts.length).toBeGreaterThan(0);
    expect(new Set(firsts.map((t) => t.line)).size).toBe(firsts.length);
    expect(new Set(firsts.map((t) => t.turn)).size).toBe(firsts.length);
    const all = follow(game(4), new Set(['bloom', 'bomb', 'blast', 'pile-gold', 'strengthen', 'undo'] as const));
    expect(all.told).toEqual([]);
  });
  it('are the only sentences in levels 4-10: someone who knows them all reads nothing there', { timeout: 60_000 }, () => {
    const all = new Set<FirstId>(['blast', 'pile-gold', 'strengthen', 'undo', 'bloom', 'bomb']);
    for (const lesson of COURSE.slice(COURSE_GAMES)) {
      expect(follow(lesson, all).told.map((t) => t.id).filter((id) => !/pile-low/.test(id)), `level ${lesson.level}`).toEqual([]);
    }
  });
  it('are remembered with the rest of what the device knows', () => {
    const m = recordFirst(recordAction(freshMastery(), 'bomb', { level: 2, newActions: [] }), 'undo');
    const back = decodeMastery(JSON.stringify(m));
    expect([...firstsKnown(back)].sort()).toEqual(['bomb', 'undo']);
    expect(firstOf('first:pile-gold@4')).toBe('pile-gold');
    expect(firstOf('1:grow')).toBeNull();
    expect(decodeMastery(JSON.stringify({ ...m, firsts: ['nonsense', 'undo'] })).firsts).toEqual(['undo']);
  });
});

describe('it is far shorter', () => {
  it('three games ask for a third less reading and under 60% of the taps of the ten lessons', { timeout: 120_000 }, () => {
    const total = (list: readonly Lesson[]) => list.reduce((sum, l) => {
      // (A player who has just finished game 2 has done a Bloom and a Bomb: neither is explained again.)
      const { told, taps, end } = follow(l, new Set(l.course && l.level === 3 ? ['bloom', 'bomb'] as const : []));
      return { told: sum.told + told.length, words: sum.words + told.reduce((n, t) => n + (t.line ?? '').split(/\s+/).length, 0), taps: sum.taps + taps, turns: sum.turns + turnsOf(end) };
    }, { told: 0, words: 0, taps: 0, turns: 0 });
    const ten = total(LESSONS);
    const three = total(COURSE.slice(0, COURSE_GAMES));
    if (process.env.COURSE_REPORT) process.stderr.write(`${JSON.stringify({ ten, three })}\n`);
    expect(three.told).toBeLessThan(ten.told * 0.75);
    expect(three.words).toBeLessThan(ten.words * 0.75);
    expect(three.taps).toBeLessThan(ten.taps * 0.6);
  });
});
