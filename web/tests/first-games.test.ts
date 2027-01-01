// THE FIRST THREE GAMES (owner, 2026-12-31). Every move of both sides is written; each must be a
// legal move of the real engine, the player must have exactly one move at any moment, and each game must end in
// the win it promises, by way of the loss, the cuts and the blows it promises.
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { HAND, TIP } from '../src/first-games/dots.js';
import { apply, coordKey, legalActions, viewFor } from '../../src/engine/index.js';
import type { Action, Event, State } from '../../src/engine/index.js';
import { COURSE } from '../src/lessons/course.js';
import { FIRST_COURSE, FIRST_GAMES } from '../src/lessons/first-games.js';
import { graduates, isTeaching, lessonBeat, lessonFor, lessonLegal, lessonLocked, lessonOpening, lessonSpares, lessonTakes, suggestMove, teachingLessons } from '../src/lessons/lessons.js';
import type { BeatCtx, Lesson } from '../src/lessons/lessons.js';
import { lessonOpponentAction } from '../src/lessons/opponent.js';
import { FLUENT_MS, IDLE_STEPS_MS, createIdleWatch, paceSteps, stagedSteps } from '../src/lessons/idle.js';
import { gestureFor, goesTo, handWait, stagedTakes, stepOf, sumFor, supervise } from '../src/first-games/plan.js';
import { mountSay, readMs, sayPlace, saysAt } from '../src/first-games/say.js';
import { realWords, stagedWords } from '../src/first-games/words.js';
import { FIRST_WORDS } from '../../src/strings.js';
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
  for (const n of [1, 2, 3]) it(`game ${n}: the only move on offer is the written one, and it is a legal one; what to throw is the player's own choice once they know how`, () => {
    const lesson = game(n);
    let s = lessonOpening(lesson);
    while (s.phase !== 'GAME_OVER') {
      if (s.actor === 0) {
        const all = legalActions(viewFor(s, 0));
        const open = all.filter((a) => lessonTakes(lesson, s, a));
        if (s.phase === 'DISCARD' && n > 1) {
          // (owner, 2026-12-31: "less and less supervision": any card the game does not need later may go)
          expect(new Set(open.map((a) => (a as { card: number }).card))).toEqual(new Set(lessonSpares(lesson, s)));
          expect(open.length).toBeGreaterThan(1);
          expect(lessonLegal(lesson, s)).toHaveLength(1);
          expect(open).toContainEqual(lessonLegal(lesson, s)[0]);
          s = apply(s, lessonLegal(lesson, s)[0]!);
          continue;
        }
        // (a row's three cards may lie on their three tiles in any order: one move to the player, any way round)
        expect(new Set(open.map((a) => (a.t === 'Bloom' ? `Bloom ${[...a.cards].sort()} ${a.hexes.map(coordKey).sort()}` : JSON.stringify(a)))).size).toBe(1);
        expect(lessonLegal(lesson, s)).toHaveLength(1);
        expect(open).toContainEqual(lessonLegal(lesson, s)[0]);
        expect(lessonLocked(lesson, s)).toBe(true);
        s = apply(s, open.at(-1)!);
      } else s = apply(s, lessonOpponentAction(lesson, s));
    }
  });
  it('whatever the player throws, the game goes on as written and is won the same way', () => {
    for (const n of [2, 3]) for (const pick of [0, 1, -1]) {
      const lesson = game(n);
      let s = lessonOpening(lesson);
      while (s.phase !== 'GAME_OVER') {
        const spare = s.actor === 0 && s.phase === 'DISCARD' ? lessonSpares(lesson, s).at(pick) ?? lessonSpares(lesson, s)[0] : undefined;
        const a = spare === undefined ? stagedMove(lesson.script!, s) : { t: 'Discard' as const, card: spare };
        expect(a, `game ${n}, throwing ${pick}`).not.toBeNull();
        s = apply(s, a!);
      }
      expect(s.result).toMatchObject(n === 2 ? { winner: 0, reason: 'deck_exhaustion', scores: [6, 1] } : { winner: 0, reason: 'strangle' });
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

describe('no sentence window', () => {
  for (const n of [1, 2, 3]) it(`game ${n}: nothing opens a window; something is lit whenever it is your turn`, () => {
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
        // (owner, 2026-12-31: "During bloom clickable should be the bloom icon on the cockpit maybe instead of cards")
        if (a.t === 'MegaBomb') expect(beat.lit).toEqual({ t: 'bloom' });
        if (a.t === 'Bloom') {
          expect(beat.lit).toEqual({ t: 'bloom' });
          const tiles = lessonBeat(lesson, s, { ...ctx, placing: 'bloom' })!.lit;
          if (tiles.t !== 'hexes') throw new Error('a Bloom being placed lights its tiles');
          // A tile already touched goes dark: the light and the hand are always on what is left.
          const [first, ...rest] = tiles.keys;
          expect(lessonBeat(lesson, s, { ...ctx, placing: 'bloom', laid: [first!] })!.lit).toEqual({ t: 'hexes', keys: rest });
        }
      }
      s = apply(s, a);
    }
    expect(lit[0]).toBe('Draw:deck');
  });
});

describe('from scratch', () => {
  it('every game starts with two homes and nothing else, and is quick: three, four and five turns', () => {
    for (const n of [1, 2, 3]) expect(Object.values(lessonOpening(game(n)).board).filter((t) => t && !t.root), `game ${n}`).toEqual([]);
    expect([1, 2, 3].map((n) => play(game(n)).shots.filter((x) => x.by === 0 && x.a.t === 'Draw').length)).toEqual([3, 4, 5]);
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
  it('gold, one tile taken and three fall with it, a Bomb for the 9 no card beats, a Bloom in the same turn, a win on points', () => {
    const { end, shots } = play(game(2));
    expect(lessonOpening(game(2)).hands[0]).toHaveLength(5);
    // the 7 on the gold is worth two
    expect(shots.filter((x) => x.by === 0 && x.a.t === 'Sprout').map((x) => x.land[0])).toEqual([1, 3, 4]);
    const cuts = shots.filter((x) => cut(x.events) > 0);
    expect(cuts.map((x) => [x.by, x.a.t, cut(x.events)])).toEqual([[0, 'Sprout', 3]]);
    expect(cuts[0]!.land).toEqual([4, 0]);
    const last = shots.filter((x) => x.by === 0 && x.a.t !== 'EndAct').slice(-3).map((x) => x.a.t);
    expect(last).toEqual(['PlayFruit', 'Bloom', 'Discard']);
    expect(end.result).toMatchObject({ winner: 0, reason: 'deck_exhaustion', scores: [6, 1] });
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
  });
  it('a stronger card on my own tile, their thrown card in a row; then a Blast and a Bloom in one turn from behind, and a knock-out', () => {
    const { end, shots } = play(game(3));
    expect(end.result).toMatchObject({ winner: 0, reason: 'strangle' });
    expect(turns(end)).toBe(4);
    const mine = shots.filter((x) => x.by === 0);
    expect(mine.filter((x) => x.events.some((e) => e.t === 'Strengthen'))).toHaveLength(1);
    const taken = mine.findIndex((x) => x.a.t === 'Draw' && x.a.from === 'discard');
    expect(mine[taken + 1]!.a.t).toBe('Bloom');
    const blast = shots.findIndex((x) => x.a.t === 'MegaBomb'), before = shots[blast - 1]!.land;
    expect(before[0]).toBeLessThan(before[1]);
    expect(shots[blast]!.land).toEqual([6, 0]);
    expect(shots[blast + 1]!.a.t).toBe('Bloom');
    expect(shots[blast + 1]!.land).toEqual([9, 0]);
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
    expect(sums).toEqual(['8 > 4']);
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
  it('the wait grows with the level and never passes 7 seconds; a quick player gets the longest one', () => {
    const all = [4, 5, 6, 7, 8, 9, 10].map((n) => paceSteps(n, []));
    for (const [i, [glow, show, again]] of (all as [number, number, number][]).entries()) {
      expect(glow).toBeLessThan(show);
      expect(show).toBeLessThanOrEqual(7_000);
      expect(again).toBeGreaterThan(show);
      if (i) { expect(glow).toBeGreaterThanOrEqual(all[i - 1]![0]!); expect(show).toBeGreaterThanOrEqual(all[i - 1]![1]!); }
    }
    expect(all[0]![1]).toBeLessThanOrEqual(3_000);
    expect(paceSteps(4, [1200, 900])).toBe(all[0]);
    expect(paceSteps(4, [9000, 1200, 900, FLUENT_MS - 1])).toBe(all[6]);
    expect(paceSteps(4, [1200, 900, 1000, 6000])).toBe(all[0]);
  });
  it('the watch asks for its steps again each time', () => {
    vi.useFakeTimers();
    try {
      let steps: readonly number[] = paceSteps(4, []);
      const seen: number[] = [];
      const watch = createIdleWatch((x) => seen.push(x), globalThis, () => steps);
      watch.reset();
      vi.advanceTimersByTime(4_000);
      expect(seen).toEqual([1, 2]);
      steps = paceSteps(10, []);
      watch.reset();
      vi.advanceTimersByTime(4_000);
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

/** Every line a staged game says, in order, as a player who follows the light meets them. */
const saidIn = (n: number, waited: boolean): string[] => {
  const lesson = game(n), out: string[] = [];
  const ctx: BeatCtx = { card: null, placing: null, throwPending: null, seen: new Set(), powerSeen: new Set(), firsts: new Set() };
  let s = lessonOpening(lesson), last = '';
  const note = (id: string | undefined): void => { if (id && id !== last) out.push(last = id); };
  while (s.phase !== 'GAME_OVER') {
    const mine = s.actor === 0;
    note(stagedWords(n, s, mine ? lessonBeat(lesson, s, ctx)?.id ?? null : null, waited)?.id);
    s = apply(s, mine ? suggestMove(lesson, s)! : lessonOpponentAction(lesson, s));
  }
  return out;
};

describe('the words that pop up', () => {
  // (owner, 2026-12-31: "text from lessons can be used during idles messages or occasional info etc but sparingly and smart")
  it('sparingly: a player who does not wait meets only what no picture can say, two to five lines a game', () => {
    expect(saidIn(1, false)).toEqual(['aim', 'bloom']);
    expect(saidIn(2, false)).toEqual(['gold', 'fell', 'points']);
    expect(saidIn(3, false)).toEqual(['strong', 'pile', 'row', 'blast']);
  });
  it('and a player who waits, or taps the wrong thing, meets each idea once, in the game that shows it', () => {
    expect(saidIn(1, true)).toEqual(['aim', 'grow', 'toss', 'bloom']);
    expect(saidIn(2, true)).toEqual(['gold', 'take', 'fell', 'points', 'bomb', 'extra']);
    expect(saidIn(3, true)).toEqual(['rock', 'strong', 'pile', 'row', 'blast', 'finish']);
    const all = [1, 2, 3].flatMap((n) => saidIn(n, true));
    expect(new Set(all).size).toBe(all.length);
    expect(Object.keys(FIRST_WORDS).sort()).toEqual([...all, 'free'].sort());
  });
  it('short enough to read at a glance: nine words at most, no full stop', () => {
    for (const line of Object.values(FIRST_WORDS)) {
      expect(line.split(' ').length, line).toBeLessThanOrEqual(9);
      expect(line, line).toMatch(/^[A-Z5][^.]*[a-z]$/);
      expect(line).not.toMatch(/\b(set|run|fruit|campaign|bot|tree|suit|take over|green|red|amber|teal|purple)\b/i);
      expect(readMs(line)).toBeGreaterThanOrEqual(1_900);
      expect(readMs(line)).toBeLessThanOrEqual(3_200);
    }
  });
  it('the line stays through the tap on the card and the tap on its tile', () => {
    let s = lessonOpening(game(1));
    s = apply(s, suggestMove(game(1), s)!);
    expect(stagedWords(1, s, 'pick:62', true)?.id).toBe('grow');
    expect(stagedWords(1, s, 'tile:-1,1', true)?.id).toBe('grow');
    expect(stagedWords(1, s, 'pick:62', false)).toBeNull();
  });
  it('after the three games only one line is left, at the start of level 4', () => {
    const mine = (n: number): State => { let s = lessonOpening(game(n)); while (s.actor !== 0) s = apply(s, lessonOpponentAction(game(n), s)); return s; };
    expect(realWords(4, mine(4))?.id).toBe('free');
    expect(realWords(5, mine(5))).toBeNull();
    const s = mine(4);
    expect(realWords(4, apply(s, suggestMove(game(4), s)!))).toBeNull();
  });
  it('sits between the header and the board, or on the board\'s top edge when there is no room', () => {
    expect(saysAt({ top: 60, board: 160, height: 26 })).toBe(110);
    expect(saysAt({ top: 60, board: 80, height: 40 })).toBe(80);
  });
  it('has a free place on every screen: over the board, over the display in landscape, in the header on the smallest phone', () => {
    const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
    const phone = sayPlace({ screen: { w: 390, h: 844 }, wrap: box(2, 44, 388, 844), menu: box(6, 0, 50, 44), brand: box(315, 16, 384, 38), led: box(12, 590, 100, 630), top: 133 });
    expect(phone).toEqual({ x: 195, top: 42, board: 133, width: 330, small: false });
    const wide = sayPlace({ screen: { w: 844, h: 390 }, wrap: box(2, 8, 500, 382), menu: box(6, 0, 50, 44), brand: box(781, 16, 838, 34), led: box(520, 115, 610, 155), deck: box(650, 92, 710, 180), top: 17 });
    expect(wide).toMatchObject({ x: 672, top: 34, board: 92, small: false });
    const tiny = sayPlace({ screen: { w: 320, h: 568 }, wrap: box(2, 0, 318, 576), menu: box(6, 0, 50, 44), brand: box(257, 16, 314, 34), led: box(10, 350, 100, 390), top: 24 });
    expect(tiny.small).toBe(true);
    expect(tiny.x - tiny.width / 2).toBeGreaterThan(50);
    expect(tiny.x + tiny.width / 2).toBeLessThan(257);
    // their home stands there: over the board, on ground nobody has (owner, 2026-12-31: "on mobile maybe over the board")
    const small = { screen: { w: 320, h: 568 }, wrap: box(2, 0, 318, 576), menu: box(6, 0, 50, 44), brand: box(257, 16, 314, 34), led: box(10, 360, 100, 400), deck: box(158, 340, 226, 440), top: 24 };
    const home = box(124, -2, 196, 86), mine = box(120, 250, 200, 346), lies = sayPlace({ ...small, taken: [home, mine] });
    expect(lies).toMatchObject({ x: 160, small: false, over: true });
    expect(lies.top).toBeGreaterThanOrEqual(86);
    expect(lies.top).toBeLessThan(100);
    // a tile grows there: the line moves to the next free stretch; on free ground it stays where it is
    const grown = box(124, 84, 196, 140), next = sayPlace({ ...small, taken: [home, mine, grown], now: { x: 160, y: 111 } });
    for (const t of [home, mine, grown]) expect(next.x + next.width / 2 <= t.left || next.x - next.width / 2 >= t.right || next.board <= t.top || next.top >= t.bottom).toBe(true);
    expect(sayPlace({ ...small, taken: [home, mine], now: { x: 160, y: 190 } }).top + 25).toBeCloseTo(190, -1);
    expect(sayPlace({ ...small, taken: [box(0, 0, 320, 568)] }).small).toBe(true); // nowhere at all: between the menu key and the mark
    // (a computer: just over the hand, between the display and the piles; owner, 2026-12-31, "closer to eyes")
    const at = { screen: { w: 1920, h: 1000 }, wrap: box(60, 30, 990, 980), menu: box(6, 0, 61, 55), brand: box(1800, 14, 1900, 41), led: box(1030, 565, 1180, 630), deck: box(1450, 560, 1540, 690), pile: box(1555, 560, 1645, 690), hand: box(1120, 740, 1660, 960), top: 70 };
    const desk = sayPlace(at);
    expect(desk).toEqual({ x: 1315, top: 560, board: 740, width: 250, small: false });
    // the Bloom key stands in that gap, or the gap is narrow: over the display and the piles
    const over = { x: 1337.5, top: 464, board: 560, width: 460, small: false };
    expect(sayPlace({ ...at, key: box(1240, 560, 1400, 700) })).toEqual(over);
    expect(sayPlace({ ...at, led: box(1030, 565, 1320, 630) })).toEqual(over);
    // tools on the other side
    expect(sayPlace({ ...at, led: box(1500, 565, 1645, 630), deck: box(1030, 560, 1120, 690), pile: box(1135, 560, 1225, 690) })).toMatchObject({ x: 1362.5, board: 740 });
    // (a new board can be wider than what is drawn on it: the display beside it still counts as beside)
    expect(sayPlace({ screen: { w: 844, h: 390 }, wrap: box(2, 8, 500, 382), edge: 421, menu: box(6, 0, 50, 44), brand: box(781, 16, 838, 34), led: box(468, 113, 560, 157), deck: box(632, 90, 695, 205), top: 17 }).x).toBeGreaterThan(560);
  });
});

describe('every rule', () => {
  it('the three games between them show every way to play a turn and both ways to win', () => {
    const all = [1, 2, 3].map((n) => play(game(n)));
    const mine = all.flatMap((g) => g.shots.filter((x) => x.by === 0));
    const events = new Set(mine.flatMap((x) => x.events.map((e) => e.t)));
    for (const t of ['Draw', 'Sprout', 'Discard', 'Overgrow', 'Strengthen', 'Bloom', 'FruitCard', 'MegaBomb', 'Sever', 'Strangle']) expect(events, t).toContain(t);
    expect(new Set(all.map((g) => g.end.result!.reason))).toEqual(new Set(['strangle', 'deck_exhaustion']));
    // both kinds of Bloom: one number, and a row of one kind
    const kinds = [1, 2, 3].flatMap((n) => {
      let s = lessonOpening(game(n)); const out: string[] = [];
      while (s.phase !== 'GAME_OVER') {
        const a = stagedMove(game(n).script!, s)!;
        if (a.t === 'Bloom' && s.actor === 0) out.push(new Set(a.cards.map((id) => s.hands[0].find((c) => c.id === id)!.rank)).size === 1 ? 'same' : 'row');
        s = apply(s, a);
      }
      return out;
    });
    expect(kinds).toEqual(['same', 'same', 'row', 'same']);
  });
});

describe('the lights', () => {
  it('half light where the lit thing goes: a card to its tile, the Bloom key to its cards and tiles', () => {
    const s = lessonOpening(game(1)), move = { t: 'Bloom', cards: [1, 2, 3], hexes: [{ q: 0, r: 0 }, { q: 0, r: 1 }, { q: 1, r: 0 }] } as Action;
    expect(goesTo({ t: 'bloom' }, move)).toHaveLength(6);
    expect(goesTo({ t: 'deck' }, suggestMove(game(1), s))).toEqual([]);
    const grow = apply(s, suggestMove(game(1), s)!), m = suggestMove(game(1), grow)!;
    expect(goesTo({ t: 'card', id: (m as { card: number }).card }, m)).toEqual(['#board .hex-cell[data-key="-1,1"]']);
  });
  it('less and less supervision: what is new is shown at once, what is known is left to the player, longer in each game', () => {
    expect(supervise({ level: 1, turn: 0, id: 'draw' })!.show).toBeGreaterThan(1000);
    for (const id of ['pick:1', 'tile:0,0', 'throw:1', 'throw-pile']) expect(supervise({ level: 1, turn: 0, id }), id).toBeNull();
    for (const [level, turn, id] of [[1, 2, 'bloom'], [2, 2, 'pick:4'], [2, 3, 'bomb-card'], [3, 2, 'can-win:4'], [3, 3, 'pile'], [3, 3, 'bloom-tiles'], [3, 4, 'blast']] as const)
      expect(supervise({ level, turn, id }), `${level} ${id}`).toBeNull();
    const known = [1, 2, 3].map((level) => supervise({ level, turn: 1, id: 'draw' })!);
    for (const k of known) expect(k.glow).toBeLessThan(k.show);
    for (const f of ['glow', 'show'] as const) { expect(known[0]![f]).toBeLessThan(known[1]![f]); expect(known[1]![f]).toBeLessThan(known[2]![f]); }
    expect(known[2]!.show).toBeLessThan(IDLE_STEPS_MS[1]);
    // the card is in the hand already: where it goes glows at once
    expect(supervise({ level: 3, turn: 1, id: 'tile:0,0' })!.glow).toBe(1);
    expect(stepOf('tile:0,0')).toBe('pick');
    expect(stagedSteps(null)[0]).toBeLessThan(IDLE_STEPS_MS[0]);
    expect(stagedSteps(known[2]!).slice(0, 2)).toEqual([known[2]!.glow, known[2]!.show]);
  });
  it('every move is shown at once the first time it is met, and only then', () => {
    const met = new Set<string>();
    for (const n of [1, 2, 3]) {
      let s = lessonOpening(game(n));
      while (s.phase !== 'GAME_OVER') {
        const a = stagedMove(game(n).script!, s)!;
        if (s.actor === 0 && a.t !== 'EndAct') {
          const next = apply(s, a), took = (next.history ?? []).slice((s.history ?? []).length).map((e) => e.t);
          const kind = a.t === 'Draw' ? `Draw ${a.from}` : a.t === 'Sprout' ? (took.includes('Overgrow') ? 'take' : took.includes('Strengthen') ? 'stronger' : 'grow') : a.t === 'Bloom' ? `Bloom ${new Set(a.cards.map((id) => s.hands[0].find((c) => c.id === id)!.rank)).size}` : a.t;
          const id = { Draw: a.t === 'Draw' && a.from === 'discard' ? 'pile' : 'draw', Sprout: 'pick', Discard: 'throw', Bloom: 'bloom', PlayFruit: 'bomb-card', MegaBomb: 'blast' }[a.t as 'Draw'];
          const t = turns(s), lead = supervise({ level: n, turn: t, id });
          if (id !== 'draw' && !(n === 1 && t === 0)) expect(lead === null, `game ${n}, turn ${t + 1}: ${kind}`).toBe(!met.has(kind));
          met.add(kind);
        }
        s = apply(s, a);
      }
    }
  });
});

describe('one line after another', () => {
  it('each is read in full, never two at once, and a step without words does not cut a line short', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const lines: { id: string; gone: boolean }[] = [];
    const node = (): any => {
      const line = { id: '', gone: false }, el: any = { dataset: new Proxy({}, { set: (_t, k, v) => { if (k === 'words') { line.id = v; lines.push(line); } if (k === 'leaving') line.gone = true; return true; } }), style: {}, children: [], classList: { toggle: () => undefined }, offsetHeight: 24, append: () => undefined, setAttribute: () => undefined, remove: () => { line.gone = true; }, animate: () => ({ finished: Promise.resolve() }) };
      return el;
    };
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('document', { createElement: node });
    try {
      const say = mountSay({ game: { append: () => undefined, querySelectorAll: () => [] } as unknown as HTMLElement, lively: () => true, place: () => ({ x: 0, top: 0, board: 90, width: 300, small: false }) });
      const w = (id: 'aim' | 'grow' | 'toss') => ({ id, text: FIRST_WORDS[id] }), up = () => lines.filter((l) => !l.gone).map((l) => l.id);
      say.sync(w('aim'));
      expect(up()).toEqual(['aim']);
      vi.advanceTimersByTime(300);
      say.sync(w('grow'));
      say.sync(w('grow'));
      expect(up()).toEqual(['aim']);
      for (let i = 0; i < 120 && !up().includes('grow'); i++) { vi.advanceTimersByTime(50); say.sync(w('grow')); expect(up().length).toBeLessThanOrEqual(1); }
      expect(up()).toEqual(['grow']);
      say.sync(null); say.sync(null);
      vi.advanceTimersByTime(900);
      expect(up()).toEqual(['grow']);
      vi.advanceTimersByTime(4000);
      expect(up()).toEqual([]);
      say.sync(w('grow')); // the same step comes round again: it has been said
      vi.advanceTimersByTime(3000);
      expect(lines.map((l) => l.id)).toEqual(['aim', 'grow']);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });

  // The random player found it (walk 1, 2026-12-31): the menu opened over the first game, a look came due, and there was no board to measure.
  it('a line whose board has gone off the screen keeps its place and says nothing wrong', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    let there: { x: number; top: number; board: number; width: number; small: boolean } | null = null;
    const made: any[] = [], node = (): any => { const el: any = { dataset: {}, style: {}, children: [], classList: { toggle: () => undefined }, offsetHeight: 24, append: () => undefined, setAttribute: () => undefined, remove: () => undefined, animate: () => ({ finished: Promise.resolve() }) }; made.push(el); return el; };
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('document', { createElement: node });
    try {
      const say = mountSay({ game: { append: () => undefined, querySelectorAll: () => [] } as unknown as HTMLElement, lively: () => true, place: () => there });
      expect(() => { say.sync({ id: 'rock', text: FIRST_WORDS.rock }); }).not.toThrow();
      there = { x: 0, top: 0, board: 90, width: 300, small: false }; // the board is back: the next look seats it
      vi.advanceTimersByTime(500);
      expect(made[0]!.style.top).toBe(`${saysAt({ top: 0, board: 90, height: 24 })}px`);
      there = null;
      expect(() => { say.settle(); vi.advanceTimersByTime(3000); }).not.toThrow();
      expect(made[0]!.style.top).toBe(`${saysAt({ top: 0, board: 90, height: 24 })}px`);
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });

  it('a line follows a board that is still flying into its place, then rests', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    let board = 90;
    const made: any[] = [], node = (): any => { const el: any = { dataset: {}, style: {}, children: [], classList: { toggle: () => undefined }, offsetHeight: 24, append: () => undefined, setAttribute: () => undefined, remove: () => undefined, animate: () => ({ finished: Promise.resolve() }) }; made.push(el); return el; };
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('document', { createElement: node });
    try {
      const say = mountSay({ game: { append: () => undefined, querySelectorAll: () => [] } as unknown as HTMLElement, lively: () => true, place: () => ({ x: 0, top: 0, board, width: 300, small: false }) });
      say.sync({ id: 'rock', text: FIRST_WORDS.rock });
      const line = made[0]!;
      expect(line.style.top).toBe(`${saysAt({ top: 0, board: 90, height: 24 })}px`);
      board = 60;
      vi.advanceTimersByTime(1000);
      expect(line.style.top).toBe(`${saysAt({ top: 0, board: 60, height: 24 })}px`);
      vi.advanceTimersByTime(3000);
      expect(vi.getTimerCount()).toBe(0); // nothing keeps looking
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });
});

describe('the hand that shows the move', () => {
  it('is one smooth line that starts at the fingertip, and grows and shrinks about it', () => {
    expect(HAND.match(/M/g)).toHaveLength(1);
    expect(HAND.endsWith('Z')).toBe(true);
    const css = readFileSync(new URL('../src/first-games/first-games.css', import.meta.url), 'utf8');
    expect(css).toContain(`.first-hand { transform-origin:${TIP.x}px ${TIP.y}px; }`);
  });
});
