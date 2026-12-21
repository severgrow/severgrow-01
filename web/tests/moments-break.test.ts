// THE BIG MOMENTS, IN THE GAME'S OWN LANGUAGE (owner, 2026-12-20: "improve the generic moments into
// something special and unique to Futasaku"). First moment: a Bomb breaks the tile it lands on INTO
// WHAT THAT TILE IS MADE OF. A Garden tile bursts into leaves, a Volcano tile spits embers, an Ocean
// tile splashes, and so on for all eight sets. Everything here is pure or runs on stand-ins; the look
// in a real browser is web/e2e/moments-film.ts's job.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLAST_GLOWS, BLAST_PIECES, BREAK_NATURE, FINISH_PIECES, BREAK_PIECES, blastPieces, breakGlow, breakPieces, breakTint, natureFromFeel, natureOf, POINTY_DIRECTIONS } from '../src/moments/break.js';
import { mountMoments } from '../src/moments/mount.js';
import { TERRITORY_IDS } from '../src/ui/forestAsh.js';
import type { TerritoryId } from '../src/ui/forestAsh.js';
import { SKIN_INK } from '../src/ui/skin-ink.js';
import { feelGradientId, SKIN_FEEL } from '../src/ui/skin-feel.js';
import { accentFor } from '../src/ui/skin-accent.js';

/** Where a keyframe has moved the piece to, px from where it started. */
const at = (k: Keyframe) => {
  const m = /translate\((-?[\d.]+)px,(-?[\d.]+)px\)/.exec(String(k.transform));
  return { x: Number(m![1]), y: Number(m![2]) };
};
const sizeOf = (k: Keyframe) => Number(/scale\((-?[\d.]+),(-?[\d.]+)\)/.exec(String(k.transform))![2]);
const far = (p: { x: number; y: number }) => Math.hypot(p.x, p.y);
/** The keyframe at the end of the throw (the furthest the Bomb itself pushes the piece). */
const thrown = (frames: Keyframe[]) => frames.find((k) => k.offset === 0.24)!;

describe('a Bomb breaks a tile into what it is made of', () => {
  it('every set has its own break, in its own material', () => {
    for (const id of TERRITORY_IDS) {
      const plan = breakPieces(id, 100, 100, 1);
      expect(plan.length, id).toBe(BREAK_PIECES);
      for (const p of plan) {
        expect(p.d.length, id).toBeGreaterThan(0);
        // lit by the set's own gradients, the ones its landings already use
        expect(SKIN_FEEL[id].colours.map((_, tone) => `url(#${feelGradientId(id, tone)})`), id).toContain(p.fill);
        expect(Number(p.frames[0]!.opacity), id).toBe(0);
        expect(Number(p.frames.at(-1)!.opacity), id).toBe(0);
        for (const k of p.frames) expect(Number(k.opacity), id).toBeLessThanOrEqual(0.9);
      }
      expect(natureOf(id).how.length, id).toBeGreaterThan(8);
    }
  });

  it('never makes more pieces than the sparks it replaces, and every one finishes', () => {
    // The Bomb's burst is 18 sparks at the full budget (app/step-player.ts); the break takes two
    // thirds of them and leaves the rest to the strike itself.
    expect(BREAK_PIECES).toBeLessThanOrEqual(12);
    for (const id of TERRITORY_IDS) {
      for (const p of breakPieces(id, 0, 0, 1)) expect(p.ms + p.delay, id).toBeLessThanOrEqual(1150);
      expect(breakPieces(id, 0, 0, 1, 99).length, id).toBe(BREAK_PIECES);
      expect(breakPieces(id, 0, 0, 1, 0).length, id).toBe(0);
    }
  });

  it('the first six pieces go one to each neighbouring hex', () => {
    for (const id of TERRITORY_IDS) {
      const six = breakPieces(id, 0, 0, 1, 6);
      expect(six.length).toBe(6);
      const angles = six.map((p) => {
        const t = at(thrown(p.frames));
        // sand is thrown flat: read the direction with the flattening taken back out
        return Math.round(((Math.atan2(t.y / natureOf(id).flat, t.x) * 180) / Math.PI + 360) % 360 / 60) % 6;
      });
      expect([...angles].sort(), id).toEqual([0, 1, 2, 3, 4, 5]);
    }
  });

  it('follows the board it is on: the directions are the real neighbours\' directions', () => {
    const flatTop = POINTY_DIRECTIONS.map((d) => ({ x: -d.y, y: d.x }));
    const one = breakPieces('forest', 0, 0, 1, 1, flatTop)[0]!;
    const t = at(thrown(one.frames));
    // the first direction of a flat-top board points straight down the screen
    expect(Math.abs(t.x)).toBeLessThan(Math.abs(t.y) * 0.3);
  });

  it('is thrown fast, then does what its material does', () => {
    const end = (id: TerritoryId, i: number) => {
      const p = breakPieces(id, 0, 0, 1, 6)[i]!;
      return { thrown: at(thrown(p.frames)), last: at(p.frames.at(-1)!), frames: p.frames };
    };
    for (const id of TERRITORY_IDS) {
      for (let i = 0; i < 6; i++) {
        const p = breakPieces(id, 0, 0, 1, 6)[i]!;
        // most of the way out in the first quarter of its life
        expect(far(at(p.frames.find((k) => k.offset === 0.08)!)), id).toBeGreaterThan(far(at(thrown(p.frames))) * 0.6);
      }
    }
    for (let i = 0; i < 6; i++) {
      // embers and bubbles rise; leaves, petals and droplets come down
      expect(end('ash', i).last.y, 'embers rise').toBeLessThan(end('ash', i).thrown.y - 20);
      expect(end('toxic', i).last.y, 'bubbles rise').toBeLessThan(end('toxic', i).thrown.y - 16);
      expect(end('forest', i).last.y, 'leaves fall').toBeGreaterThan(end('forest', i).thrown.y + 10);
      expect(end('sakura', i).last.y, 'petals fall').toBeGreaterThan(end('sakura', i).thrown.y + 10);
      expect(end('water', i).last.y, 'droplets fall').toBeGreaterThan(end('water', i).thrown.y + 14);
      // the Void takes its stars back: they end nearer the hole than the Bomb threw them
      expect(far(end('void', i).last), 'stars fall back in').toBeLessThan(far(end('void', i).thrown) * 0.4);
    }
    // sand stays low and goes wide
    const sand = breakPieces('dune', 0, 0, 1, 6).map((p) => at(thrown(p.frames)));
    const leaves = breakPieces('forest', 0, 0, 1, 6).map((p) => at(thrown(p.frames)));
    expect(Math.max(...sand.map((p) => Math.abs(p.y)))).toBeLessThan(Math.max(...leaves.map((p) => Math.abs(p.y))) * 0.6);
    expect(Math.max(...sand.map((p) => Math.abs(p.x)))).toBeGreaterThan(Math.max(...leaves.map((p) => Math.abs(p.x))));
    // the Void's stars shrink as they go back in; sand breaks into grains, smaller than a leaf
    const star = breakPieces('void', 0, 0, 1, 1)[0]!.frames;
    expect(sizeOf(star.at(-1)!)).toBeLessThan(sizeOf(star[1]!) * 0.4);
    expect(sizeOf(breakPieces('dune', 0, 0, 1, 1)[0]!.frames[1]!)).toBeLessThan(sizeOf(breakPieces('forest', 0, 0, 1, 1)[0]!.frames[1]!));
    // embers die small, bubbles swell
    const ember = breakPieces('ash', 0, 0, 1, 1)[0]!.frames, bubble = breakPieces('toxic', 0, 0, 1, 1)[0]!.frames;
    expect(sizeOf(ember.at(-1)!)).toBeLessThan(sizeOf(ember[1]!) * 0.5);
    expect(sizeOf(bubble.at(-1)!)).toBeGreaterThan(sizeOf(bubble[1]!) * 1.5);
  });

  it('is the same every time (no Math.random, no clock, no frame loop) and follows the game speed', () => {
    expect(breakPieces('sakura', 10, 20, 1)).toEqual(breakPieces('sakura', 10, 20, 1));
    const slow = breakPieces('void', 0, 0, 2)[3]!, normal = breakPieces('void', 0, 0, 1)[3]!;
    expect(slow.ms).toBe(normal.ms * 2);
    expect(slow.delay).toBe(normal.delay * 2);
    for (const file of ['break.ts', 'mount.ts', 'switch.ts']) {
      const source = readFileSync(new URL(`../src/moments/${file}`, import.meta.url), 'utf8');
      expect(source, file).not.toMatch(/Math\.random|Date\.now|requestAnimationFrame|setInterval|setTimeout/);
    }
  });
});

describe('the emptied hex keeps a glow of the set, and the room answers in its colour', () => {
  it('the glow is the set\'s own ink, opacity only, and it ends', () => {
    for (const id of TERRITORY_IDS) {
      const g = breakGlow(id, 1);
      expect(g.colour, id).toBe(SKIN_INK[id]);
      expect(Number(g.frames[0]!.opacity)).toBe(0);
      expect(Number(g.frames.at(-1)!.opacity)).toBe(0);
      for (const k of g.frames) {
        expect(Object.keys(k).filter((key) => key !== 'offset' && key !== 'opacity')).toEqual([]);
        expect(Number(k.opacity)).toBeLessThanOrEqual(0.6);
      }
      expect(g.ms).toBeLessThanOrEqual(1200);
      expect(breakGlow(id, 2).ms).toBe(g.ms * 2);
    }
  });

  it('the room light takes the set\'s ink at the house light\'s own strength', () => {
    expect(breakTint('forest')).toBe('rgba(127,207,141,.30)');
    expect(breakTint('void')).toBe('rgba(168,115,240,.30)');
    for (const id of TERRITORY_IDS) expect(breakTint(id), id).toMatch(/^rgba\(\d+,\d+,\d+,\.30\)$/);
  });
});

type Fake = { tag: string; attrs: Record<string, string | number>; removed: boolean; frames: Keyframe[]; options: KeyframeAnimationOptions; finish: () => void };
const rig = (o: { on?: boolean; motion?: number; budget?: number; sides?: readonly [TerritoryId, TerritoryId] } = {}) => {
  const made: Fake[] = [];
  const accents: [string, number][] = [];
  let left = o.budget ?? 60;
  const budget = {
    take: (n: number) => { const k = Math.max(0, Math.min(n, left)); left -= k; return k; },
    free: (n: number) => { left += n; },
  };
  const moments = mountMoments({
    on: () => o.on ?? true,
    fx: () => ({}) as Element,
    centre: () => ({ x: 50, y: 60 }),
    directions: () => POINTY_DIRECTIONS,
    motion: () => o.motion ?? 1,
    timeScale: () => 1,
    sides: () => o.sides ?? ['forest', 'ash'],
    accent: (kind, delay) => { accents.push([kind, delay]); },
    budget,
    paint: () => undefined,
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
          return { finished } as unknown as Animation;
        },
      };
      made.push(node);
      return el as unknown as Element;
    },
  });
  return { moments, made, accents, left: () => left };
};
const pieces = (made: Fake[]) => made.filter((n) => n.tag === 'path');
const glows = (made: Fake[]) => made.filter((n) => n.tag === 'circle');

describe('the Bomb\'s break on the board', () => {
  it('does nothing at all where the switch is off (live keeps today\'s Bomb)', () => {
    const r = rig({ on: false });
    expect(r.moments.on()).toBe(false);
    expect(r.moments.bombBreak('0,0', true, 12)).toBe(false);
    expect(r.moments.tint(true)).toBeUndefined();
    expect(r.made).toEqual([]);
    expect(r.accents).toEqual([]);
    expect(r.left()).toBe(60);
  });

  it('breaks the STRUCK tile\'s set: my Bomb lands on the opponent\'s side, theirs on mine', () => {
    const mine = rig({ sides: ['water', 'dune'] });
    expect(mine.moments.bombBreak('1,0', true, 12)).toBe(true);
    for (const p of pieces(mine.made)) expect(String(p.attrs.fill)).toContain('skin-feel-dune-');
    expect(mine.accents).toEqual([[accentFor('dune'), 0]]);
    expect(mine.moments.tint(true)).toBe(breakTint('dune'));

    const theirs = rig({ sides: ['water', 'dune'] });
    theirs.moments.bombBreak('1,0', false, 8);
    expect(pieces(theirs.made).length).toBe(8);
    for (const p of pieces(theirs.made)) expect(String(p.attrs.fill)).toContain('skin-feel-water-');
    expect(theirs.moments.tint(false)).toBe(breakTint('water'));
  });

  it('takes its pieces from the board\'s shared particle budget and gives each back when it ends', async () => {
    const r = rig({ budget: 20 });
    r.moments.bombBreak('0,0', true, 12);
    expect(pieces(r.made).length).toBe(12);
    expect(glows(r.made).length).toBe(1);
    expect(r.left()).toBe(8);
    for (const n of r.made) n.finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(r.made.every((n) => n.removed)).toBe(true);
    expect(r.left()).toBe(20);
  });

  it('draws only what the budget has left', () => {
    const r = rig({ budget: 5 });
    r.moments.bombBreak('0,0', true, 12);
    expect(pieces(r.made).length).toBe(5);
    expect(r.left()).toBe(0);
  });

  it('with Reduce motion nothing flies: the glow alone, opacity only', () => {
    const r = rig({ motion: 0 });
    expect(r.moments.bombBreak('0,0', true, 12)).toBe(true);
    expect(pieces(r.made)).toEqual([]);
    expect(glows(r.made).length).toBe(1);
    for (const k of glows(r.made)[0]!.frames) expect(Object.keys(k).filter((key) => key !== 'offset' && key !== 'opacity')).toEqual([]);
    expect(r.left()).toBe(60);
  });

  it('on the fade-only budget (Effects Low) it keeps the glow and skips the pieces', () => {
    const r = rig();
    r.moments.bombBreak('0,0', true, 12, false);
    expect(pieces(r.made)).toEqual([]);
    expect(glows(r.made).length).toBe(1);
  });

  it('waits for its moment: every piece and the glow start `delayMs` from now', () => {
    const r = rig();
    r.moments.bombBreak('0,0', true, 6, true, 300);
    for (const n of r.made) expect(Number(n.options.delay)).toBeGreaterThanOrEqual(300);
    expect(r.accents[0]![1]).toBeCloseTo(0.3);
  });
});

describe('a Blast throws the land outward, each tile as what it is', () => {
  it('a tile\'s pieces leave AWAY from the Blast, in its own material', () => {
    for (const id of TERRITORY_IDS) {
      for (const away of POINTY_DIRECTIONS) {
        const two = blastPieces(id, 0, 0, away, 1, 2);
        expect(two.length, id).toBe(2);
        for (const p of two) {
          const t = at(thrown(p.frames));
          // sand is thrown flat: judge the direction with the flattening taken back out
          expect(t.x * away.x + (t.y / natureOf(id).flat) * away.y, id).toBeGreaterThan(0);
          expect(p.fill, id).toContain(`skin-feel-${id}-`);
          expect(Number(p.frames[0]!.opacity)).toBe(0);
          expect(Number(p.frames.at(-1)!.opacity)).toBe(0);
        }
      }
      expect(blastPieces(id, 0, 0, POINTY_DIRECTIONS[0]!, 1, 1).length).toBe(1);
      expect(blastPieces(id, 0, 0, POINTY_DIRECTIONS[0]!, 1, 9).length).toBe(2);
    }
    expect(blastPieces('cap', 3, 4, POINTY_DIRECTIONS[2]!, 1, 2)).toEqual(blastPieces('cap', 3, 4, POINTY_DIRECTIONS[2]!, 1, 2));
  });

  it('never more pieces than a Bomb\'s old sparks, however wide the Blast', () => {
    expect(BLAST_PIECES).toBeLessThanOrEqual(18);
    expect(BLAST_GLOWS).toBeLessThanOrEqual(6);
    const r = rig({ sides: ['sakura', 'void'] });
    const wide = Array.from({ length: 19 }, (_, i) => ({ key: `${i},0`, mine: i % 2 === 0, delayMs: i * 10 }));
    expect(r.moments.blastBreak('0,0', wide)).toBe(true);
    expect(pieces(r.made).length).toBe(BLAST_PIECES);
    expect(glows(r.made).length).toBe(BLAST_GLOWS);
    // one accent for the whole Blast, never one per tile
    expect(r.accents.length).toBe(1);
  });

  it('a small Blast gives every tile two pieces and a glow, each in ITS side\'s set, on its ring\'s beat', () => {
    const r = rig({ sides: ['water', 'dune'] });
    const hit = [{ key: '0,0', mine: false, delayMs: 80 }, { key: '1,0', mine: true, delayMs: 144 }, { key: '0,1', mine: false, delayMs: 144 }];
    r.moments.blastBreak('0,0', hit);
    expect(pieces(r.made).length).toBe(6);
    expect(glows(r.made).length).toBe(3);
    const fills = pieces(r.made).map((p) => String(p.attrs.fill).replace(/-\d\)$/, ''));
    expect(fills.filter((x) => x.includes('dune')).length).toBe(4);
    expect(fills.filter((x) => x.includes('water')).length).toBe(2);
    expect(glows(r.made).map((g) => String(g.attrs.fill))).toEqual(['url(#moment-glow-dune)', 'url(#moment-glow-water)', 'url(#moment-glow-dune)']);
    expect(glows(r.made).map((g) => Number(g.options.delay))).toEqual([80, 144, 144]);
    for (const p of pieces(r.made)) expect(Number(p.options.delay)).toBeGreaterThanOrEqual(80);
    // the accent is the set that lost the most
    expect(r.accents).toEqual([[accentFor('dune'), 0.08]]);
  });

  it('is off where the switch is off, throws nothing with Reduce motion, and respects the budget', async () => {
    const hit = [{ key: '0,0', mine: false, delayMs: 0 }, { key: '1,0', mine: true, delayMs: 64 }];
    const off = rig({ on: false });
    expect(off.moments.blastBreak('0,0', hit)).toBe(false);
    expect(off.made).toEqual([]);
    const still = rig({ motion: 0 });
    expect(still.moments.blastBreak('0,0', hit)).toBe(true);
    expect(pieces(still.made)).toEqual([]);
    expect(glows(still.made).length).toBe(2);
    const low = rig();
    low.moments.blastBreak('0,0', hit, false);
    expect(pieces(low.made)).toEqual([]);
    const tight = rig({ budget: 3 });
    tight.moments.blastBreak('0,0', hit);
    expect(pieces(tight.made).length).toBe(3);
    for (const n of tight.made) n.finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(tight.left()).toBe(3);
    expect(tight.made.every((n) => n.removed)).toBe(true);
  });
});

describe('the winning finish: the winner\'s land takes the board', () => {
  const land = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `${i + 1},0`, delayMs: 70 * (1 + Math.floor(i / 6)) }));

  it('from the winner\'s home outward, each tile lifts its own material once', () => {
    const r = rig({ sides: ['sakura', 'forest'] });
    expect(r.moments.finishWave('0,0', true, land(9))).toBe(true);
    // six from the home itself, then one a tile
    expect(pieces(r.made).length).toBe(6 + 9);
    for (const p of pieces(r.made)) expect(String(p.attrs.fill)).toContain('skin-feel-sakura-');
    expect(pieces(r.made).slice(0, 6).every((p) => Number(p.options.delay) < 70)).toBe(true);
    expect(pieces(r.made).slice(6).every((p) => Number(p.options.delay) >= 70)).toBe(true);
    // the home keeps the one glow; one accent for the whole finish
    expect(glows(r.made).length).toBe(1);
    expect(String(glows(r.made)[0]!.attrs.fill)).toBe('url(#moment-glow-sakura)');
    expect(r.accents).toEqual([[accentFor('sakura'), 0]]);
  });

  it('a lost game is the opponent\'s land, in the opponent\'s set', () => {
    const r = rig({ sides: ['sakura', 'forest'] });
    r.moments.finishWave('0,4', false, land(4));
    for (const p of pieces(r.made)) expect(String(p.attrs.fill)).toContain('skin-feel-forest-');
    expect(String(glows(r.made)[0]!.attrs.fill)).toBe('url(#moment-glow-forest)');
  });

  it('never more pieces than the win\'s old sparks, nearest tiles first', () => {
    // the old flourish spent the big budget's 36 sparks at the home (logic/juice.ts)
    expect(FINISH_PIECES).toBeLessThanOrEqual(24);
    const r = rig();
    const far = [...land(40)].reverse();
    r.moments.finishWave('0,0', true, far);
    expect(pieces(r.made).length).toBe(FINISH_PIECES);
    const delays = pieces(r.made).slice(6).map((p) => Number(p.options.delay));
    expect(Math.max(...delays)).toBeLessThan(70 * 5);
  });

  it('is off where the switch is off; with Reduce motion or Effects Low only the home\'s glow plays', () => {
    const off = rig({ on: false });
    expect(off.moments.finishWave('0,0', true, land(5))).toBe(false);
    expect(off.made).toEqual([]);
    const still = rig({ motion: 0 });
    expect(still.moments.finishWave('0,0', true, land(5))).toBe(true);
    expect(pieces(still.made)).toEqual([]);
    expect(glows(still.made).length).toBe(1);
    const low = rig();
    low.moments.finishWave('0,0', true, land(5), false);
    expect(pieces(low.made)).toEqual([]);
    expect(glows(low.made).length).toBe(1);
  });
});

// Owner, 2026-12-21: "shouldn't be focused just on skins tho - i want to be able to easily add new
// skins". A new tile set must work in every moment the day its art and its landing feel exist: the
// moments add NO table a new set has to fill in. A tuned entry in BREAK_NATURE is optional polish.
describe('a new tile set needs nothing from the moments', () => {
  it('a set with no tuned break gets one from its own landing feel', () => {
    for (const id of TERRITORY_IDS) {
      expect(natureOf(id, {}), id).toEqual(natureFromFeel(SKIN_FEEL[id]));
      expect(natureOf(id), id).toEqual(BREAK_NATURE[id] ?? natureFromFeel(SKIN_FEEL[id]));
    }
  });
  it('the break it gets is sensible: what rises on landing rises, what falls falls, and it is no longer or wider than a tuned one', () => {
    const longest = Math.max(...TERRITORY_IDS.map((id) => natureOf(id).ms));
    for (const id of TERRITORY_IDS) {
      const feel = SKIN_FEEL[id];
      const got = natureFromFeel(feel);
      if (feel.lift !== 0) expect(Math.sign(got.drift), id).toBe(Math.sign(feel.lift));
      // and it agrees with the eight breaks tuned by eye, wherever those move at all
      const tuned = BREAK_NATURE[id];
      if (tuned && tuned.drift !== 0) expect(Math.sign(got.drift), id).toBe(Math.sign(tuned.drift));
      expect(got.ms, id).toBeLessThanOrEqual(longest);
      expect(got.ms, id).toBeGreaterThanOrEqual(600);
      expect(got.reach, id).toBeGreaterThanOrEqual(0.6);
      expect(got.reach, id).toBeLessThanOrEqual(1.25);
      expect(got.pull, id).toBe(0);
      expect(got.flat, id).toBe(1);
      expect(got.how.length, id).toBeGreaterThan(8);
    }
  });
  it('an invented feel (a set that does not exist yet) breaks without an entry anywhere', () => {
    const snow = { ...SKIN_FEEL.cap, look: 'snowflakes', lift: -12, ms: 900 };
    const got = natureFromFeel(snow);
    expect(got.drift).toBeLessThan(0);
    expect(got.how).toContain('snowflakes');
  });
  it('the moments read a set only through the tables a set already has (feel, ink, accent)', () => {
    for (const file of ['../src/moments/break.ts', '../src/moments/mount.ts']) {
      const code = readFileSync(new URL(file, import.meta.url), 'utf8');
      // a table that names every set would be one more thing to fill in for a new set
      expect(code, file).not.toMatch(/Record<TerritoryId,/);
    }
  });
});

describe('a Bloom closes in the colour of the land that grew', () => {
  it('my Bloom closes in my set\'s ink, the opponent\'s in theirs; off where the switch is off', () => {
    const mine = rig({ sides: ['sakura', 'void'] });
    expect(mine.moments.ink(true)).toBe(SKIN_INK.sakura);
    expect(mine.moments.ink(false)).toBe(SKIN_INK.void);
    const off = rig({ on: false, sides: ['sakura', 'void'] });
    expect(off.moments.ink(true)).toBeUndefined();
  });
});
