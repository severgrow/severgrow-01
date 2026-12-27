// ONE BEAT FOR THE DECORATION (owner, 2026-12-27: battery and heat). See web/src/ui/decor-beat.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { RESTING_LOOPS } from '../src/ui/idle-sleep.js';
import {
  BURSTS, MOVE_STEP_MS, SETTLE_MS, SLOW_STEP_MS, alignToBeat, beatSoon, gridStart, mountDecorBeat, onBeat, slideSteps, steppedShare,
} from '../src/ui/decor-beat.js';
import { SLIDE_MS } from '../src/player/space-backdrop.js';

type T = { duration: number | string; delay: number; iterations: number; easing: string };
const loop = (name: string, t: Partial<T> = {}, start: number | null = 137) => {
  const timing: T = { duration: 1350, delay: 0, iterations: Infinity, easing: 'linear', ...t };
  return {
    animationName: name, playState: 'running', playbackRate: 1, startTime: start, timing, set: 0,
    effect: { getTiming: () => ({ ...timing }), updateTiming(n: Partial<T>) { this.owner.set++; Object.assign(timing, n); }, owner: null as unknown as { set: number } },
  };
};
type Loop = ReturnType<typeof loop>;
const page = (loops: Loop[]) => {
  for (const l of loops) l.effect.owner = l;
  const win = Object.assign(new EventTarget(), { setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis) }) as unknown as Window;
  const reads = { n: 0 };
  const doc = Object.assign(new EventTarget(), { hidden: false, defaultView: win, getAnimations: () => { reads.n++; return loops; } });
  const off = mountDecorBeat({ doc: doc as unknown as Document, win });
  const began = () => doc.dispatchEvent(Object.assign(new Event('animationstart'), { animationName: 'x' }));
  return { win, doc, off, began, reads };
};

describe('a loop on the beat', () => {
  it('keeps its length to within half a step and draws only on the steps', () => {
    const b = onBeat({ duration: 1350, delay: -400, easing: 'linear' })!;
    expect(Math.abs(b.duration - 1350)).toBeLessThan(MOVE_STEP_MS / 2 + 1e-6);
    expect(b.easing).toBe(`steps(${Math.round(b.duration / MOVE_STEP_MS)})`);
    expect(b.delay / MOVE_STEP_MS).toBeCloseTo(Math.round(b.delay / MOVE_STEP_MS), 6);
  });
  it('slow drifts take ten steps a second, and every step of theirs is a step of the quick ones too', () => {
    expect(onBeat({ duration: 7000, easing: 'linear' })!.easing).toBe('steps(70)');
    expect(SLOW_STEP_MS / MOVE_STEP_MS).toBe(2);
  });
  it('a light that crosses in a short part of a long beat keeps the quick step', () => {
    expect(onBeat({ duration: 10_000, easing: 'linear' }, 'territory-heartbeat')!.easing).toBe('steps(200)');
    expect([...BURSTS].filter((n) => !RESTING_LOOPS.has(n))).toEqual([]);
  });
  it('leaves loops with an easing of their own, very short ones and odd ones alone', () => {
    expect(onBeat({ duration: 1350, easing: 'ease-in-out' })).toBeNull();
    expect(onBeat({ duration: 1350, easing: 'steps(27)' })).toBeNull();
    expect(onBeat({ duration: 120, easing: 'linear' })).toBeNull();
    expect(onBeat({ duration: 'auto', easing: 'linear' })).toBeNull();
  });
  it('all starts land on one grid, at most half a step away', () => {
    expect([137, 151, 1049, 200].map(gridStart)).toEqual([100, 200, 1000, 200]);
    const waiting = loop('a', {}, null); alignToBeat(waiting as unknown as Animation); expect(waiting.startTime).toBeNull();
  });
});

describe('the stars', () => {
  it('step ten times a second, and a planet taking over starts from where they really are', () => {
    expect(slideSteps(SLIDE_MS)).toBe('steps(200)');
    expect(steppedShare(SLIDE_MS, 199)).toBe(100 / SLIDE_MS);
    expect(steppedShare(SLIDE_MS, 0)).toBe(0);
    expect(steppedShare(SLIDE_MS, SLIDE_MS + 5)).toBe(1);
  });
  it('are wired that way', () => {
    const sky = readFileSync('web/src/player/space-backdrop.ts', 'utf8');
    expect(sky).toContain('easing: slideSteps(SLIDE_MS)');
    expect(sky).toContain('spacePath(steppedShare(SLIDE_MS,');
  });
});

describe('the pass', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('runs once, a moment after the last loop began, and never ticks', () => {
    const breath = loop('futa04-card-breathe'), dust = loop('v075-dust', { duration: 9000 }, 5151);
    const { began, reads } = page([breath, dust]);
    began(); vi.advanceTimersByTime(SETTLE_MS - 1); began(); vi.advanceTimersByTime(SETTLE_MS - 1);
    expect(reads.n).toBe(0);
    vi.advanceTimersByTime(1);
    expect(reads.n).toBe(1);
    expect(breath.timing.easing).toMatch(/^steps\(/); expect(dust.timing.easing).toBe('steps(90)');
    expect([breath.startTime, dust.startTime]).toEqual([100, 5200]);
    vi.advanceTimersByTime(60_000);
    expect(reads.n).toBe(1);
  });
  it('touches each loop once, but puts one that went on again back on the grid', () => {
    const breath = loop('futa04-card-breathe'); page([breath]);
    beatSoon(); vi.advanceTimersByTime(SETTLE_MS);
    breath.startTime = 777; beatSoon(); vi.advanceTimersByTime(SETTLE_MS);
    expect(breath.set).toBe(1); expect(breath.startTime).toBe(800);
  });
  it('reads every loop before it writes to any (a read after a write restyles the whole page)', () => {
    const order: string[] = [], loops = [loop('futa04-card-breathe'), loop('v075-dust', { duration: 9000 }), loop('amb-glint', { duration: 9000 })];
    for (const l of loops) {
      const read = l.effect.getTiming, write = l.effect.updateTiming;
      l.effect.getTiming = () => { order.push('r'); return read(); };
      l.effect.updateTiming = function (n) { order.push('w'); write.call(this, n); };
    }
    page(loops); beatSoon(); vi.advanceTimersByTime(SETTLE_MS);
    expect(order.join('')).toMatch(/^r+w{3}$/);
  });
  it('leaves loops that carry information alone (the display, the clock, waiting dots)', () => {
    const led = loop('smart-led-scroll'), dots = loop('futasaku-wait-dot'), once = loop('futa04-card-breathe', { iterations: 1 });
    page([led, dots, once]); beatSoon(); vi.advanceTimersByTime(SETTLE_MS);
    expect([led.set, dots.set, once.set]).toEqual([0, 0, 0]);
  });
  it('does nothing in a hidden page, and nothing after it is taken down', () => {
    const a = loop('futa04-card-breathe'), one = page([a]); (one.doc as { hidden: boolean }).hidden = true;
    beatSoon(); vi.advanceTimersByTime(SETTLE_MS); expect(a.set).toBe(0);
    (one.doc as { hidden: boolean }).hidden = false; one.off(); one.began(); beatSoon(); vi.advanceTimersByTime(SETTLE_MS * 2); expect(a.set).toBe(0);
  });
  it('main.ts mounts it once', () => {
    expect(readFileSync('web/src/main.ts', 'utf8').match(/mountDecorBeat\(\)/g)?.length).toBe(1);
  });
});
