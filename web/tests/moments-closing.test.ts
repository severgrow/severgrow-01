// THE SECONDS BEFORE A SURROUND FINISH (owner, 2026-12-21: "Yeah so those 5"). When a home is
// surrounded the Surround's four beats play for about two seconds, and with the picture homes
// almost nothing on the board showed it. Now the board holds its breath: everything but the
// surrounded home dims, the winner's land pours into it from the tiles around it, each as what it
// is, and the home's own light goes out. No beat is longer than it was. Pure or on stand-ins here;
// the look in a real browser is web/e2e/moments-film.ts's job.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLOSING_DARK, CLOSING_PIECES, closingPieces, closingVeil, veilPath, veilStops } from '../src/moments/closing.js';
import { BREAK_PIECES, POINTY_DIRECTIONS } from '../src/moments/break.js';
import { mountMoments } from '../src/moments/mount.js';
import { TERRITORY_IDS } from '../src/ui/forestAsh.js';
import type { TerritoryId } from '../src/ui/forestAsh.js';
import { SKIN_INK } from '../src/ui/skin-ink.js';
import { feelGradientId, SKIN_FEEL } from '../src/ui/skin-feel.js';
import { accentFor } from '../src/ui/skin-accent.js';
import { strangleFinish } from '../src/logic/landmark.js';

const at = (k: Keyframe) => {
  const m = /translate\((-?[\d.]+)px,(-?[\d.]+)px\)/.exec(String(k.transform));
  return { x: Number(m![1]), y: Number(m![2]) };
};
const sizeOf = (k: Keyframe) => Number(/scale\((-?[\d.]+),(-?[\d.]+)\)/.exec(String(k.transform))![2]);
const BEATS = { pulse: 380, hold: 260, smother: 820, bloom: 480 };

describe('the winner\'s land pours into the surrounded home', () => {
  it('every set pours its own material, lit by the gradients its landings already use', () => {
    for (const id of TERRITORY_IDS) {
      const plan = closingPieces(id, 100, 100, { x: 52, y: 0 }, 800, 0);
      expect(plan.length, id).toBe(2);
      for (const p of plan) {
        expect(p.d.length, id).toBeGreaterThan(0);
        expect(SKIN_FEEL[id].colours.map((_, tone) => `url(#${feelGradientId(id, tone)})`), id).toContain(p.fill);
        expect(Number(p.frames[0]!.opacity), id).toBe(0);
        expect(Number(p.frames.at(-1)!.opacity), id).toBe(0);
        for (const k of p.frames) expect(Number(k.opacity), id).toBeLessThanOrEqual(0.9);
      }
    }
  });

  it('a piece travels INTO the home: it ends near the home, never past it, and never leaves the way it came', () => {
    for (const id of TERRITORY_IDS) {
      for (const to of POINTY_DIRECTIONS) {
        const step = Math.hypot(to.x, to.y);
        for (const p of closingPieces(id, 0, 0, to, 800, 0)) {
          const end = at(p.frames.at(-1)!);
          const along = (end.x * to.x + end.y * to.y) / step;
          expect(along, id).toBeGreaterThan(step * 0.7);
          expect(along, id).toBeLessThanOrEqual(step);
          // nothing wanders off sideways at the end: it lands on the home
          expect(Math.abs((end.x * -to.y + end.y * to.x) / step), id).toBeLessThan(2);
          for (const k of p.frames) {
            const here = at(k);
            // a small lift away first (the breath in), never more than a tenth of the way
            expect((here.x * to.x + here.y * to.y) / step, id).toBeGreaterThan(-step * 0.1);
          }
        }
      }
    }
  });

  it('is drawn in: slow to leave, fast to arrive, and it shrinks as the home takes it', () => {
    for (const id of TERRITORY_IDS) {
      const to = { x: 52, y: 0 };
      const [p] = closingPieces(id, 0, 0, to, 800, 0);
      const mid = p!.frames.find((k) => Number(k.offset) >= 0.4)!;
      // by two fifths of its life it has covered less than a third of the way
      expect(at(mid).x, id).toBeLessThan(52 * 0.34);
      expect(sizeOf(p!.frames.at(-1)!), id).toBeLessThan(sizeOf(p!.frames[1]!));
    }
  });

  it('is the same every time and follows the game speed and the beat it is given', () => {
    const a = closingPieces('sakura', 10, 20, { x: 0, y: 52 }, 800, 3);
    expect(closingPieces('sakura', 10, 20, { x: 0, y: 52 }, 800, 3)).toEqual(a);
    const slow = closingPieces('sakura', 10, 20, { x: 0, y: 52 }, 1600, 3);
    expect(slow[0]!.ms).toBe(a[0]!.ms * 2);
    // the whole pour fits inside the beat: the last piece of the sixth tile has landed by its end
    for (let i = 0; i < 6; i++) for (const p of closingPieces('void', 0, 0, { x: 52, y: 0 }, 800, i)) expect(p.delay + p.ms).toBeLessThanOrEqual(800);
    const source = readFileSync(new URL('../src/moments/closing.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/Math\.random|Date\.now|requestAnimationFrame|setInterval|setTimeout/);
    // a new set needs nothing here either: no table by set
    expect(source).not.toMatch(/Record<TerritoryId,/);
  });

  it('never more pieces than one Bomb\'s break', () => {
    expect(CLOSING_PIECES).toBeLessThanOrEqual(BREAK_PIECES);
  });
});

describe('the board holds its breath', () => {
  it('the veil comes down over the closing beat, holds, and has lifted when the Surround\'s beats end', () => {
    const veil = closingVeil(BEATS);
    expect(veil.ms).toBe(380 + 260 + 820 + 480);
    expect(veil.frames[0]).toEqual({ offset: 0, opacity: 0 });
    expect(veil.frames.at(-1)).toEqual({ offset: 1, opacity: 0 });
    const down = veil.frames[1]!, up = veil.frames[2]!;
    expect(Number(down.offset) * veil.ms).toBeCloseTo(380, 0);
    expect(Number(up.offset) * veil.ms).toBeCloseTo(380 + 260 + 820, 0);
    expect(down.opacity).toBe(1);
    expect(up.opacity).toBe(1);
    // opacity only: nothing else is animated
    for (const k of veil.frames) expect(Object.keys(k).sort()).toEqual(['offset', 'opacity']);
  });

  it('adds no time: it lasts exactly as long as the beats the Surround already had, at every speed', () => {
    for (const speed of [0.5, 1, 2]) {
      const beats = strangleFinish({ speed, reduceMotion: false }, 'volcano');
      const total = beats.reduce((n, b) => n + b.ms, 0);
      const ms = (k: string) => beats.filter((b) => b.k === k).reduce((n, b) => n + b.ms, 0);
      expect(closingVeil({ pulse: ms('pulse'), hold: ms('hold'), smother: ms('smother'), bloom: ms('bloom') }).ms).toBe(total);
    }
  });

  it('with Reduce motion (one short beat) it still fades in and out, never a hard switch', () => {
    const [only] = strangleFinish({ speed: 1, reduceMotion: true }, 'tree');
    const veil = closingVeil({ pulse: 0, hold: 0, smother: only!.ms, bloom: 0 });
    expect(veil.ms).toBe(only!.ms);
    expect(Number(veil.frames[1]!.offset)).toBeGreaterThan(0.2);
    expect(Number(veil.frames[2]!.offset)).toBeLessThan(0.8);
  });

  it('never dims the surrounded home or the tiles around it, and never more than half', () => {
    expect(CLOSING_DARK).toBeLessThanOrEqual(0.5);
    const stops = veilStops(52);
    expect(stops[0]).toMatchObject({ offset: 0, opacity: 0 });
    // clear to past the far edge of the six tiles around the home (1.5 steps from its centre)
    const clear = stops.filter((s) => s.opacity === 0).at(-1)!;
    expect(clear.offset * stops.reach).toBeGreaterThanOrEqual(52 * 1.5);
    expect(Math.max(...stops.map((s) => s.opacity))).toBe(CLOSING_DARK);
    // and it reaches a home on the far side of the board
    expect(stops.reach).toBeGreaterThanOrEqual(52 * 6.5);
    for (let i = 1; i < stops.length; i++) {
      expect(stops[i]!.offset).toBeGreaterThan(stops[i - 1]!.offset);
      expect(stops[i]!.opacity).toBeGreaterThanOrEqual(stops[i - 1]!.opacity);
    }
  });

  it('is ONE shape made of the board\'s own cells: nothing outside the board is dimmed', () => {
    const hex = (x: number, y: number) => [[x, y - 30], [x + 26, y - 15], [x + 26, y + 15], [x, y + 30], [x - 26, y + 15], [x - 26, y - 15]] as const;
    const d = veilPath([hex(0, 0), hex(52, 0), hex(26, 45)]);
    expect(d.match(/M/g)!.length).toBe(3);
    expect(d.match(/Z/g)!.length).toBe(3);
    expect(d).toContain('M0,-30');
    expect(veilPath([])).toBe('');
  });
});

type Fake = { tag: string; attrs: Record<string, string | number>; removed: boolean; frames: Keyframe[]; options: KeyframeAnimationOptions; finish: () => void };
const KEYS: Record<string, { x: number; y: number }> = {
  home: { x: 0, y: 0 },
  ...Object.fromEntries(POINTY_DIRECTIONS.map((d, i) => [`n${i}`, { x: d.x, y: d.y }])),
};
const rig = (o: { on?: boolean; motion?: number; budget?: number; sides?: readonly [TerritoryId, TerritoryId] } = {}) => {
  const made: Fake[] = [];
  const accents: [string, number][] = [];
  const veils: { x: number; y: number }[] = [];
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
    corners: (key) => { const c = KEYS[key] ?? { x: 400, y: 400 }; return [[c.x, c.y - 30], [c.x + 26, c.y], [c.x, c.y + 30]]; },
    motion: () => o.motion ?? 1,
    timeScale: () => 1,
    sides: () => o.sides ?? ['sakura', 'ash'],
    accent: (kind, delay) => { accents.push([kind, delay]); },
    budget,
    paint: () => undefined,
    paintVeil: (_fx, mid) => { veils.push(mid); },
    make: (tag, attrs) => {
      const node: Fake = { tag, attrs, removed: false, frames: [], options: {}, finish: () => undefined };
      const el = {
        remove: () => { node.removed = true; },
        animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => {
          node.frames = frames;
          node.options = options;
          let done!: () => void;
          const finished = new Promise<void>((resolve) => { done = resolve; });
          node.finish = done;
          return { finished };
        },
      };
      made.push(node);
      return el as unknown as Element;
    },
  });
  return { moments, made, accents, veils, left: () => left };
};
const RING = ['n0', 'n1', 'n2', 'n3', 'n4', 'n5'];
const CELLS = ['home', ...RING, 'far'];
const close = (r: ReturnType<typeof rig>, o: Partial<Parameters<ReturnType<typeof rig>['moments']['closeIn']>[0]> = {}) =>
  r.moments.closeIn({ home: 'home', byMe: true, ring: RING, cells: CELLS, beats: BEATS, draw: true, ...o });

describe('the build-up on the board', () => {
  it('does nothing at all where the switch is off (live keeps today\'s Surround)', () => {
    const r = rig({ on: false });
    expect(close(r)).toBe(false);
    expect(r.made).toEqual([]);
    expect(r.accents).toEqual([]);
    expect(r.left()).toBe(60);
  });

  it('one veil over the board\'s cells, centred on the surrounded home, for exactly the Surround\'s beats', () => {
    const r = rig();
    expect(close(r)).toBe(true);
    const veils = r.made.filter((n) => n.attrs.class === 'moment-veil');
    expect(veils.length).toBe(1);
    expect(veils[0]!.tag).toBe('path');
    expect(String(veils[0]!.attrs.d).match(/M/g)!.length).toBe(CELLS.length);
    expect(veils[0]!.options.duration).toBe(1940);
    expect(r.veils).toEqual([{ x: 0, y: 0 }]);
    // the veil is under everything else the moment draws
    expect(r.made[0]).toBe(veils[0]);
  });

  it('the WINNER\'s land pours in: my set when I close the ring, the opponent\'s when my home falls', () => {
    const mine = rig();
    close(mine);
    const pieces = mine.made.filter((n) => n.attrs.class === 'skin-feel');
    expect(pieces.length).toBe(CLOSING_PIECES);
    for (const p of pieces) expect(String(p.attrs.fill)).toContain('sakura');
    expect(mine.accents).toEqual([[accentFor('sakura'), (380 + 260) / 1000]]);
    // each piece starts on its own ring tile and waits for the smother beat
    for (const p of pieces) expect(Number(p.options.delay)).toBeGreaterThanOrEqual(380 + 260);
    for (const p of pieces) expect(Number(p.options.delay) + Number(p.options.duration)).toBeLessThanOrEqual(380 + 260 + 820);

    const theirs = rig();
    close(theirs, { byMe: false });
    for (const p of theirs.made.filter((n) => n.attrs.class === 'skin-feel')) expect(String(p.attrs.fill)).toContain('ash');
    expect(theirs.accents[0]![0]).toBe(accentFor('ash'));
  });

  it('the taken home keeps a glow in the winner\'s ink', () => {
    const r = rig();
    close(r);
    const glows = r.made.filter((n) => n.attrs.class === 'moment-glow');
    expect(glows.length).toBe(1);
    expect(glows[0]!.attrs).toMatchObject({ cx: 0, cy: 0, fill: 'url(#moment-glow-sakura)' });
    expect(SKIN_INK.sakura).toMatch(/^#/);
    expect(Number(glows[0]!.options.delay)).toBeGreaterThan(380 + 260);
  });

  it('a ring of fewer tiles pours from those tiles only, two pieces each', () => {
    const r = rig();
    close(r, { ring: ['n0', 'n3'] });
    expect(r.made.filter((n) => n.attrs.class === 'skin-feel').length).toBe(4);
  });

  it('takes its pieces from the shared budget and gives each back; the veil and the glow remove themselves', async () => {
    const r = rig({ budget: 5 });
    close(r);
    const pieces = r.made.filter((n) => n.attrs.class === 'skin-feel');
    expect(pieces.length).toBe(5);
    expect(r.left()).toBe(0);
    for (const n of r.made) n.finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(r.left()).toBe(5);
    for (const n of r.made) expect(n.removed).toBe(true);
  });

  it('with Reduce motion or Effects Low nothing flies: the veil and the glow alone, opacity only', () => {
    const still = rig({ motion: 0 });
    close(still);
    const low = rig();
    close(low, { draw: false });
    for (const r of [still, low]) {
      expect(r.made.map((n) => n.attrs.class).sort()).toEqual(['moment-glow', 'moment-veil']);
      for (const n of r.made) for (const k of n.frames) expect(Object.keys(k).sort()).toEqual(['offset', 'opacity']);
      expect(r.left()).toBe(60);
    }
  });

  it('the surrounded home\'s own light goes out, and stays out on the final board (styles, test path only)', () => {
    const css = readFileSync(new URL('../src/moments/moments.css', import.meta.url), 'utf8');
    const rule = /:root\[data-moments\] \.landmark\.strangled \.lm-art\s*\{([^}]*)\}/.exec(css);
    expect(rule, 'the rule is scoped to the test-only switch').not.toBeNull();
    expect(rule![1]).toMatch(/opacity:\s*0?\.\d+/);
    expect(rule![1]).toMatch(/transition:/);
    // no filter, no blur, no endless animation
    expect(css).not.toMatch(/filter|blur|infinite/);
    // every rule in the file is behind the switch
    for (const selector of css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+(?=\{)/g) ?? []) expect(selector.trim()).toMatch(/^:root\[data-moments\]/);
  });

  it('the page wears the switch only where the moments are on', () => {
    const marks: string[] = [];
    const root = { dataset: {} as Record<string, string> };
    mountMoments({ on: () => true, fx: () => null, motion: () => 1, timeScale: () => 1, accent: () => undefined, budget: { take: (n) => n, free: () => undefined }, root: () => root });
    marks.push(root.dataset.moments ?? '');
    const off = { dataset: {} as Record<string, string> };
    mountMoments({ on: () => false, fx: () => null, motion: () => 1, timeScale: () => 1, accent: () => undefined, budget: { take: (n) => n, free: () => undefined }, root: () => off });
    expect(marks).toEqual(['1']);
    expect(off.dataset.moments).toBeUndefined();
  });
});
