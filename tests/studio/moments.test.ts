// CONTENT STUDIO — the moment finder's contracts.
//
// Independent of how the library was made: every saved moment is rebuilt from its seed and action
// log with the real engine, twice, and re-checked with the same public functions; the finder is run
// again and must find the same things; and nothing in it may reach for a clock, randomness or I/O.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { apply, legalActionsForState } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { rankMoves, ANSWER_MARGIN_MIN } from '../../src/clip/puzzle.js';
import { MOMENT_KINDS, MOMENT_VERSION, difficultyFor, momentAt, rebuildMoment, satisfactionOf, verifyMoment } from '../../src/studio/moments.js';
import type { Moment } from '../../src/studio/moments.js';
import { STUDIO_LEVELS, chooseLibrary, countKinds, gamePlan, isBlitzBoard, scanGame } from '../../src/studio/finder.js';

const LIBRARY = fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url));
const SRC = fileURLToPath(new URL('../../src/studio/', import.meta.url));
const library = JSON.parse(readFileSync(LIBRARY, 'utf8')) as { version: number; games: number; moments: Moment[] };

const freeze = <T>(value: T): T => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) freeze(v);
  }
  return value;
};

describe('the saved moment library', () => {
  it('is a real library: a few hundred moments, every kind present, unique ids', () => {
    expect(library.version).toBe(MOMENT_VERSION);
    expect(library.games).toBeGreaterThanOrEqual(1000);
    expect(library.moments.length).toBeGreaterThanOrEqual(200);
    expect(new Set(library.moments.map((m) => m.id)).size).toBe(library.moments.length);
    const counts = countKinds(library.moments);
    for (const kind of MOMENT_KINDS) expect(counts[kind], kind).toBeGreaterThan(0);
    const puzzles = library.moments.filter((m) => m.kinds.includes('puzzle'));
    for (const d of ['easy', 'medium', 'hard']) expect(puzzles.filter((m) => m.difficulty === d).length, d).toBeGreaterThanOrEqual(20);
  });

  it('rebuilds every moment to the same position, twice', () => {
    for (const m of library.moments) {
      const a = rebuildMoment(m);
      const b = rebuildMoment(m);
      expect(JSON.stringify(a), m.id).toBe(JSON.stringify(b));
      expect(a.phase, m.id).toBe('ACT');
      expect(a.actor, m.id).toBe(0);
    }
  }, 120_000);

  it('holds only moments that pass the full re-check', () => {
    for (const m of library.moments) expect(verifyMoment(m), m.id).toEqual({ ok: true, reason: 'ok' });
  }, 240_000);

  it('gives every puzzle an answer that really is the best move, by a clear margin', () => {
    for (const m of library.moments.filter((x) => x.kinds.includes('puzzle'))) {
      const state = rebuildMoment(m);
      const ranked = rankMoves(state);
      expect(JSON.stringify(ranked[0]!.action), m.id).toBe(JSON.stringify(m.key));
      expect(ranked[0]!.value - (ranked[1]?.value ?? 0), m.id).toBeGreaterThanOrEqual(ANSWER_MARGIN_MIN - 1e-9);
      expect(legalActionsForState(state).some((a) => JSON.stringify(a) === JSON.stringify(m.key)), m.id).toBe(true);
    }
  }, 120_000);

  it('only shows boards any player meets: the Practice board and campaign boards 11-70', () => {
    for (const m of library.moments) expect(m.level === null || STUDIO_LEVELS.includes(m.level), m.id).toBe(true);
    expect(library.moments.some((m) => m.level === null)).toBe(true);
    expect(library.moments.some((m) => isBlitzBoard(m.level))).toBe(true);
  });

  it('keeps honest facts: a comeback was behind and wins; a near miss cannot be played', () => {
    for (const m of library.moments) {
      const before = rebuildMoment(m);
      const after = apply(before, m.key);
      if (m.kinds.includes('comeback')) {
        expect(m.metrics.scoreBefore[1] - m.metrics.scoreBefore[0], m.id).toBeGreaterThanOrEqual(3);
        expect(m.metrics.wins || m.metrics.finalTurnWin, m.id).toBe(true);
        if (m.metrics.wins) expect(after.result?.winner, m.id).toBe(0);
      }
      if (m.kinds.includes('nearMiss')) {
        expect(m.missing, m.id).toBeTruthy();
        expect(m.missing!.swing - m.metrics.swing, m.id).toBeGreaterThanOrEqual(5);
      }
      if (m.kinds.includes('howTo')) {
        expect(m.key.t, m.id).toBe('Bloom');
        expect(m.then?.t, m.id).toBe('MegaBomb');
      }
    }
  }, 120_000);
});

describe('the finder', () => {
  it('is deterministic: the same game gives the same moments', () => {
    const plan = gamePlan(0x5ac0ffee, 4);
    const a = scanGame(plan);
    const b = scanGame(plan);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.positions).toBeGreaterThan(5);
    for (const m of a.moments) expect(verifyMoment(m), m.id).toEqual({ ok: true, reason: 'ok' });
  }, 120_000);

  it('mixes the Practice board with campaign boards and swaps the two Hard bots', () => {
    const plans = Array.from({ length: 30 }, (_, i) => gamePlan(1, i));
    expect(plans.filter((p) => p.level === null).length).toBe(10);
    expect(new Set(plans.map((p) => p.level)).size).toBeGreaterThan(15);
    expect(new Set(plans.map((p) => p.seed)).size).toBe(30);
    expect(plans[0]!.bots).toEqual([9, 8]);
    expect(plans[1]!.bots).toEqual([8, 9]);
  });

  it('never changes the position it reads', () => {
    for (const m of library.moments.slice(0, 12)) {
      const state = freeze(rebuildMoment(m)) as State;
      expect(() => momentAt(state, true)).not.toThrow();
    }
  }, 60_000);

  it('touches no clock, no randomness and no I/O', () => {
    const files = readdirSync(SRC).filter((n) => n.endsWith('.ts'));
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const name of files) {
      const source = readFileSync(SRC + name, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const banned of ['Math.random', 'Date.now', 'new Date', 'performance.', 'setTimeout', 'setInterval', 'fetch(', "from 'node:", 'localStorage', 'document.', 'window.']) {
        expect(source.includes(banned), `${name} uses ${banned}`).toBe(false);
      }
      expect(/from '\.\.\/\.\.\/web\//.test(source), `${name} imports the web app`).toBe(false);
    }
  });

  it('scores satisfaction by swing, tiles, gold, readability and surprise', () => {
    const base = { swing: 4, changed: 3, gold: 0, hand: 6, tiles: 15, margin: 3, wins: false };
    const s = satisfactionOf(base);
    expect(satisfactionOf({ ...base, swing: 9 })).toBeGreaterThan(s);
    expect(satisfactionOf({ ...base, changed: 8 })).toBeGreaterThan(s);
    expect(satisfactionOf({ ...base, gold: 2 })).toBeGreaterThan(s);
    expect(satisfactionOf({ ...base, hand: 4 })).toBeGreaterThan(s);
    expect(satisfactionOf({ ...base, margin: 9 })).toBeGreaterThan(s);
    expect(satisfactionOf({ ...base, wins: true })).toBeGreaterThan(s);
    expect(satisfactionOf(base, 2)).toBeLessThan(s);
    expect(satisfactionOf({ swing: 99, changed: 99, gold: 9, hand: 3, tiles: 15, margin: 99, wins: true })).toBeLessThanOrEqual(100);
  });

  it('labels difficulty by how many wrong moves look plausible', () => {
    expect([0, 1, 2, 4, 5, 40].map(difficultyFor)).toEqual(['easy', 'easy', 'medium', 'medium', 'hard', 'hard']);
  });

  it('chooses a library without repeats and without one board taking over', () => {
    const chosen = chooseLibrary(library.moments);
    expect(new Set(chosen.map((m) => m.id)).size).toBe(chosen.length);
    const blasts = chosen.filter((m) => m.kinds.includes('blast'));
    const perBoard = new Map<string, number>();
    for (const m of blasts) perBoard.set(String(m.level), (perBoard.get(String(m.level)) ?? 0) + 1);
    expect(Math.max(...perBoard.values())).toBeLessThanOrEqual(12);
  });
});
