// THE SETS FEEL DIFFERENT WHEN A TILE GROWS (owner, 2026-12-03, skins suggestions #5, #6 and #9).
// Pinned here without a browser:
//   #5 each set has its own small growth effect (Sakura petals, Dune sand puff, Cap spores, Void
//      stars, Garden leaves, Volcano embers, Ocean droplets, Toxic bubbles): a few particles that
//      play once and are removed, inside the shared particle budget; nothing at all where skins are
//      off (the live address, guests) or when motion is off.
//   #6 each set has its own very quiet sound accent, baked once from a seeded generator (no
//      Math.random), short, soft, and dropped by Effects Low and Reduce motion like every flourish.
//   #9 the opponent's set pictures are decoded before the board shows, capped at 600 ms, and only
//      where skins are on.
// The look in a real browser (and a picture of each effect mid-flight) is web/e2e/skin-feel.ts's job.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { ACCENT_KINDS, ACCENT_MAX_MS, ACCENT_PEAK, accentFor, renderAccent } from '../src/ui/skin-accent.js';
import { FEEL_MAX_PARTICLES, PRELOAD_CAP_MS, SKIN_FEEL, feelParticles, mountSkinFeel, preloadSets } from '../src/ui/skin-feel.js';
import { TERRITORY_IDS, faSetUrls } from '../src/ui/forestAsh.js';
import type { TerritoryId } from '../src/ui/forestAsh.js';

const LOOKS: Record<TerritoryId, RegExp> = {
  sakura: /petal/, dune: /sand/, cap: /spore/, void: /star/, forest: /lea(f|ves)/, ash: /ember/, water: /drop/, toxic: /bubble/,
};

describe('#5 every set has its own growth effect', () => {
  it('covers all eight sets with the look the owner named', () => {
    for (const id of TERRITORY_IDS) expect(SKIN_FEEL[id].look, id).toMatch(LOOKS[id]);
    expect(new Set(TERRITORY_IDS.map((id) => SKIN_FEEL[id].shape)).size).toBe(TERRITORY_IDS.length);
  });
  it('is small and short: a few particles, under a second, ends invisible', () => {
    for (const id of TERRITORY_IDS) {
      const plan = feelParticles(id, 100, 50, 1);
      expect(plan.length, id).toBeGreaterThan(0);
      expect(plan.length, id).toBeLessThanOrEqual(FEEL_MAX_PARTICLES);
      for (const p of plan) {
        expect(p.ms, id).toBeLessThanOrEqual(900);
        expect(Number(p.frames.at(-1)!.opacity), id).toBe(0);
        expect(p.d.length, id).toBeGreaterThan(0);
      }
    }
  });
  it('is the same every time (no Math.random) and follows the game speed', () => {
    expect(feelParticles('sakura', 10, 20, 1)).toEqual(feelParticles('sakura', 10, 20, 1));
    const slow = feelParticles('void', 0, 0, 2), normal = feelParticles('void', 0, 0, 1);
    expect(slow[0]!.ms).toBe(normal[0]!.ms * 2);
    const source = readFileSync(new URL('../src/ui/skin-feel.ts', import.meta.url), 'utf8') + readFileSync(new URL('../src/ui/skin-accent.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/Math\.random|Date\.now|requestAnimationFrame|setInterval/);
  });
});

/** A tiny stand-in for the SVG layer: records what is made, animated and removed. */
const stage = () => {
  const made: { tag: string; attrs: Record<string, unknown>; removed: boolean; animated: number }[] = [];
  const make = (tag: string, attrs: Record<string, unknown>) => {
    const node = { tag, attrs, removed: false, animated: 0 };
    made.push(node);
    return {
      remove: () => { node.removed = true; },
      animate: () => { node.animated++; return { finished: Promise.resolve() }; },
    } as unknown as Element;
  };
  return { made, make };
};
const budget = () => { const b = { alive: 0, take: (n: number) => { b.alive += n; return n; }, free: (n: number) => { b.alive -= n; } }; return b; };

describe('#5 the effect is drawn only where skins are on, and cleans up after itself', () => {
  const mount = (over: Partial<Parameters<typeof mountSkinFeel>[0]> = {}) => {
    const s = stage(), b = budget(), accent = vi.fn();
    const feel = mountSkinFeel({
      fx: () => ({}) as Element, centre: () => ({ x: 0, y: 0 }), motion: () => 1, timeScale: () => 1,
      skinsOn: () => true, sides: () => ['sakura', 'dune'], accent, budget: b, make: s.make, ...over,
    });
    return { feel, s, b, accent };
  };
  it('draws your set for your tile and the opponent\'s for theirs, then removes every particle', async () => {
    const { feel, s, b, accent } = mount();
    feel.landed('0,0', true, 0);
    expect(s.made.length).toBe(feelParticles('sakura', 0, 0, 1).length);
    expect(accent).toHaveBeenCalledWith(accentFor('sakura'), 0);
    feel.landed('1,0', false, 120);
    expect(accent).toHaveBeenLastCalledWith(accentFor('dune'), 0.12);
    expect(s.made.every((n) => n.animated === 1)).toBe(true);
    await Promise.resolve(); await Promise.resolve();
    expect(s.made.every((n) => n.removed)).toBe(true);
    expect(b.alive).toBe(0);
  });
  it('does nothing at all where skins are off (live, guests): no particle, no sound', () => {
    const { feel, s, accent } = mount({ skinsOn: () => false });
    feel.landed('0,0', true, 0);
    expect(s.made).toHaveLength(0);
    expect(accent).not.toHaveBeenCalled();
  });
  it('draws nothing with motion off (Reduce motion); the sound engine decides the accent itself', () => {
    const { feel, s, accent } = mount({ motion: () => 0 });
    feel.landed('0,0', true, 0);
    expect(s.made).toHaveLength(0);
    expect(accent).toHaveBeenCalledTimes(1);
  });
  it('stays inside the shared particle budget', () => {
    const tight = { take: () => 2, free: vi.fn() };
    const { feel, s } = mount({ budget: tight });
    feel.landed('0,0', true, 0);
    expect(s.made).toHaveLength(2);
  });
});

describe('#6 every set has its own very quiet sound accent', () => {
  it('one accent per set, all different', () => {
    expect(new Set(TERRITORY_IDS.map(accentFor)).size).toBe(TERRITORY_IDS.length);
    for (const id of TERRITORY_IDS) expect(ACCENT_KINDS).toContain(accentFor(id));
  });
  it('is short, soft, never silent, and baked the same every time', () => {
    for (const kind of ACCENT_KINDS) {
      const a = renderAccent(kind, 22050);
      expect(a.length / 22050 * 1000, kind).toBeLessThanOrEqual(ACCENT_MAX_MS);
      const peak = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak, kind).toBeGreaterThan(0.01);
      expect(peak, kind).toBeLessThanOrEqual(ACCENT_PEAK);
      expect(Math.abs(a[a.length - 1]!), kind).toBeLessThan(0.01); // ends at silence: no click
      expect(renderAccent(kind, 22050)).toEqual(a);
    }
  });
  it('rides the existing sound engine: dropped by Effects Low and Reduce motion like every flourish', () => {
    const sound = readFileSync(new URL('../src/ui/sound.ts', import.meta.url), 'utf8');
    expect(sound).toMatch(/LOW_DROPS[^\n]*'accent'/);
    expect(sound).toMatch(/MOTION_ONLY[^\n]*'accent'/);
    expect(sound).toMatch(/accent\(kind: AccentKind, delay = 0\)/);
  });
});

describe('#9 the opponent\'s pictures are ready before the board shows', () => {
  it('decodes every picture of both sides, and never waits longer than the cap', async () => {
    vi.useFakeTimers();
    try {
      const asked: string[] = [];
      const never = (url: string) => { asked.push(url); return new Promise<void>(() => undefined); };
      let done = false;
      const p = preloadSets(['sakura', 'cap'], { on: () => true, decode: never }).then(() => { done = true; });
      expect(asked).toEqual([...faSetUrls('sakura'), ...faSetUrls('cap')]);
      await vi.advanceTimersByTimeAsync(PRELOAD_CAP_MS - 1);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await p;
      expect(done).toBe(true);
      expect(PRELOAD_CAP_MS).toBeLessThanOrEqual(600);
    } finally { vi.useRealTimers(); }
  });
  it('a failed picture never blocks the game', async () => {
    await expect(preloadSets(['void'], { on: () => true, decode: () => Promise.reject(new Error('x')) })).resolves.toBeUndefined();
  });
  it('does no work at all where skins are off', async () => {
    const decode = vi.fn(() => Promise.resolve());
    await preloadSets(['forest', 'ash'], { on: () => false, decode });
    expect(decode).not.toHaveBeenCalled();
  });
  it('main.ts waits for it beside the card art, for the sides this game will wear', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    const start = main.slice(main.indexOf('async function startGame('), main.indexOf('beginSession(state, null, [], campaign'));
    // A campaign level's chapter pair is preloaded too (owner, 2026-12-03: the campaign's own pairs).
    expect(start).toContain('preloadSets(boardSidesFor(!campaign && !tutorial && !watch ? seed : null, campaign && !watch ? campaign.number : null))');
    expect(start).toMatch(/await setsReady;/);
  });
});
