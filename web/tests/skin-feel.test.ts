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
import { ACCENT_GAIN, ACCENT_KINDS, ACCENT_MAX_MS, ACCENT_NOTES, ACCENT_PEAK, accentFor, renderAccent } from '../src/ui/skin-accent.js';
import { FEEL_MAX_PARTICLES, FEEL_REACH, FEEL_SIZE, PRELOAD_CAP_MS, SKIN_FEEL, SKIN_FEEL_CSS, feelGradients, feelParticles, mountSkinFeel, preloadSets } from '../src/ui/skin-feel.js';
import { TERRITORY_IDS, faSetUrls } from '../src/ui/forestAsh.js';
import type { TerritoryId } from '../src/ui/forestAsh.js';
import { mainSource } from './helpers/main-source.js';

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

describe('#5 small and quiet (owner, 2026-12-03: "make it a bit smaller and lower the capacity so it\'s not trying to be too loud")', () => {
  it('at most five particles a landing, a quarter smaller, flying a fifth less far, fainter', () => {
    expect(FEEL_MAX_PARTICLES).toBe(5);
    expect(FEEL_SIZE).toBeLessThanOrEqual(0.75);
    expect(FEEL_REACH).toBeLessThanOrEqual(0.8);
    for (const id of TERRITORY_IDS) {
      const plan = feelParticles(id, 0, 0, 1);
      expect(plan.length, id).toBeLessThanOrEqual(5);
      for (const p of plan) for (const k of p.frames) expect(Number(k.opacity), id).toBeLessThanOrEqual(0.82);
    }
  });
  it('the sound accent plays quieter than the first cut', () => {
    expect(ACCENT_GAIN).toBeLessThanOrEqual(0.2);
  });
});

describe('#5 the particles look lit and solid, cheaply (owner, 2026-12-03: "a bit cheap and super flat 2d")', () => {
  it('every particle is filled with one of its set\'s gradients, lit from the upper left; no outline, no filter', () => {
    for (const id of TERRITORY_IDS) {
      const ids = new Set(feelGradients(id).map((g) => `url(#${g.id})`));
      for (const p of feelParticles(id, 0, 0, 1)) expect(ids.has(p.fill), id).toBe(true);
      for (const g of feelGradients(id)) {
        expect(g.fx, id).toBeLessThanOrEqual(0.5);
        expect(g.fy, id).toBeLessThanOrEqual(0.5);
        expect(g.stops.length, id).toBeGreaterThanOrEqual(3);
      }
    }
    expect(SKIN_FEEL_CSS).not.toMatch(/filter|blur|stroke-width/);
    expect(SKIN_FEEL_CSS).toMatch(/stroke: none/);
  });
  it('glowing sets fade to nothing at the edge: light, not a disc', () => {
    for (const id of ['ash', 'cap', 'void'] as const) {
      for (const g of feelGradients(id)) expect(g.stops.at(-1)![2], id).toBe(0);
    }
  });
  it('leaves and petals tumble in depth, rise and then fall; near particles are bigger and drawn last', () => {
    for (const id of ['forest', 'sakura'] as const) {
      const p = feelParticles(id, 0, 0, 1)[0]!;
      const widths = p.frames.map((k) => Number(/scale\(([-\d.]+),/.exec(String(k.transform))![1]));
      const heights = p.frames.map((k) => Number(/scale\([-\d.]+,([-\d.]+)\)/.exec(String(k.transform))![1]));
      expect(widths.some((w, i) => w < heights[i]! * 0.6), id).toBe(true);
    }
    const plan = feelParticles('water', 0, 0, 1);
    const ys = plan.map((p) => p.frames.map((k) => Number(/translate\([-\d.]+px,([-\d.]+)px\)/.exec(String(k.transform))![1])));
    expect(ys.some((y) => Math.min(...y) < y.at(-1)!), 'goes up before it comes down').toBe(true);
    const size = (p: (typeof plan)[number]) => Number(/scale\([-\d.]+,([-\d.]+)\)/.exec(String(p.frames[0]!.transform))![1]);
    expect(size(plan[0]!)).toBeLessThan(size(plan.at(-1)!));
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
    expect(sound).toMatch(/accent\(kind: AccentKind, delay = 0, low = false\)/);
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
    const main = mainSource();
    const start = main.slice(main.indexOf('async function startGame('), main.indexOf('beginSession(state, null, [], campaign'));
    // A campaign level's chapter pair is preloaded too (owner, 2026-12-03: the campaign's own pairs).
    expect(start).toContain('const dealt = [!campaign && !tutorial && !watch ? seed : null, campaign && !watch ? campaign.number : null] as const;');
    expect(start, 'and the board under them (ui/board-ground.ts)').toContain('preloadSets(boardSidesFor(...dealt), { also: [faGroundUrlOf(boardGroundFor(...dealt))] })');
    expect(start).toMatch(/await setsReady;/);
  });
});

// Found by the sound audit of 2026-12-12: when the game's sounds were tuned down three semitones
// (ui/recorded.ts SOUND_TUNE) these two synthesized accents stayed where they were, so Sakura's
// pluck played C and Void's chime G-D-G over tiles, taps and music that only ever play F# A B C# E.
describe('the accents that have a pitch are in the game\'s key', () => {
  const power = (x: Float32Array, hz: number, rate: number): number => {
    let re = 0;
    let im = 0;
    for (let i = 0; i < x.length; i++) {
      re += x[i]! * Math.cos((2 * Math.PI * hz * i) / rate);
      im += x[i]! * Math.sin((2 * Math.PI * hz * i) / rate);
    }
    return re * re + im * im;
  };
  /** Cents from the nearest of the game's five notes (F# A B C# E, any octave). */
  const off = (hz: number): number => {
    const semis = 12 * Math.log2(hz / 369.994);
    return Math.min(...[0, 3, 5, 7, 10].map((n) => { const d = (((semis - n) % 12) + 12) % 12; return Math.min(d, 12 - d) * 100; }));
  };
  it('Sakura\'s pluck is an A and Void\'s chime is E-B-E, to the cent', () => {
    expect(Object.keys(ACCENT_NOTES).sort()).toEqual(['chime', 'pluck']);
    for (const [kind, notes] of Object.entries(ACCENT_NOTES)) for (const hz of notes) expect(off(hz), `${kind} ${hz} Hz`).toBeLessThan(3);
    expect(ACCENT_NOTES.pluck[0]).toBeCloseTo(880, 0);
  });
  it('and that is what sounds: the energy is at those notes, none is left at the old ones', () => {
    const rate = 48_000;
    const pluck = renderAccent('pluck', rate);
    expect(power(pluck, ACCENT_NOTES.pluck[0]!, rate)).toBeGreaterThan(power(pluck, 1046.5, rate) * 200);
    const chime = renderAccent('chime', rate);
    const old = [1568, 2349.3, 3136];
    ACCENT_NOTES.chime.forEach((hz, i) => expect(power(chime, hz, rate), `${hz}`).toBeGreaterThan(power(chime, old[i]!, rate) * 200));
  });
});
