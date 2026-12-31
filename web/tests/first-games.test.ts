// THE FIRST THREE GAMES, WITHOUT WORDS (owner, 2026-12-31). Every move of both sides is written; each must be a
// legal move of the real engine, the player must have exactly one move at any moment, and each game must end in
// the win it promises, by way of the loss, the cuts and the blows it promises.
import { describe, expect, it, vi } from 'vitest';
import { apply, coordKey, legalActions, viewFor } from '../../src/engine/index.js';
import type { Action, Event, State } from '../../src/engine/index.js';
import { COURSE } from '../src/lessons/course.js';
import { FIRST_COURSE, FIRST_GAMES } from '../src/lessons/first-games.js';
import { graduates, isTeaching, lessonBeat, lessonFor, lessonLegal, lessonLocked, lessonOpening, lessonTakes, suggestMove, teachingLessons } from '../src/lessons/lessons.js';
import type { BeatCtx, Lesson } from '../src/lessons/lessons.js';
import { lessonOpponentAction } from '../src/lessons/opponent.js';
import { FLUENT_MS, IDLE_STEPS_MS, QUICK_STEPS_MS, createIdleWatch, paceSteps } from '../src/lessons/idle.js';
import { gestureFor, handWait, stagedTakes, sumFor } from '../src/first-games/plan.js';
import { sum } from '../src/logic/tap-why.js';
import { stagedMove } from '../src/lessons/staged.js';

const land = (s: State, p: 0 | 1): number => Object.entries(s.board)
  .reduce((n, [k, t]) => n + (t && t.owner === p && !t.root ? (s.terrain[k] === 'rich' ? 2 : 1) : 0), 0);

type Shot = { by: 0 | 1; a: Action; land: [number, number]; events: Event[] };
const play = (lesson: Lesson): { end: State; shots: Shot[] } => {
  let s = lessonOpening(lesson);
  const shots: Shot[] = [];
  for (let i = 0; i < 200 && s.phase !== 'GAME_OVER'; i++) {
    const by = s.actor;
    const a = by === 0 ? suggestMove(lesson, s) : lessonOpponentAction(lesson, s);
    expect(a, `game ${lesson.level}, move ${i}, ${s.phase}`).not.toBeNull();
    const before = s.history?.length ?? 0;
    s = apply(s, a!);
    shots.push({ by, a: a!, land: [land(s, 0), land(s, 1)], events: (s.history ?? []).slice(before) });
  }
  return { end: s, shots };
};
const game = (n: number): Lesson => FIRST_COURSE.find((l) => l.level === n)!;
const turns = (s: State): number => (s.history ?? []).filter((e) => e.t === 'Discard' && e.player === 0).length;
const cut = (events: Event[]): number => events.reduce((n, e) => n + (e.t === 'Sever' ? e.coords.length : 0), 0);

describe('the switch', () => {
  it('only the new start has them; its levels are the same ten, with versions of their own', () => {
    expect(lessonFor(1, true, true)).toBe(FIRST_COURSE[0]);
    expect(lessonFor(1, true, false)).toBe(COURSE[0]);
    expect(lessonFor(1)).toBe(COURSE[0]);
    expect(FIRST_COURSE.map((l) => l.level)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(teachingLessons(true, true).map((l) => l.level)).toEqual([1, 2, 3]);
    for (const n of [1, 2, 3]) expect(game(n).version).not.toBe(COURSE.find((l) => l.level === n)!.version);
    expect(FIRST_COURSE.filter(graduates).map((l) => l.level)).toEqual([3]);
  });
  it('level 10 is untouched: the match the server checks', () => {
    const { quick, ...ten } = game(10);
    expect(quick).toBe(true);
    expect(ten).toEqual(COURSE.find((l) => l.level === 10));
    expect(lessonOpening(game(10))).toEqual(lessonOpening(COURSE.find((l) => l.level === 10)!));
  });
  it('levels 4-9 meet gentler opponents, never harder ones than before, and never easier as they go', () => {
    const bot = (l: Lesson): number => ('bot' in l.opponent ? l.opponent.bot : 0);
    const now = [4, 5, 6, 7, 8, 9].map((n) => bot(game(n)));
    [4, 5, 6, 7, 8, 9].forEach((n, i) => expect(now[i]!).toBeLessThanOrEqual(bot(COURSE.find((l) => l.level === n)!)));
    expect([...now].sort((a, b) => a - b)).toEqual(now);
  });
});

describe('one move at a time', () => {
  for (const n of [1, 2, 3]) it(`game ${n}: the only move on offer is the written one, and it is a legal one`, () => {
    const lesson = game(n);
    let s = lessonOpening(lesson);
    while (s.phase !== 'GAME_OVER') {
      if (s.actor === 0) {
        const all = legalActions(viewFor(s, 0));
        const open = all.filter((a) => lessonTakes(lesson, s, a));
        expect(open).toHaveLength(1);
        expect(lessonLegal(lesson, s)).toEqual(open);
        expect(lessonLocked(lesson, s)).toBe(true);
        s = apply(s, open[0]!);
      } else s = apply(s, lessonOpponentAction(lesson, s));
    }
  });
  it('knows its place from the match alone: a position saved and read back has the same next move', () => {
    for (const { position: _p, script } of FIRST_GAMES) {
      const lesson = FIRST_COURSE.find((l) => l.script === script)!;
      let s = lessonOpening(lesson);
      while (s.phase !== 'GAME_OVER') {
        const again = JSON.parse(JSON.stringify(s)) as State;
        expect(stagedMove(script, again)).toEqual(stagedMove(script, s));
        s = apply(s, stagedMove(script, s)!);
      }
    }
  });
});

describe('no words', () => {
  for (const n of [1, 2, 3]) it(`game ${n}: nothing is ever explained; something is lit whenever it is your turn`, () => {
    const lesson = game(n);
    expect(isTeaching(lesson)).toBe(true);
    let s = lessonOpening(lesson);
    const ctx: BeatCtx = { card: null, placing: null, throwPending: null, seen: new Set(), powerSeen: new Set(), firsts: new Set() };
    const lit: string[] = [];
    while (s.phase !== 'GAME_OVER') {
      const beat = lessonBeat(lesson, s, ctx)!;
      expect(beat.line).toBeUndefined();
      expect(beat.explain).toBeUndefined();
      const a = s.actor === 0 ? suggestMove(lesson, s)! : lessonOpponentAction(lesson, s);
      if (s.actor === 0) {
        lit.push(`${a.t}:${beat.lit.t}`);
        if (a.t !== 'EndAct') expect(beat.lit.t).not.toBe('none');
        if (a.t === 'Sprout') {
          const placed = lessonBeat(lesson, s, { ...ctx, card: a.card })!;
          expect(placed.lit).toMatchObject({ t: 'hex', key: coordKey(a.coord) });
        }
        if (a.t === 'Bloom') {
          expect(beat.lit).toEqual({ t: 'cards', ids: a.cards });
          expect(lessonBeat(lesson, s, { ...ctx, placing: 'bloom' })!.lit).toMatchObject({ t: 'hexes' });
        }
      }
      s = apply(s, a);
    }
    expect(lit[0]).toBe('Draw:deck');
  });
});

describe('game 1: grow', () => {
  it('four cards, three turns, and the third 7 closes all three sides of their home over their own tiles', () => {
    const { end, shots } = play(game(1));
    expect(lessonOpening(game(1)).hands[0]).toHaveLength(4);
    expect(end.result).toMatchObject({ winner: 0, reason: 'strangle' });
    expect(turns(end)).toBe(2);
    const last = shots.at(-1)!;
    expect(last.a.t).toBe('Bloom');
    expect(last.events.filter((e) => e.t === 'Overgrow')).toHaveLength(2);
    // the card that makes the three is the one just drawn
    const drawn = shots.at(-2)!;
    expect(drawn.a.t).toBe('Draw');
    expect(last.land).toEqual([5, 0]);
  });
});

describe('game 2: cut', () => {
  it('gold, the first loss, the first Cut, the Bomb, the Bloom, and a win on points from behind', () => {
    const { end, shots } = play(game(2));
    const open = lessonOpening(game(2));
    expect(open.hands[0]).toHaveLength(5);
    expect(land(open, 0)).toBeLessThan(land(open, 1));
    const after = shots.map((x) => `${x.by}${x.a.t} ${x.land.join(':')}`);
    expect(after).toContain('0Sprout 6:7');
    const loss = shots.find((x) => x.by === 1 && cut(x.events) > 0)!;
    expect(loss.land).toEqual([3, 8]);
    const mine = shots.filter((x) => x.by === 0 && cut(x.events) > 0);
    expect(mine.map((x) => x.a.t)).toEqual(['Sprout', 'PlayFruit']);
    expect(mine.map((x) => cut(x.events))).toEqual([2, 4]);
    expect(shots.filter((x) => x.a.t === 'Bloom')).toHaveLength(1);
    expect(end.result).toMatchObject({ winner: 0, reason: 'deck_exhaustion', scores: [8, 3] });
    expect(turns(end)).toBe(4);
  });
});

describe('game 3: plan', () => {
  it('a wall of rock with one gate between two mirrored valleys, and gold in the gate', () => {
    const s = lessonOpening(game(3));
    const rock = Object.keys(s.terrain).filter((k) => s.terrain[k] === 'rock');
    expect(rock).toHaveLength(12);
    const turned = (k: string): string => k.split(',').map((n) => String(-Number(n) || 0)).join(',');
    for (const k of rock) expect(rock).toContain(turned(k));
    expect(s.terrain['0,0']).toBe('rich');
    expect(game(3).script!.road!.at(1)).toBe('0,0');
  });
  it('behind on land all the way; then a Blast and a Bloom in one turn, and a knock-out', () => {
    const { end, shots } = play(game(3));
    expect(end.result).toMatchObject({ winner: 0, reason: 'strangle' });
    expect(turns(end)).toBe(2);
    expect(shots.some((x) => x.by === 0 && x.a.t === 'Draw' && x.a.from === 'discard')).toBe(true);
    const blast = shots.findIndex((x) => x.a.t === 'MegaBomb');
    expect(shots.slice(0, blast).every((x) => x.land[0] < x.land[1])).toBe(true);
    expect(shots[blast]!.land).toEqual([6, 0]);
    expect(shots[blast + 1]!.a.t).toBe('Bloom');
  });
});

describe('the hand of dots', () => {
  const at = (n: number, moves: number): State => { let s = lessonOpening(game(n)); for (let i = 0; i < moves; i++) s = apply(s, stagedMove(game(n).script!, s)!); return s; };
  it('presses a pile, and carries a card to its tile', () => {
    const start = at(1, 0);
    expect(gestureFor({ t: 'deck' }, stagedMove(game(1).script!, start), start)).toEqual({ t: 'press', at: ['#deck'] });
    const grow = at(1, 1), move = stagedMove(game(1).script!, grow)!;
    expect(move.t).toBe('Sprout');
    if (move.t !== 'Sprout') return;
    expect(gestureFor({ t: 'card', id: move.card }, move, grow)).toEqual({
      t: 'carry', from: `#hand .card[data-card="${move.card}"]`, to: '#board .hex-cell[data-key="-1,1"]', card: { suit: 3, rank: 5 },
    });
    expect(gestureFor({ t: 'none' }, null, grow)).toBeNull();
  });
  it('waits less the newer the step is', () => {
    expect(handWait(1, { id: 'draw' })).toBeLessThan(handWait(2, { id: 'draw' }));
    expect(handWait(2, { id: 'draw' })).toBeLessThan(handWait(3, { id: 'draw' }));
    expect(handWait(3, { id: 'blast' })).toBe(handWait(1, { id: 'draw' }));
  });
  it('the display does the sum when a tile is about to be taken, and nothing else', () => {
    expect([sum(8, 3), sum(3, 6), sum(4, 4)]).toEqual(['8 > 3', '3 < 6', '4 = 4']);
    const { shots } = play(game(2));
    let s = lessonOpening(game(2));
    const sums: string[] = [];
    for (const { by, a } of shots) { if (by === 0) { const x = sumFor(a, s); if (x) sums.push(x); } s = apply(s, a); }
    expect(sums).toEqual(['8 > 3']);
  });
  it('only the lit thing takes a tap, or the card already held', () => {
    expect(stagedTakes({ t: 'deck' }, { t: 'deck' }, null)).toBe(true);
    expect(stagedTakes({ t: 'deck' }, { t: 'discard' }, null)).toBe(false);
    expect(stagedTakes({ t: 'card', id: 4 }, { t: 'card', id: 5 }, null)).toBe(false);
    expect(stagedTakes({ t: 'hex', key: '0,0' }, { t: 'card', id: 4 }, 4)).toBe(true);
    expect(stagedTakes({ t: 'hex', key: '0,0' }, { t: 'hex', key: '0,1' }, 4)).toBe(false);
  });
});

describe('levels 4-10 keep the player\'s pace', () => {
  it('quick help for someone who waits, and none in the way of someone who does not', () => {
    expect(paceSteps([])).toBe(QUICK_STEPS_MS);
    expect(paceSteps([9000, 1200, 900])).toBe(QUICK_STEPS_MS);
    expect(paceSteps([9000, 1200, 900, FLUENT_MS - 1])).toBe(IDLE_STEPS_MS);
    expect(paceSteps([1200, 900, 1000, 6000])).toBe(QUICK_STEPS_MS);
    expect(QUICK_STEPS_MS[0]).toBeLessThanOrEqual(2_000);
  });
  it('the watch asks for its steps again each time', () => {
    vi.useFakeTimers();
    try {
      let steps: readonly number[] = QUICK_STEPS_MS;
      const seen: number[] = [];
      const watch = createIdleWatch((x) => seen.push(x), globalThis, () => steps);
      watch.reset();
      vi.advanceTimersByTime(5_000);
      expect(seen).toEqual([1, 2]);
      steps = IDLE_STEPS_MS;
      watch.reset();
      vi.advanceTimersByTime(5_000);
      expect(seen).toEqual([1, 2]);
      watch.stop();
    } finally { vi.useRealTimers(); }
  });
  it('and never open a sentence window', () => {
    const known: BeatCtx = { card: null, placing: null, throwPending: null, seen: new Set(), powerSeen: new Set(), firsts: new Set() };
    for (const n of [4, 7, 10]) {
      let s = lessonOpening(game(n));
      for (let i = 0; i < 40 && s.phase !== 'GAME_OVER'; i++) {
        expect(lessonBeat(game(n), s, known)?.line).toBeUndefined();
        s = apply(s, s.actor === 0 ? suggestMove(game(n), s) ?? { t: 'EndAct' } : lessonOpponentAction(game(n), s));
      }
    }
  });
});
