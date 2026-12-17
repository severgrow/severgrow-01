// STEREO (AAA pass item 1, owner 2026-12-16: "queue those yeah"): a sound comes from where it happens
// on the board. A tile landing on the left of the board is heard a little to the left; the piles
// from where they sit. Subtle: the edge of the board is never more than STEREO_WIDTH from the centre,
// so both ears always hear every sound (a single earbud or a phone speaker loses nothing).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { STEREO_WIDTH, boardPan, boardPanOf, panAcross, panOnScreen } from '../src/ui/stereo.js';
import { centerOf } from '../src/ui/geom.js';
import { getOrient, getRotation, setOrient, setRotation } from '../src/logic/orient.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

describe('where a sound sits', () => {
  it('subtle: the edges reach a third of the way, never a hard side', () => {
    expect(STEREO_WIDTH).toBeGreaterThanOrEqual(0.25);
    expect(STEREO_WIDTH).toBeLessThanOrEqual(0.4);
  });

  it('left edge, centre and right edge of a span', () => {
    expect(panAcross(0, 0, 100)).toBeCloseTo(-STEREO_WIDTH, 9);
    expect(panAcross(50, 0, 100)).toBe(0);
    expect(panAcross(100, 0, 100)).toBeCloseTo(STEREO_WIDTH, 9);
    expect(panAcross(75, 0, 100)).toBeCloseTo(STEREO_WIDTH / 2, 2);
  });

  it('outside the span stays at the edge; no span or no number is the centre', () => {
    expect(panAcross(-40, 0, 100)).toBeCloseTo(-STEREO_WIDTH, 9);
    expect(panAcross(400, 0, 100)).toBeCloseTo(STEREO_WIDTH, 9);
    expect(panAcross(5, 10, 10)).toBe(0);
    expect(panAcross(Number.NaN, 0, 100)).toBe(0);
  });

  it('on screen: across the window', () => {
    expect(panOnScreen(0, 390)).toBeCloseTo(-STEREO_WIDTH, 9);
    expect(panOnScreen(195, 390)).toBe(0);
    expect(panOnScreen(390, 390)).toBeCloseTo(STEREO_WIDTH, 9);
    expect(panOnScreen(10, 0)).toBe(0);
  });

  it('on the board: the board\'s own left and right edges, as the board is drawn', () => {
    const keys = ['-3,0', '-2,0', '-1,0', '0,0', '1,0', '2,0', '3,0', '0,-2', '0,2'];
    const xs = keys.map((k) => centerOf(k).x);
    const leftKey = keys[xs.indexOf(Math.min(...xs))]!;
    const rightKey = keys[xs.indexOf(Math.max(...xs))]!;
    expect(boardPan(keys, leftKey)).toBeCloseTo(-STEREO_WIDTH, 9);
    expect(boardPan(keys, rightKey)).toBeCloseTo(STEREO_WIDTH, 9);
    expect(Math.abs(boardPan(keys, '0,0'))).toBeLessThan(STEREO_WIDTH / 2);
    expect(boardPan([], '0,0')).toBe(0);
  });

  it('the board turned or re-oriented mid-match (same keys): its edges follow, never the old ones', () => {
    const keys = ['-3,0', '-2,0', '-1,0', '0,0', '1,0', '2,0', '3,0', '0,-2', '0,2', '2,-3'];
    const was = { o: getOrient(), r: getRotation() };
    try {
      for (const o of ['pointy', 'flat'] as const) {
        setOrient(o);
        for (let r = 0; r < 6; r++) {
          setRotation(r);
          const xs = keys.map((k) => centerOf(k).x);
          const leftKey = keys[xs.indexOf(Math.min(...xs))]!;
          const rightKey = keys[xs.indexOf(Math.max(...xs))]!;
          expect(boardPan(keys, leftKey), `${o} ${r} left`).toBeCloseTo(-STEREO_WIDTH, 9);
          expect(boardPan(keys, rightKey), `${o} ${r} right`).toBeCloseTo(STEREO_WIDTH, 9);
        }
      }
    } finally { setOrient(was.o); setRotation(was.r); }
  });

  it('a group of tiles (a Bloom, a Blast) sits at its middle', () => {
    const keys = ['-3,0', '-2,0', '-1,0', '0,0', '1,0', '2,0', '3,0'];
    const one = boardPan(keys, '-3,0');
    expect(boardPanOf(keys, ['-3,0'])).toBeCloseTo(one, 9);
    expect(boardPanOf(keys, ['-3,0', '3,0'])).toBeCloseTo(0, 2);
    expect(boardPanOf(keys, [])).toBe(0);
  });
});

describe('the board\'s sounds are placed where they happen', () => {
  const steps = read('../src/app/step-player.ts');
  const paint = read('../src/app/bloom-paint.ts');

  it('every tile that lands is placed by its tile', () => {
    expect(steps).toMatch(/sound\.from\(pan, \(\) => sound\.placeTop\(/);
    expect(steps).toMatch(/sound\.from\(pan, \(\) => sound\.place\(/);
    expect(steps).toMatch(/sound\.from\(pan, \(\) => sound\.bloomTile\(/);
  });

  it('a Bloom\'s ring, a Blast, a Bomb and a strengthened tile are placed by where they hit', () => {
    expect(steps).toMatch(/sound\.from\(boardPanOf\(board\.boardKeys, step\.tiles\.map\(\(t\) => t\.key\)\), \(\) => sound\.bloom\(/);
    expect(steps).toMatch(/sound\.from\(boardPan\(board\.boardKeys, step\.target\), \(\) => sound\.megaBomb\(/);
    expect(steps).toMatch(/sound\.from\(boardPan\(board\.boardKeys, step\.target\), \(\) => sound\.fruit\(/);
    expect(steps).toMatch(/sound\.from\(boardPan\(board\.boardKeys, step\.key\), \(\) => sound\.strengthen\(/);
  });

  it('the piles are heard from where they sit, from boxes already measured (no extra layout)', () => {
    expect(steps).toMatch(/sound\.from\(panOnScreen\(sourceRect\.left \+ sourceRect\.width \/ 2, innerWidth\), \(\) => sound\.draw\(/);
    expect(steps).toMatch(/const throwPan = panOnScreen\(to\.left \+ to\.width \/ 2, innerWidth\)/);
    expect(steps.match(/sound\.from\(throwPan, \(\) => sound\.throw\(true\)\)/g)?.length).toBe(3);
  });

  it('painting a Bloom and touching a tile are placed by that tile', () => {
    expect(paint).toMatch(/sound\.from\(key \? boardPan\(board\.boardKeys, key\) : 0, \(\) => sound\.paint\(/);
    expect(paint.match(/sound\.from\(boardPan\(board\.boardKeys, key\), \(\) => sound\.hexSelect\(\)\)/g)?.length).toBeGreaterThanOrEqual(2);
  });
});
