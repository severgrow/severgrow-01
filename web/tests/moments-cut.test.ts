// THE CUT, EACH TILE AS WHAT IT IS (owner, 2026-12-21: "Yeah so those 5"). A cut-off tile darkened,
// flattened and dropped the same way whatever it was made of, with one grey mote on the big cuts.
// Now a cut-off tile lets go of its own material as it falls (petals, embers, stars...), thrown AWAY
// from the cut. The Cut is the game's costliest moment, so this is capped hard and takes the place
// of the grey motes instead of adding to them. Pure or on stand-ins here; the look and the cost in a
// real browser are web/e2e/moments-film.ts's and web/e2e/motion-cost.ts's job.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLAST_PIECES, CUT_BIG, CUT_BIG_SIZE, CUT_PIECES, CUT_PIECES_MINE, POINTY_DIRECTIONS, cutPieces } from '../src/moments/break.js';
import { mountMoments } from '../src/moments/mount.js';
import { TERRITORY_IDS } from '../src/ui/forestAsh.js';
import type { TerritoryId } from '../src/ui/forestAsh.js';
import { feelGradientId, SKIN_FEEL } from '../src/ui/skin-feel.js';

const at = (k: Keyframe) => {
  const m = /translate\((-?[\d.]+)px,(-?[\d.]+)px\)/.exec(String(k.transform));
  return { x: Number(m![1]), y: Number(m![2]) };
};
const row = (n: number) => Array.from({ length: n }, (_, i) => ({ x: 100 + 52 * i, y: 100, away: { x: 52, y: 0 }, delay: 100 * i }));

describe('a cut-off tile lets go of its own material', () => {
  it('every set throws its own material, lit by the gradients its landings already use', () => {
    for (const id of TERRITORY_IDS) {
      const plan = cutPieces(id, row(2), 1);
      expect(plan.length, id).toBe(4);
      const fills = SKIN_FEEL[id].colours.map((_, i) => `url(#${feelGradientId(id, i)})`);
      for (const p of plan) expect(fills, id).toContain(p.fill);
    }
  });

  it('the cap: never more than CUT_PIECES in all, fewer than one Blast; two a tile while that fits, then one, then none', () => {
    expect(CUT_PIECES).toBeLessThan(BLAST_PIECES);
    expect(cutPieces('sakura', row(3), 1).length).toBe(6);
    expect(cutPieces('sakura', row(CUT_PIECES / 2), 1).length).toBe(CUT_PIECES);
    expect(cutPieces('sakura', row(CUT_PIECES / 2 + 1), 1).length).toBe(CUT_PIECES / 2 + 1);
    expect(cutPieces('sakura', row(40), 1).length).toBe(CUT_PIECES);
    expect(cutPieces('sakura', [], 1)).toEqual([]);
  });

  it('a big cut spends its pieces on the tiles that fall FIRST (nearest the cut), whatever order they are given in', () => {
    const tiles = row(40).reverse();
    const plan = cutPieces('void', tiles, 1);
    const latest = Math.max(...plan.map((p) => p.delay));
    // the first CUT_PIECES tiles fall at 0..(CUT_PIECES-1)*100 ms; a piece leaves within 40 ms of its tile
    expect(latest).toBeLessThan(CUT_PIECES * 100);
  });

  it('a piece waits for its own tile: it leaves when that tile falls, not when the cut starts', () => {
    const plan = cutPieces('forest', row(3), 1);
    expect(plan.filter((p) => p.delay < 100).length).toBe(2);
    expect(plan.filter((p) => p.delay >= 200).length).toBe(2);
    // and time stretches with the game's speed
    const slow = cutPieces('forest', row(3), 2);
    expect(slow[0]!.ms).toBeCloseTo(plan[0]!.ms * 2, 5);
  });

  it('thrown AWAY from the cut: the far piece of every tile ends on the side the cut is not', () => {
    for (const id of TERRITORY_IDS) {
      const plan = cutPieces(id, [{ x: 100, y: 100, away: { x: 52, y: 0 }, delay: 0 }], 1);
      const thrown = plan[0]!.frames.find((k) => k.offset === 0.24)!;
      expect(at(thrown).x, id).toBeGreaterThan(10);
    }
  });

  it('a big cut draws the same few pieces larger, never more of them', () => {
    const size = (tiles: number) => Math.max(...cutPieces('forest', row(tiles), 1).flatMap((p) => p.frames.map((k) => Number(/scale\([\d.]+,([\d.]+)\)/.exec(String(k.transform))![1]))));
    expect(size(CUT_BIG) / size(CUT_BIG - 1)).toBeCloseTo(CUT_BIG_SIZE, 1);
    expect(size(30)).toBeCloseTo(size(CUT_BIG), 5);
    expect(cutPieces('forest', row(30), 1).length).toBe(CUT_PIECES);
  });

  it('my own loss is quieter: a smaller cap', () => {
    expect(CUT_PIECES_MINE).toBeLessThan(CUT_PIECES);
    expect(cutPieces('sakura', row(40), 1, CUT_PIECES_MINE).length).toBe(CUT_PIECES_MINE);
  });
});

type Fake = { tag: string; attrs: Record<string, string | number>; removed: boolean; options: KeyframeAnimationOptions; finish: () => void };
const KEYS: Record<string, { x: number; y: number }> = { '0,0': { x: 100, y: 100 }, '1,0': { x: 152, y: 100 }, '2,0': { x: 204, y: 100 }, '3,0': { x: 256, y: 100 } };
const rig = (o: { on?: boolean; motion?: number; budget?: number; sides?: readonly [TerritoryId, TerritoryId] } = {}) => {
  const made: Fake[] = [];
  const accents: { kind: string; at: number; low: boolean }[] = [];
  let left = o.budget ?? 60;
  const budget = {
    take: (n: number) => { const k = Math.max(0, Math.min(n, left)); left -= k; return k; },
    free: (n: number) => { left += n; },
  };
  const moments = mountMoments({
    on: () => o.on ?? true,
    fx: () => ({}) as Element,
    centre: (key) => KEYS[key] ?? { x: 400, y: 400 },
    directions: () => POINTY_DIRECTIONS,
    motion: () => o.motion ?? 1,
    timeScale: () => 1,
    sides: () => o.sides ?? ['sakura', 'ash'],
    accent: (kind, at, low = false) => { accents.push({ kind, at, low }); },
    budget,
    paint: () => undefined,
    root: () => null,
    make: (tag, attrs) => {
      const node: Fake = { tag, attrs, removed: false, options: {}, finish: () => undefined };
      made.push(node);
      return {
        remove: () => { node.removed = true; },
        animate: (_frames: Keyframe[], options: KeyframeAnimationOptions) => {
          node.options = options;
          let done!: () => void;
          const finished = new Promise<void>((resolve) => { done = resolve; });
          node.finish = done;
          return { finished };
        },
      } as unknown as Element;
    },
  });
  return { moments, made, accents, left: () => left };
};
const TILES = [{ key: '1,0', delayMs: 300 }, { key: '2,0', delayMs: 400 }, { key: '3,0', delayMs: 500 }];

describe('the Cut on the board', () => {
  it('does nothing where the switch is off: live keeps today\'s cut (and its motes)', () => {
    const r = rig({ on: false });
    expect(r.moments.cutBreak('0,0', TILES, false)).toBe(false);
    expect(r.made).toEqual([]);
  });

  it('THEIR tiles cut: their set\'s material, two a tile, each waiting for its tile, all counted against the shared budget', () => {
    const r = rig({ sides: ['sakura', 'ash'] });
    expect(r.moments.cutBreak('0,0', TILES, false)).toBe(true);
    expect(r.made.length).toBe(6);
    for (const n of r.made) {
      expect(n.tag).toBe('path');
      expect(n.attrs.class).toBe('skin-feel');
      expect(String(n.attrs.fill)).toContain('ash');
      expect(Number(n.options.delay)).toBeGreaterThanOrEqual(300);
    }
    expect(r.left()).toBe(54);
    // the set speaks once under the cut's own snap, as its first tile falls
    expect(r.accents).toEqual([{ kind: 'crackle', at: 0.3, low: false }]);
  });

  it('a big cut speaks twice, the second time lower; my own loss once, low', () => {
    const big = Array.from({ length: CUT_BIG }, (_, i) => ({ key: `${i + 1},0`, delayMs: 300 + 100 * i }));
    const theirs = rig({ sides: ['sakura', 'ash'] });
    theirs.moments.cutBreak('0,0', big, false);
    expect(theirs.accents.map((a) => a.low)).toEqual([false, true]);
    expect(theirs.accents[1]!.at).toBeGreaterThan(theirs.accents[0]!.at);
    const mine = rig({ sides: ['void', 'ash'] });
    mine.moments.cutBreak('0,0', big, true);
    expect(mine.accents).toEqual([{ kind: 'chime', at: 0.3, low: true }]);
    // nothing is heard where nothing is drawn: the old cut has its own sounds
    const off = rig({ on: false });
    off.moments.cutBreak('0,0', big, false);
    expect(off.accents).toEqual([]);
  });

  it('MY tiles cut: my set\'s material, under the quieter cap', () => {
    const r = rig({ sides: ['void', 'ash'] });
    const many = Array.from({ length: 30 }, (_, i) => ({ key: `${i + 1},0`, delayMs: 100 * i }));
    expect(r.moments.cutBreak('0,0', many, true)).toBe(true);
    expect(r.made.length).toBe(CUT_PIECES_MINE);
    for (const n of r.made) expect(String(n.attrs.fill)).toContain('void');
  });

  it('every piece gives its place back when it ends, and leaves nothing on the board', async () => {
    const r = rig({ budget: 4 });
    r.moments.cutBreak('0,0', TILES, false);
    expect(r.made.length).toBe(4);
    for (const n of r.made) n.finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(r.left()).toBe(4);
    for (const n of r.made) expect(n.removed).toBe(true);
  });

  it('Reduce motion, Effects Low (draw false) or no tiles: no pieces, and the answer says whether the moment took the cut', () => {
    expect(rig({ motion: 0 }).moments.cutBreak('0,0', TILES, false)).toBe(false);
    const low = rig();
    expect(low.moments.cutBreak('0,0', TILES, false, false)).toBe(false);
    expect(low.made).toEqual([]);
    expect(rig().moments.cutBreak('0,0', [], false)).toBe(false);
  });

  it('keeps no table by set (a new set needs nothing here)', () => {
    const source = readFileSync(new URL('../src/moments/break.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/Record<TerritoryId,/);
  });
});
