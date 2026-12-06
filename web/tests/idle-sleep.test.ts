// IDLE SLEEP (owner, 2026-12-05: "2 yeah"): after about 20 s without a touch, the endless decorative
// loops (breathing cards, glows, glints, dust) finish the beat they are on and rest; the first touch
// brings them back in their own rhythm. Loops that carry information (scrolling LED text, waiting
// dots, a working key, the live clock's last seconds, a recording dot) never rest.
//
// The fake below follows what Chromium and WebKit were measured doing (2026-12-06, probe): a looping
// animation made finite finishes and HOLDS its end; giving it back `Infinity` without restoring its
// time makes it jump to wherever the timeline says, so the wake must put the time back itself.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AWAKE_LOOPS, IDLE_SLEEP_MS, RESTING_LOOPS, loopName, mountIdleSleep, restsWhenIdle,
} from '../src/ui/idle-sleep.js';

type Timing = { delay: number; duration: number; iterations: number; fill: string; direction: string };

class Loop {
  animationName?: string;
  id = '';
  playbackRate = 1;
  startTime: number;
  hold: number | null = null;
  cancelled = false;
  timing: Timing;
  log: string[] = [];
  constructor(name: string, t: Partial<Timing> & { startedAt?: number; css?: boolean } = {}) {
    if (t.css === false) this.id = name; else this.animationName = name;
    this.timing = { delay: t.delay ?? 0, duration: t.duration ?? 1000, iterations: t.iterations ?? Infinity, fill: t.fill ?? 'none', direction: t.direction ?? 'normal' };
    this.startTime = t.startedAt ?? Date.now();
  }
  private raw() { return this.hold ?? Date.now() - this.startTime; }
  private get end() { return this.timing.delay + this.timing.iterations * this.timing.duration; }
  get currentTime(): number | null { return this.cancelled ? null : Math.min(this.raw(), this.end); }
  set currentTime(v: number | null) {
    if (v === null) return;
    if (this.hold !== null) this.hold = v; else this.startTime = Date.now() - v;
  }
  get playState() {
    if (this.cancelled) return 'idle';
    if (this.hold !== null) return 'paused';
    return this.raw() >= this.end ? 'finished' : 'running';
  }
  pause() { this.log.push('pause'); this.hold = this.currentTime; }
  play() {
    this.log.push('play');
    if (this.hold !== null) { this.startTime = Date.now() - this.hold; this.hold = null; }
    else if (this.raw() >= this.end) this.startTime = Date.now();
  }
  /** Where in its beat the loop shows right now: 0 = the beat's own start (its resting pose). */
  phase() {
    const c = this.currentTime!; const { delay, duration } = this.timing;
    return (((c - delay) % duration) + duration) % duration;
  }
  effect = {
    getTiming: () => ({ ...this.timing }),
    getComputedTiming: () => {
      const c = this.currentTime; const { delay, duration, iterations } = this.timing;
      const currentIteration = c === null || c < delay ? null : Math.min(Math.floor((c - delay) / duration), iterations - 1);
      return { currentIteration, endTime: this.end };
    },
    updateTiming: (t: Partial<Timing>) => { this.log.push(`timing ${JSON.stringify(t)}`); Object.assign(this.timing, t); },
  };
}

const page = (loops: Loop[], onRest?: (resting: boolean) => void) => {
  const win = new EventTarget() as EventTarget & Window;
  Object.assign(win, { setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis) });
  const doc = Object.assign(new EventTarget(), { hidden: false, defaultView: win, getAnimations: () => loops.filter((l) => !l.cancelled) });
  const dispose = mountIdleSleep({ doc: doc as unknown as Document, win, now: () => Date.now(), onRest });
  const touch = (type = 'pointerdown') => win.dispatchEvent(new Event(type));
  return { win, doc, dispose, touch };
};

describe('idle sleep: the endless decoration rests when nobody is touching', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); });
  afterEach(() => { vi.useRealTimers(); });

  it('rests after about twenty seconds', () => {
    expect(IDLE_SLEEP_MS).toBe(20_000);
  });

  it('only endless, running, decorative loops rest', () => {
    const breath = new Loop('hand-breath-a6');
    const scroll = new Loop('smart-led-scroll');
    const dots = new Loop('futasaku-wait-dot');
    const ticker = new Loop('duel-ticker', { css: false });
    const once = new Loop('futa04-card-breathe', { iterations: 2 });
    const held = new Loop('hand-breath-a5'); held.pause();
    expect(loopName(ticker as unknown as Animation)).toBe('duel-ticker');
    expect(restsWhenIdle(breath as unknown as Animation)).toBe(true);
    for (const keep of [scroll, dots, ticker, once, held]) expect(restsWhenIdle(keep as unknown as Animation)).toBe(false);
  });

  it('a loop finishes the beat it is on and holds its resting pose; information keeps moving', () => {
    const breath = new Loop('hand-breath-a6', { duration: 1000 });
    const scroll = new Loop('smart-led-scroll', { duration: 8000 });
    const once = new Loop('futa04-card-breathe', { iterations: 40, duration: 1000 });
    const t = page([breath, scroll, once]);
    vi.advanceTimersByTime(IDLE_SLEEP_MS - 1);
    expect(breath.log).toEqual([]);
    vi.advanceTimersByTime(250); // 20.249 s: the 21st beat is under way
    expect(breath.log).toEqual(['timing {"iterations":21,"fill":"forwards"}']);
    expect(breath.playState).toBe('running');
    vi.advanceTimersByTime(800);
    expect(breath.playState).toBe('finished');
    expect(breath.phase()).toBe(0);
    expect(scroll.log).toEqual([]);
    expect(once.log).toEqual([]);
    t.dispose();
  });

  it('every touch, key or mouse move postpones the rest', () => {
    const breath = new Loop('hand-breath-a6');
    const t = page([breath]);
    vi.advanceTimersByTime(15_000); t.touch('pointermove');
    vi.advanceTimersByTime(15_000); t.touch('keydown');
    vi.advanceTimersByTime(15_000); t.touch('wheel');
    vi.advanceTimersByTime(19_000);
    expect(breath.log).toEqual([]);
    vi.advanceTimersByTime(1_500);
    expect(breath.log.length).toBe(1);
    t.dispose();
  });

  it('a touch during the last beat keeps the loop going without a jump', () => {
    const breath = new Loop('hand-breath-a6', { duration: 1000 });
    const t = page([breath]);
    vi.advanceTimersByTime(IDLE_SLEEP_MS + 100);
    const before = breath.currentTime;
    t.touch();
    expect(breath.timing.iterations).toBe(Infinity);
    expect(breath.timing.fill).toBe('none');
    expect(breath.currentTime).toBe(before);
    vi.advanceTimersByTime(5000);
    expect(breath.playState).toBe('running');
    t.dispose();
  });

  it('a rested loop comes back from its resting pose, on its own beat, so a staggered wave stays staggered', () => {
    const a = new Loop('hand-breath-a6', { duration: 1000, startedAt: 0 });
    const b = new Loop('hand-breath-a5', { duration: 1000, delay: -300, startedAt: 0 });
    const lead = (b.phase() - a.phase() + 1000) % 1000;
    expect(lead).toBe(300);
    const t = page([a, b]);
    vi.advanceTimersByTime(25_450);
    expect([a.playState, b.playState]).toEqual(['finished', 'finished']);
    t.touch();
    // Still resting: each waits for the moment its old rhythm would begin a beat.
    expect([a.playState, b.playState]).toEqual(['finished', 'finished']);
    vi.advanceTimersByTime(250); // b's beat (25.7 s)
    expect(b.playState).toBe('running');
    expect(b.phase()).toBe(0);
    expect(a.playState).toBe('finished');
    vi.advanceTimersByTime(300); // a's beat (26 s)
    expect(a.playState).toBe('running');
    expect(a.phase()).toBe(0);
    vi.advanceTimersByTime(1234);
    expect((b.phase() - a.phase() + 1000) % 1000).toBe(300);
    expect([a.timing.iterations, b.timing.iterations]).toEqual([Infinity, Infinity]);
    t.dispose();
  });

  it('a loop that alternates comes back on a beat that keeps its direction', () => {
    const wing = new Loop('skin-wing', { duration: 350, direction: 'alternate', startedAt: 0 });
    const t = page([wing]);
    vi.advanceTimersByTime(IDLE_SLEEP_MS + 100); // the 58th beat (index 57, odd: backwards) is running
    vi.advanceTimersByTime(1000);
    t.touch(); // 21.1 s; the old rhythm's next beats start at 21.35 s (index 61) and 21.7 s (index 62)
    vi.advanceTimersByTime(249);
    expect(wing.playState).toBe('finished');
    vi.advanceTimersByTime(1);
    expect(wing.playState).toBe('finished');
    vi.advanceTimersByTime(350);
    expect(wing.playState).toBe('running');
    t.dispose();
  });

  it('a slow loop with more than six seconds of its beat left holds still where it is', () => {
    const dust = new Loop('v075-dust', { duration: 60_000, startedAt: 0 });
    const t = page([dust]);
    vi.advanceTimersByTime(IDLE_SLEEP_MS);
    expect(dust.playState).toBe('paused');
    expect(dust.timing.iterations).toBe(Infinity);
    vi.advanceTimersByTime(30_000);
    const held = dust.currentTime;
    t.touch();
    expect(dust.playState).toBe('running');
    expect(dust.currentTime).toBe(held);
    t.dispose();
  });

  it('tells its hooks when the page rests and wakes, once each (the star slide stops with it)', () => {
    const calls: boolean[] = [];
    const loops: Loop[] = [];
    const t = page(loops, (resting) => calls.push(resting));
    vi.advanceTimersByTime(IDLE_SLEEP_MS);
    expect(calls).toEqual([true]);
    loops.push(new Loop('idle-urgency-draw', { duration: 1200 }));
    t.doc.dispatchEvent(new Event('animationstart'));
    vi.advanceTimersByTime(IDLE_SLEEP_MS);
    expect(calls).toEqual([true]);
    t.touch(); t.touch('pointermove');
    expect(calls).toEqual([true, false]);
    vi.advanceTimersByTime(IDLE_SLEEP_MS);
    expect(calls).toEqual([true, false, true]);
    t.dispose();
    expect(calls).toEqual([true, false, true, false]);
  });

  it('a loop someone else paused on purpose stays paused when the page wakes', () => {
    const breath = new Loop('hand-breath-a6');
    const t = page([breath]);
    vi.advanceTimersByTime(IDLE_SLEEP_MS + 100);
    breath.pause(); // the finger is on the card
    t.touch();
    expect(breath.playState).toBe('paused');
    expect(breath.timing.iterations).toBe(Infinity);
    t.dispose();
  });

  it('going quiet again before a loop has come back leaves it resting', () => {
    // A 32 s beat with 4 s left when the page goes quiet: it finishes (at 24 s) and rests.
    const slow = new Loop('futasaku-warm-pass', { duration: 32_000, startedAt: -8_000 });
    const t = page([slow]);
    vi.advanceTimersByTime(60_000);
    expect(slow.playState).toBe('finished');
    t.touch(); // its old rhythm begins a beat at 88 s; the page rests again at 80 s
    vi.advanceTimersByTime(IDLE_SLEEP_MS + 10);
    vi.advanceTimersByTime(30_000);
    expect(slow.playState).toBe('finished');
    t.dispose();
  });

  it('a loop that starts while the page rests gets its twenty seconds too', () => {
    const loops: Loop[] = [];
    const t = page(loops);
    vi.advanceTimersByTime(IDLE_SLEEP_MS + 100);
    const fresh = new Loop('idle-urgency-draw', { duration: 1200 });
    loops.push(fresh);
    t.doc.dispatchEvent(new Event('animationstart'));
    vi.advanceTimersByTime(IDLE_SLEEP_MS - 10);
    expect(fresh.log).toEqual([]);
    vi.advanceTimersByTime(20);
    expect(fresh.log.length).toBe(1);
    t.dispose();
  });

  it('nothing is decided while the page is hidden; coming back starts a fresh count', () => {
    const breath = new Loop('hand-breath-a6');
    const t = page([breath]);
    vi.advanceTimersByTime(10_000);
    t.doc.hidden = true; t.doc.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(60_000);
    expect(breath.log).toEqual([]);
    t.doc.hidden = false; t.doc.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(IDLE_SLEEP_MS - 10);
    expect(breath.log).toEqual([]);
    vi.advanceTimersByTime(20);
    expect(breath.log.length).toBe(1);
    t.dispose();
  });

  it('a loop that has not begun its first beat is simply paused and played again', () => {
    const late = new Loop('hand-breath-a4', { delay: 60_000 });
    const t = page([late]);
    vi.advanceTimersByTime(IDLE_SLEEP_MS + 10);
    expect(late.playState).toBe('paused');
    t.touch();
    expect(late.playState).toBe('running');
    t.dispose();
  });

  it('unmounting gives every loop back its endless timing and stops listening', () => {
    const breath = new Loop('hand-breath-a6');
    const loops = [breath];
    const t = page(loops);
    vi.advanceTimersByTime(IDLE_SLEEP_MS + 100);
    t.dispose();
    expect(breath.timing.iterations).toBe(Infinity);
    const other = new Loop('hand-breath-a5');
    loops.push(other);
    t.touch();
    t.doc.dispatchEvent(new Event('animationstart'));
    vi.advanceTimersByTime(IDLE_SLEEP_MS * 3);
    expect(other.log).toEqual([]);
  });
});

// Every endless loop in the game is sorted on purpose: a new one must be put in one list or the other,
// so a waiting indicator can never freeze by accident and a new decoration can never run forever.
const SRC = join(__dirname, '../src');
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : /\.(css|ts)$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
});
const sources = files(SRC).map((path) => ({ path, text: readFileSync(path, 'utf8') }));
const keyframes = new Set(sources.flatMap(({ text }) => [...text.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1] ?? '')));
/** Split a CSS value on its top-level commas (not the ones inside cubic-bezier(), var() or calc()). */
const layers = (value: string) => {
  const out: string[] = []; let depth = 0, start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '(') depth++; else if (value[i] === ')') depth--;
    else if (value[i] === ',' && depth === 0) { out.push(value.slice(start, i)); start = i + 1; }
  }
  return [...out, value.slice(start)];
};
const named = (text: string) => [...text.matchAll(/[\w-]+/g)].map((m) => m[0]).filter((w) => keyframes.has(w));
const endless = new Set<string>();
for (const { text } of sources) {
  for (const [, block = ''] of text.matchAll(/\{([^{}]*)\}/g)) {
    const everyLayer = /animation-iteration-count\s*:\s*infinite/.test(block);
    for (const [, value = ''] of block.matchAll(/(?:^|[;\s{])animation\s*:\s*([^;}]+)/g)) {
      for (const layer of layers(value)) if (everyLayer || /\binfinite\b/.test(layer)) for (const n of named(layer)) endless.add(n);
    }
    // A name set on its own can inherit `infinite` from another rule: those are sorted too.
    for (const [, value = ''] of block.matchAll(/animation-name\s*:\s*([^;}]+)/g)) for (const n of named(value)) endless.add(n);
  }
}

describe('idle sleep: every endless loop is sorted', () => {
  it('finds the loops (the scan is not empty by accident)', () => {
    for (const known of ['hand-breath-a6', 'v075-dust', 'smart-led-scroll', 'futasaku-wait-dot', 'idle-urgency-draw']) expect(endless).toContain(known);
  });
  it('each endless CSS loop is either awake or resting, never both', () => {
    const unsorted = [...endless].filter((n) => !AWAKE_LOOPS.has(n) && !RESTING_LOOPS.has(n));
    expect(unsorted).toEqual([]);
    expect([...AWAKE_LOOPS].filter((n) => RESTING_LOOPS.has(n))).toEqual([]);
  });
  it('the lists name only loops that exist', () => {
    const scripted = new Set(['duel-ticker', 'lesson-beat-breath']);
    const stale = [...AWAKE_LOOPS, ...RESTING_LOOPS].filter((n) => !keyframes.has(n) && !scripted.has(n));
    expect(stale).toEqual([]);
  });
  it('each endless script animation carries a sorted id', () => {
    const scripted = sources.filter(({ text }) => /iterations:\s*Infinity/.test(text)).map(({ path, text }) => ({
      path: path.slice(SRC.length + 1),
      ids: [...text.matchAll(/\.id\s*=\s*['"]([\w-]+)['"]|_ID\s*=\s*['"]([\w-]+)['"]/g)].map((m) => m[1] ?? m[2]),
    }));
    expect(scripted.map((s) => s.path).sort()).toEqual(['online/duel-hud.ts', 'player/lesson-breath.ts', 'ui/idle-sleep.ts']);
    expect(scripted.find((s) => s.path === 'online/duel-hud.ts')!.ids).toContain('duel-ticker');
    expect(AWAKE_LOOPS.has('duel-ticker')).toBe(true);
    expect(scripted.find((s) => s.path === 'player/lesson-breath.ts')!.ids).toContain('lesson-beat-breath');
    expect(RESTING_LOOPS.has('lesson-beat-breath')).toBe(true);
  });
});

describe('idle sleep is wired once, beside the hidden-tab pause', () => {
  it('main.ts mounts it', () => {
    const main = readFileSync(join(SRC, 'main.ts'), 'utf8');
    expect(main).toMatch(/import \{ mountIdleSleep \} from '\.\/ui\/idle-sleep\.js';/);
    expect(main.match(/mountIdleSleep\(/g)?.length).toBe(1);
    // The star background is the one endless motion that is not a looping animation: a chain of slides.
    expect(main).toMatch(/mountIdleSleep\(\{ onRest: restStars \}\);/);
  });
});
