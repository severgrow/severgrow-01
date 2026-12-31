// SMALL SURPRISES (surprises/; owner, 2026-12-31: "some mini random things around that rise curiosity ... not too often").
import { describe, expect, it } from 'vitest';
import { KANJI, BEAT, atCut, atTurn, kanjiFor, landWalk, onTheBeat, strokes, traced } from '../src/surprises/plan.js';
import { streamSection } from '../../src/music/render.js';

describe('how often', () => {
  it('about one match in three writes, one in three hums, one in three is quiet, never two in a match', () => {
    const seen = { sky: 0, hum: 0, none: 0 };
    for (let seed = 1; seed <= 900; seed++) {
      const got = Array.from({ length: 14 }, (_, i) => atTurn({ seed: seed * 7919, level: 12, turn: i + 1, left: 30 })).filter(Boolean);
      expect(got.length).toBeLessThanOrEqual(1);
      seen[(got[0] as 'sky' | 'hum' | undefined) ?? 'none']++;
    }
    for (const n of Object.values(seen)) { expect(n).toBeGreaterThan(230); expect(n).toBeLessThan(370); }
  });
  it('never near the end of a game, and the same match always gets the same one', () => {
    for (let seed = 1; seed < 200; seed++) for (let turn = 1; turn < 9; turn++) {
      expect(atTurn({ seed, level: 0, turn, left: 6 })).toBeNull();
      expect(atTurn({ seed, level: 0, turn, left: 20 })).toBe(atTurn({ seed, level: 0, turn, left: 20 }));
    }
  });
  it('everybody meets each of them once in the first three games', () => {
    const at = (level: number) => Array.from({ length: 9 }, (_, i) => atTurn({ seed: 97001, level, turn: i + 1, left: 3 })).filter(Boolean);
    expect([at(1), at(2), at(3)]).toEqual([['sky'], ['hum'], []]);
    expect(atCut({ seed: 97002, level: 2, turn: 3, tiles: 3, mine: false })).toBe('slip');
    expect(atCut({ seed: 97003, level: 3, turn: 5, tiles: 7, mine: false })).toBe('slip');
    expect(atCut({ seed: 97002, level: 2, turn: 2, tiles: 2, mine: true })).toBeNull();
  });
  it('the picture slips only for a big cut, about one in eight', () => {
    let n = 0;
    for (let seed = 1; seed <= 800; seed++) {
      expect(atCut({ seed, level: 0, turn: 4, tiles: 5, mine: false })).toBeNull();
      if (atCut({ seed, level: 0, turn: 4, tiles: 7, mine: false })) n++;
    }
    expect(n).toBeGreaterThan(60); expect(n).toBeLessThan(145);
  });
});

describe('the sky writes', () => {
  it('every character is whole: each dot in one stroke, once', () => {
    for (const [char, rows] of KANJI) {
      expect(rows, char).toMatch(/^[0-9a-f]{64}$/);
      const lit = [...rows].reduce((n, c) => n + parseInt(c, 16).toString(2).replaceAll('0', '').length, 0);
      const all = strokes(rows, 7).flat();
      expect(all).toHaveLength(lit);
      expect(new Set(all.map((d) => `${d.x},${d.y}`)).size).toBe(lit);
      expect(all).toEqual(traced(rows));
    }
    expect(kanjiFor(5, 1)[0]).toBe('芽');
    expect(new Set(Array.from({ length: 200 }, (_, i) => kanjiFor(i)[0])).size).toBe(KANJI.length);
  });
});

describe('in time with the melody', () => {
  it('takes the melody\'s own next notes', () => {
    expect(onTheBeat([.05, .5, .9, 1.4, 1.8], 3)).toEqual([.5, .9, 1.4]);
  });
  it('never faster than five a second, never waits for a tune that is resting, always enough', () => {
    for (const notes of [null, [], [.2, .22, .3, .9], [.2, 20, 21]]) {
      const at = onTheBeat(notes, 7);
      expect(at).toHaveLength(7);
      at.forEach((t, i) => i && expect(t - at[i - 1]!).toBeGreaterThanOrEqual(BEAT.least));
      expect(at.at(-1)!).toBeLessThan(BEAT.longest + 7 * BEAT.gap);
    }
  });
  it('a section of the game\'s music says when its notes are', () => {
    const { notes, seconds } = streamSection(7, 1, 8000, { style: 'game' });
    expect(notes.length).toBeGreaterThan(4);
    expect(Math.max(...notes)).toBeLessThan(seconds * 1000);
    expect([...notes].sort((a, b) => a - b)).toEqual(notes);
  });
});

describe('the land hums', () => {
  it('walks over my own tiles only, from home, each next to the last', () => {
    const way = landWalk('-1,2', new Set(['-1,2', '-1,1', '0,0', '1,-1', '-2,2', '3,-3']));
    expect(way).toEqual(['-1,2', '-1,1', '0,0', '1,-1']);
  });
});
