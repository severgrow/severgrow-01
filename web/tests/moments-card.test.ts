// A REAL WINNING MOMENT ON THE RESULT CARD (owner, 2026-12-21: "Yeah so those 5"). The card for a win
// was the same plate as a loss with a warmer title. Now a win is taken by the land that won it: the
// card's glow is the set's ink, my land on the final-board stamp lights up ring by ring from my home
// (the board's own finish wave, carried onto the card), and one burst of the set's material leaves
// the title. A loss and a draw show nothing new. Pure or on stand-ins here; the look in a browser is
// web/e2e/moments-film.ts's job, the card's layout web/e2e/finish-fit.ts's.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyAs, legalActions, newGame, viewFor } from '../../src/engine/index.js';
import type { Action, Player, State } from '../../src/engine/index.js';
import { harvestFigure, harvestSvg } from '../src/logic/harvest.js';
import { CARD_BURST_AT_MS, CARD_PIECES, CARD_WAVE_MS, cardBurst, cardWave } from '../src/moments/card.js';
import { BREAK_PIECES } from '../src/moments/break.js';
import { mountMoments } from '../src/moments/mount.js';
import { TERRITORY_IDS } from '../src/ui/forestAsh.js';
import type { TerritoryId } from '../src/ui/forestAsh.js';
import { SKIN_INK } from '../src/ui/skin-ink.js';
import { feelGradientId, SKIN_FEEL } from '../src/ui/skin-feel.js';

const playOut = (seed: number): State => {
  let s = newGame(seed);
  for (let i = 0; i < 3000 && s.phase !== 'GAME_OVER'; i++) {
    const legal: Action[] = legalActions(viewFor(s, s.actor));
    if (!legal.length) break;
    const order: Action['t'][] = s.phase === 'DRAW' ? ['Draw'] : ['Bloom', 'Sprout', 'PlayFruit', 'MegaBomb', 'EndAct', 'Discard'];
    const pick = order.map((t) => legal.find((a) => a.t === t)).find((a): a is Action => !!a) ?? legal[0]!;
    s = applyAs(s, s.actor as Player, pick);
  }
  return s;
};
const figureOf = (seed: number) => { const st = playOut(seed); return harvestFigure(st.board, st.config, 0)!; };
const at = (k: Keyframe) => {
  const m = /translate\((-?[\d.]+)px,(-?[\d.]+)px\)/.exec(String(k.transform));
  return { x: Number(m![1]), y: Number(m![2]) };
};

describe('my land lights up on the card, from my home outward', () => {
  it('one beat for each of my joined tiles, in the order the stamp draws them', () => {
    for (const seed of [3, 11, 29]) {
      const fig = figureOf(seed);
      const wave = cardWave(fig.cells, 1);
      const drawn = /<g class="hv-you">(.*?)<\/g>/.exec(harvestSvg(fig))![1]!.split('<path').length - 1;
      expect(wave.delays.length, `seed ${seed}`).toBe(drawn);
      expect(drawn).toBeGreaterThan(0);
    }
  });

  it('my home first, then ring by ring; the whole wave is over within its limit however big the land', () => {
    const fig = figureOf(11);
    const mine = fig.cells.filter((c) => c.owner === 0 && c.joined);
    const wave = cardWave(fig.cells, 1);
    const home = mine.findIndex((c) => c.home);
    expect(home).toBeGreaterThanOrEqual(0);
    expect(wave.delays[home]).toBe(Math.min(...wave.delays));
    const ring = (c: { q: number; r: number }) => { const h = mine[home]!; const dq = c.q - h.q, dr = c.r - h.r; return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2; };
    mine.forEach((a, i) => mine.forEach((b, j) => { if (ring(a) < ring(b)) expect(wave.delays[i]).toBeLessThanOrEqual(wave.delays[j]!); }));
    expect(Math.max(...wave.delays) + wave.ms).toBeLessThanOrEqual(CARD_WAVE_MS);
    // a land that fills the whole board still ends in time
    const wide = Array.from({ length: 40 }, (_, i) => ({ q: i, r: 0, owner: 0 as Player, joined: true, home: i === 0 }));
    const big = cardWave(wide, 1);
    expect(Math.max(...big.delays) + big.ms).toBeLessThanOrEqual(CARD_WAVE_MS);
  });

  it('opacity only, it ends where the stamp rests, and a tile waits dim for its beat', () => {
    const wave = cardWave(figureOf(3).cells, 1);
    for (const k of wave.frames) expect(Object.keys(k).sort()).toEqual(['offset', 'opacity']);
    expect(Number(wave.frames[0]!.opacity)).toBeLessThan(0.5);
    expect(Number(wave.frames[0]!.opacity)).toBeGreaterThan(0);
    expect(wave.frames.at(-1)!.opacity).toBe(1);
  });

  it('follows the game speed, is the same every time, and a land with no home (cut off) still plays', () => {
    const cells = figureOf(29).cells;
    expect(cardWave(cells, 1)).toEqual(cardWave(cells, 1));
    expect(cardWave(cells, 2).ms).toBe(cardWave(cells, 1).ms * 2);
    const noHome = [{ q: 0, r: 0, owner: 0 as Player, joined: true, home: false }, { q: 1, r: 0, owner: 0 as Player, joined: true, home: false }];
    expect(cardWave(noHome, 1).delays.length).toBe(2);
    expect(cardWave([], 1).delays).toEqual([]);
  });
});

describe('one burst of the set\'s material leaves the title', () => {
  it('every set, its own material, never more pieces than a Bomb\'s break, every one finishes', () => {
    expect(CARD_PIECES).toBeLessThanOrEqual(BREAK_PIECES);
    for (const id of TERRITORY_IDS) {
      const plan = cardBurst(id, 200, 80, 1);
      expect(plan.length, id).toBe(CARD_PIECES);
      for (const p of plan) {
        expect(SKIN_FEEL[id].colours.map((_, tone) => `url(#${feelGradientId(id, tone)})`), id).toContain(p.fill);
        expect(Number(p.frames[0]!.opacity), id).toBe(0);
        expect(Number(p.frames.at(-1)!.opacity), id).toBe(0);
      }
    }
  });

  it('is thrown wide and low: across the title, not up over the card\'s top edge', () => {
    for (const id of TERRITORY_IDS) {
      const plan = cardBurst(id, 200, 80, 1);
      const ends = plan.map((p) => at(p.frames.find((k) => k.offset === 0.24)!));
      expect(Math.max(...ends.map((e) => e.x)), id).toBeGreaterThan(30);
      expect(Math.min(...ends.map((e) => e.x)), id).toBeLessThan(-30);
      // both sides get pieces
      expect(ends.filter((e) => e.x > 0).length, id).toBeGreaterThanOrEqual(3);
      expect(ends.filter((e) => e.x < 0).length, id).toBeGreaterThanOrEqual(3);
      for (const e of ends) expect(Math.abs(e.y), id).toBeLessThan(Math.max(...ends.map((q) => Math.abs(q.x))));
      // nothing ever travels further than a narrow phone's card allows (320 px wide: 150 px a side)
      for (const p of plan) for (const k of p.frames) expect(Math.abs(at(k).x), id).toBeLessThan(150);
    }
  });

  it('no clock, no randomness, no table by set (a new set needs nothing)', () => {
    const source = readFileSync(new URL('../src/moments/card.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/Math\.random|Date\.now|requestAnimationFrame|setInterval|setTimeout/);
    expect(source).not.toMatch(/Record<TerritoryId,/);
  });
});

type Fake = { tag: string; attrs: Record<string, string | number>; removed: boolean; frames: Keyframe[]; options: KeyframeAnimationOptions; finish: () => void };
const rig = (o: { on?: boolean; motion?: number; budget?: number; sides?: readonly [TerritoryId, TerritoryId]; layer?: boolean } = {}) => {
  const made: Fake[] = [];
  const lit: { index: number; frames: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
  const inks: string[] = [];
  const accents: { kind: string; at: number; low: boolean }[] = [];
  let layers = 0, cleared = 0;
  let left = o.budget ?? 60;
  const budget = {
    take: (n: number) => { const k = Math.max(0, Math.min(n, left)); left -= k; return k; },
    free: (n: number) => { left += n; },
  };
  const moments = mountMoments({
    on: () => o.on ?? true,
    fx: () => ({}) as Element,
    motion: () => o.motion ?? 1,
    timeScale: () => 1,
    sides: () => o.sides ?? ['sakura', 'ash'],
    accent: (kind, at, low = false) => { accents.push({ kind, at, low }); },
    budget,
    paint: () => undefined,
    root: () => null,
    make: (tag, attrs) => {
      const node: Fake = { tag, attrs, removed: false, frames: [], options: {}, finish: () => undefined };
      made.push(node);
      return {
        remove: () => { node.removed = true; },
        animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => {
          node.frames = frames; node.options = options;
          let done!: () => void;
          const finished = new Promise<void>((resolve) => { done = resolve; });
          node.finish = done;
          return { finished };
        },
      } as unknown as Element;
    },
    card: {
      ink: (_card, ink) => { inks.push(ink); },
      cells: () => [0, 1, 2].map((index) => ({ animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => { lit.push({ index, frames, options }); return {}; } })),
      layer: () => (o.layer === false ? null : (layers++, { fx: {} as Element, x: 195, y: 90, clear: () => { cleared++; } })),
    },
  });
  return { moments, made, lit, inks, accents, left: () => left, layers: () => layers, cleared: () => cleared };
};
const CELLS = [
  { q: 0, r: 0, owner: 0 as Player, joined: true, home: true },
  { q: 1, r: 0, owner: 0 as Player, joined: true, home: false },
  { q: 2, r: 0, owner: 0 as Player, joined: true, home: false },
  { q: 0, r: 3, owner: 1 as Player, joined: true, home: true },
];
const CARD = {} as HTMLElement;

describe('the card takes the win', () => {
  it('does nothing where the switch is off (live keeps today\'s card), and nothing for a loss or a draw', () => {
    const off = rig({ on: false });
    expect(off.moments.cardWin(CARD, true, CELLS)).toBe(false);
    const lost = rig();
    expect(lost.moments.cardWin(CARD, false, CELLS)).toBe(false);
    for (const r of [off, lost]) {
      expect(r.made).toEqual([]);
      expect(r.lit).toEqual([]);
      expect(r.inks).toEqual([]);
      expect(r.accents).toEqual([]);
      expect(r.layers()).toBe(0);
    }
  });

  it('a win: the card\'s glow takes MY set\'s ink, my land lights by its beats, the title bursts in my material', () => {
    const r = rig();
    expect(r.moments.cardWin(CARD, true, CELLS)).toBe(true);
    expect(r.inks).toEqual([SKIN_INK.sakura]);
    expect(r.lit.map((l) => l.index)).toEqual([0, 1, 2]);
    expect(Number(r.lit[0]!.options.delay)).toBeLessThan(Number(r.lit[2]!.options.delay));
    // a tile waits dim for its beat and is the stamp's own afterwards
    for (const l of r.lit) expect(l.options.fill).toBe('backwards');
    const pieces = r.made.filter((n) => n.attrs.class === 'skin-feel');
    expect(pieces.length).toBe(CARD_PIECES);
    for (const p of pieces) expect(String(p.attrs.fill)).toContain('sakura');
    expect(r.left()).toBe(60 - CARD_PIECES);
    // my set signs it: its own voice as the burst leaves the title, then lower
    expect(r.accents.map((a) => [a.kind, a.low])).toEqual([['pluck', false], ['pluck', true]]);
    expect(r.accents[0]!.at).toBeCloseTo(CARD_BURST_AT_MS / 1000, 5);
  });

  it('the burst gives its pieces back and takes its layer away when the last one ends: nothing is left on the card', async () => {
    const r = rig({ budget: 4 });
    r.moments.cardWin(CARD, true, CELLS);
    expect(r.made.length).toBe(4);
    for (const n of r.made) n.finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(r.left()).toBe(4);
    expect(r.cleared()).toBe(1);
    for (const n of r.made) expect(n.removed).toBe(true);
  });

  it('with Reduce motion: the ink alone. No wave, no burst, no layer', () => {
    const r = rig({ motion: 0 });
    expect(r.moments.cardWin(CARD, true, CELLS)).toBe(true);
    expect(r.inks).toEqual([SKIN_INK.sakura]);
    expect(r.lit).toEqual([]);
    expect(r.made).toEqual([]);
    expect(r.layers()).toBe(0);
  });

  it('a card with no room for the layer (or no budget) still lights the land', () => {
    const r = rig({ layer: false });
    r.moments.cardWin(CARD, true, CELLS);
    expect(r.lit.length).toBe(3);
    expect(r.made).toEqual([]);
    const spent = rig({ budget: 0 });
    spent.moments.cardWin(CARD, true, CELLS);
    expect(spent.made).toEqual([]);
    expect(spent.cleared()).toBe(spent.layers());
  });

  // The card's first frame is the heaviest of the whole finish, so everything here waits until it
  // has been drawn (the card is still fading in: nothing is seen to change). Measured 2026-12-21.
  it('everything waits for the card\'s first frame; a card closed by then gets nothing', () => {
    const queue: (() => void)[] = [];
    const made: string[] = [];
    const lit: number[] = [];
    const inks: string[] = [];
    let layers = 0;
    const card = { hidden: false } as HTMLElement;
    const moments = mountMoments({
      on: () => true, fx: () => ({}) as Element, motion: () => 1, timeScale: () => 1, sides: () => ['sakura', 'ash'], accent: () => undefined,
      budget: { take: (n) => n, free: () => undefined }, paint: () => undefined, root: () => null,
      later: (fn) => { queue.push(fn); },
      make: (tag) => { made.push(tag); return { remove: () => undefined, animate: () => ({ finished: new Promise<void>(() => undefined) }) } as unknown as Element; },
      card: { ink: (_c, ink) => { inks.push(ink); }, cells: () => [{ animate: () => { lit.push(1); return {}; } }], layer: () => (layers++, { fx: {} as Element, x: 0, y: 0, clear: () => undefined }) },
    });
    expect(moments.cardWin(card, true, [CELLS[0]!])).toBe(true);
    expect([inks.length, lit.length, made.length, queue.length]).toEqual([0, 0, 0, 1]);
    queue[0]!();
    expect([inks.length, lit.length, made.length]).toEqual([1, 1, CARD_PIECES]);
    // the window's wave waits the same way
    moments.stampWin(card, [CELLS[0]!]);
    expect(lit.length).toBe(1);
    queue[1]!();
    expect(lit.length).toBe(2);
    // the same card, closed before its frame
    moments.cardWin(card, true, [CELLS[0]!]);
    card.hidden = true;
    queue[2]!();
    expect([inks.length, lit.length, made.length, layers]).toEqual([1, 2, CARD_PIECES, 1]);
  });

  it('the glow\'s ink is styled behind the switch only', () => {
    const css = readFileSync(new URL('../src/moments/moments.css', import.meta.url), 'utf8');
    expect(css).toMatch(/:root\[data-moments\] \.gameover\.won::before\s*\{[^}]*var\(--go-ink/);
    expect(css).toMatch(/:root\[data-moments\] \.go-moment\s*\{[^}]*pointer-events:\s*none/);
  });

  // The card shows the final board in more than one place, and its big window arrives LATER than the
  // card (it waits for the Seeds balance, then shows the board or the planet). Filmed 2026-12-21:
  // the wave, started with the card, played on a stamp nobody could see.
  it('the final-board window lights my land when IT arrives: the same wave, no ink and no burst of its own', () => {
    const r = rig();
    expect(r.moments.stampWin(CARD, CELLS)).toBe(true);
    expect(r.lit.map((l) => l.index)).toEqual([0, 1, 2]);
    for (const l of r.lit) expect(l.options.fill).toBe('backwards');
    expect(r.inks).toEqual([]);
    expect(r.made).toEqual([]);
    expect(r.layers()).toBe(0);
  });

  it('the window\'s wave: nothing where the switch is off, nothing with Reduce motion', () => {
    for (const r of [rig({ on: false }), rig({ motion: 0 })]) {
      expect(r.moments.stampWin(CARD, CELLS)).toBe(false);
      expect(r.lit).toEqual([]);
    }
  });
});
