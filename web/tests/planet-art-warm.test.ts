// NOTHING IS BUILT AT THE PLANET TAP (2026-12-20).
//
// The globe draws with three programs. Two are built when it mounts on the menu. The third (the art
// that rises over a tile, and the homes) used to be built the first time its picture arrived, and for
// a visitor whose world shows no skinned land on the menu that was the moment they tapped the Planet:
// the page then stood still while the browser linked it. On a machine that draws without a graphics
// chip that wait was about half a second, and about two seconds once the Planet's doorway animated
// at the same instant (GitHub's cold-start-slow, 2026-12-20: 2,066 ms against a limit of 1,500).
//
// Asking the graphics system how a build went is what makes a page wait; sending the build off does
// not. So the work is done in two quiet steps on the menu: the third program is STARTED, and a while
// later it is COLLECTED, only once the browser says it is built. The tap then finds it standing.
// Pinned here:
//   - starting a program asks no question of the graphics system at all;
//   - finishing one asks, and reports a broken shader or program in the same words as before;
//   - the globe's renderer starts its third program once, however often it is told to;
//   - the start is handed to the graphics system at once (a globe at rest draws no frame to carry it);
//   - collecting never waits where the browser can say "not built yet": it answers "not yet";
//   - a program that was collected is the one that is used: its picture arriving asks nothing more;
//   - started but not yet collected, the picture arriving collects it there and then;
//   - with no head start, the picture arriving builds it there and then, as it always did;
//   - a renderer that is gone, or whose graphics were taken away, does nothing and never throws;
//   - a quiet moment is a short wait and then the browser's own idle time where there is one;
//     every wait is a single timer, there is a fixed number of them, and none repeats for ever.
import { describe, expect, it, vi } from 'vitest';
import { buildSphere } from '../src/sphere/geometry.js';
import { PlanetRenderer } from '../src/sphere/renderer.js';
import { compileProgram, finishProgram, startProgram } from '../src/sphere/space.js';
import { COLLECT_AFTER_MS, COLLECT_TRIES, QUIET_AFTER_MS, QUIET_WITHIN_MS, headStart, whenQuiet } from '../src/sphere/art-warm.js';

/** Every question a page can ask that makes it wait for the graphics system to finish. */
const QUESTIONS = ['getShaderParameter', 'getProgramParameter', 'getShaderInfoLog', 'getProgramInfoLog', 'getError', 'getUniformLocation', 'getAttribLocation', 'readPixels', 'finish'];

interface FakeOptions { compiles?: boolean; links?: boolean; canSayBuilt?: boolean }
/** The real number of the "is it built yet?" question (KHR_parallel_shader_compile). */
const COMPLETION_STATUS_KHR = 0x91b1;
/** A stand-in graphics context: it answers what the renderer asks and writes down every call. */
const fakeGl = (options: FakeOptions = {}) => {
  const calls: string[] = [];
  const state = { lost: false, built: false };
  const gl = new Proxy({} as Record<string, unknown>, {
    get(_target, name) {
      if (typeof name !== 'string') return undefined;
      if (/^[A-Z][A-Z0-9_]*$/.test(name)) return 1;
      return (...args: unknown[]) => {
        // "Is it built yet?" is answered at once and is no wait: written down under its own name.
        if (name === 'getProgramParameter' && args[1] === COMPLETION_STATUS_KHR) { calls.push('builtYet'); return state.built; }
        calls.push(name);
        if (name === 'getShaderParameter') return options.compiles ?? true;
        if (name === 'getProgramParameter') return options.links ?? true;
        if (name === 'getShaderInfoLog') return 'line 3: no';
        if (name === 'isContextLost') return state.lost;
        if (name === 'getExtension') return options.canSayBuilt && args[0] === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR } : null;
        if (name === 'getAttribLocation') return 0;
        if (name === 'getUniformLocation') return { uniform: args[1] };
        if (name === 'getParameter') return 4096;
        return name.startsWith('create') ? { made: name } : undefined;
      };
    },
  });
  const count = (name: string) => calls.filter((c) => c === name).length;
  const questions = () => calls.filter((c) => QUESTIONS.includes(c)).length;
  return { gl: gl as unknown as WebGLRenderingContext, calls, state, count, questions };
};

const sphere = buildSphere();
const mounted = (options: FakeOptions = {}) => {
  const fake = fakeGl(options);
  const canvas = { getContext: () => fake.gl, width: 300, height: 300, clientWidth: 300, clientHeight: 300 } as unknown as HTMLCanvasElement;
  const renderer = new PlanetRenderer(canvas, sphere);
  return { ...fake, renderer };
};
const picture = { width: 1024, height: 512 } as unknown as TexImageSource;
const box = { x: 0, y: 0, w: 1, h: 1 } as unknown as Parameters<PlanetRenderer['setHomes']>[1];

describe('starting a graphics program', () => {
  it('asks nothing: both shaders are sent to be compiled and the program to be linked', () => {
    const { gl, count, questions } = fakeGl();
    const started = startProgram(gl, 'v', 'f');
    expect(started.program).toBeTruthy();
    expect(count('compileShader')).toBe(2);
    expect(count('linkProgram')).toBe(1);
    expect(questions()).toBe(0);
  });

  it('is finished by asking, once it is needed', () => {
    const { gl, count } = fakeGl();
    const started = startProgram(gl, 'v', 'f');
    expect(finishProgram(gl, started)).toBe(started.program);
    expect(count('getProgramParameter')).toBe(1);
    expect(count('linkProgram')).toBe(1);
    // The shaders are let go once the program stands.
    expect(count('deleteShader')).toBe(2);
    expect(count('deleteProgram')).toBe(0);
  });

  it('reports a broken shader in the same words, and leaves nothing behind', () => {
    const { gl, count } = fakeGl({ compiles: false });
    expect(() => finishProgram(gl, startProgram(gl, 'v', 'f'))).toThrow('Graphics shader unavailable: line 3: no');
    expect(count('deleteShader')).toBe(2);
    expect(count('deleteProgram')).toBe(1);
  });

  it('reports a program that would not link in the same words, and leaves nothing behind', () => {
    const { gl, count } = fakeGl({ links: false });
    expect(() => finishProgram(gl, startProgram(gl, 'v', 'f'))).toThrow('Graphics program unavailable');
    expect(count('deleteShader')).toBe(2);
    expect(count('deleteProgram')).toBe(1);
  });

  it('the one-step helper is the two steps together', () => {
    const { gl, count } = fakeGl();
    expect(compileProgram(gl, 'v', 'f')).toBeTruthy();
    expect(count('linkProgram')).toBe(1);
    expect(() => compileProgram(fakeGl({ compiles: false }).gl, 'v', 'f')).toThrow('Graphics shader unavailable');
    expect(() => compileProgram(fakeGl({ links: false }).gl, 'v', 'f')).toThrow('Graphics program unavailable');
  });
});

describe("the globe's third program", () => {
  it('is not built when the globe mounts: two programs, as before', () => {
    const { count } = mounted();
    expect(count('linkProgram')).toBe(2);
  });

  it('is started without one question, and only once however often it is asked for', () => {
    const { renderer, count, questions } = mounted();
    const before = questions();
    renderer.warmOverhang();
    expect(count('linkProgram')).toBe(3);
    expect(questions()).toBe(before);
    // Handed over at once, for a globe at rest that draws no frame to carry it; never waited for.
    expect(count('flush')).toBe(1);
    expect(count('finish')).toBe(0);
    renderer.warmOverhang();
    renderer.warmOverhang();
    expect(count('linkProgram')).toBe(3);
    expect(questions()).toBe(before);
  });

  it('is collected without a wait where the browser can say it is not built yet', () => {
    const { renderer, state, count, questions } = mounted({ canSayBuilt: true });
    renderer.warmOverhang();
    const before = questions();
    expect(renderer.collectOverhang()).toBe(false);
    expect(renderer.collectOverhang()).toBe(false);
    expect(count('builtYet')).toBe(2);
    expect(questions()).toBe(before);
    state.built = true;
    expect(renderer.collectOverhang()).toBe(true);
    expect(count('getProgramParameter')).toBe(3);
    expect(questions()).toBeGreaterThan(before);
    // Collected: nothing more is ever asked or built.
    const after = questions();
    expect(renderer.collectOverhang()).toBe(true);
    expect(questions()).toBe(after);
    expect(count('linkProgram')).toBe(3);
  });

  it('is collected by asking where the browser cannot say (the build has had its time)', () => {
    const { renderer, count } = mounted();
    renderer.warmOverhang();
    expect(renderer.collectOverhang()).toBe(true);
    expect(count('builtYet')).toBe(0);
    expect(count('getProgramParameter')).toBe(3);
  });

  it('has nothing to collect, and says so, when nothing was started', () => {
    const { renderer, count, questions } = mounted({ canSayBuilt: true });
    const before = questions();
    expect(renderer.collectOverhang()).toBe(true);
    expect(questions()).toBe(before);
    expect(count('linkProgram')).toBe(2);
  });

  it('once collected, is the program used: its picture arriving asks nothing and links nothing', () => {
    const { renderer, state, count, questions } = mounted({ canSayBuilt: true });
    renderer.warmOverhang();
    state.built = true;
    renderer.collectOverhang();
    const before = questions();
    renderer.setHomes(picture, box, [2, 1]);
    renderer.setHomes(picture, box, [2, 1]);
    renderer.warmOverhang();
    expect(questions()).toBe(before);
    expect(count('linkProgram')).toBe(3);
  });

  it('started but not yet collected, is collected when its picture arrives: nothing new is linked', () => {
    const { renderer, count } = mounted({ canSayBuilt: true });
    renderer.warmOverhang();
    renderer.setHomes(picture, box, [2, 1]);
    expect(count('linkProgram')).toBe(3);
    expect(count('getProgramParameter')).toBe(3);
    expect(renderer.collectOverhang()).toBe(true);
  });

  it('with no head start, is built when its picture arrives, as it always was', () => {
    const { renderer, count } = mounted();
    renderer.setHomes(picture, box, [2, 1]);
    expect(count('linkProgram')).toBe(3);
    renderer.setHomes(picture, box, [2, 1]);
    expect(count('linkProgram')).toBe(3);
  });

  it('a head start that failed breaks nothing, and is found out where it always was: when the picture arrives', () => {
    const fake = fakeGl();
    let links = true;
    const gl = new Proxy(fake.gl as unknown as Record<string, unknown>, {
      get: (target, name) => (name === 'getProgramParameter' ? () => { fake.calls.push('getProgramParameter'); return links; } : target[name as string]),
    }) as unknown as WebGLRenderingContext;
    const renderer = new PlanetRenderer({ getContext: () => gl, width: 300, height: 300 } as unknown as HTMLCanvasElement, sphere);
    links = false;
    expect(() => renderer.warmOverhang()).not.toThrow();
    expect(renderer.collectOverhang()).toBe(true);
    expect(() => renderer.setHomes(picture, box, [2, 1])).toThrow('Graphics program unavailable');
  });

  it('does nothing once the renderer is gone, and lets go of a program it started', () => {
    const gone = mounted();
    gone.renderer.dispose();
    gone.renderer.warmOverhang();
    expect(gone.renderer.collectOverhang()).toBe(true);
    expect(gone.count('linkProgram')).toBe(2);

    const started = mounted();
    started.renderer.warmOverhang();
    const deleted = started.count('deleteProgram');
    started.renderer.dispose();
    // The two it mounted with and the one it started.
    expect(started.count('deleteProgram')).toBe(deleted + 3);
  });

  it('does nothing, and never throws, when the graphics were taken away', () => {
    const { renderer, state, count, questions } = mounted({ canSayBuilt: true });
    state.lost = true;
    expect(() => renderer.warmOverhang()).not.toThrow();
    expect(count('linkProgram')).toBe(2);
    state.lost = false;
    renderer.warmOverhang();
    state.lost = true;
    const before = questions();
    expect(renderer.collectOverhang()).toBe(true);
    expect(questions()).toBe(before);
  });
});

/** A stand-in window: timers and idle requests are kept, and run when the test says so. */
const fakeWindow = (idle = true) => {
  const timers: { work: () => void; ms: number }[] = [];
  const idles: { work: () => void; timeout: number | undefined }[] = [];
  const win = {
    setTimeout: (work: () => void, ms = 0) => { timers.push({ work, ms }); return timers.length; },
    ...(idle ? { requestIdleCallback: (work: () => void, options?: { timeout: number }) => { idles.push({ work, timeout: options?.timeout }); return idles.length; } } : {}),
  };
  /** Run everything that is waiting right now (not what that work asks for in turn). */
  const turn = () => { for (const t of timers.splice(0)) t.work(); for (const i of idles.splice(0)) i.work(); };
  return { win, timers, idles, turn };
};

describe('a quiet moment', () => {
  it("is a short wait and then the browser's own idle time, with a latest time", () => {
    const { win, timers, idles } = fakeWindow();
    const work = vi.fn();
    whenQuiet(work, win);
    expect(timers.map((t) => t.ms)).toEqual([QUIET_AFTER_MS]);
    expect(idles).toHaveLength(0);
    timers.shift()!.work();
    expect(work).not.toHaveBeenCalled();
    expect(idles.map((i) => i.timeout)).toEqual([QUIET_WITHIN_MS]);
    idles.shift()!.work();
    expect(work).toHaveBeenCalledTimes(1);
    expect(timers).toHaveLength(0);
    expect(idles).toHaveLength(0);
  });

  it('is the wait alone where there is no idle time to ask for (the iPhone engine)', () => {
    const { win, timers } = fakeWindow(false);
    const work = vi.fn();
    whenQuiet(work, win, 300);
    expect(timers.map((t) => t.ms)).toEqual([300]);
    timers.shift()!.work();
    expect(work).toHaveBeenCalledTimes(1);
    expect(timers).toHaveLength(0);
  });

  it('never lets the work it was given break the page', () => {
    const { win, turn } = fakeWindow();
    whenQuiet(() => { throw Error('no'); }, win);
    expect(() => { turn(); turn(); }).not.toThrow();
  });

  it('is clear of the first paint, and not so late a visitor usually beats it', () => {
    expect(QUIET_AFTER_MS).toBeGreaterThanOrEqual(500);
    expect(QUIET_AFTER_MS).toBeLessThanOrEqual(2000);
    expect(QUIET_WITHIN_MS).toBeGreaterThanOrEqual(1000);
    expect(QUIET_WITHIN_MS).toBeLessThanOrEqual(3000);
    expect(COLLECT_AFTER_MS).toBeGreaterThanOrEqual(1000);
    expect(COLLECT_AFTER_MS).toBeLessThanOrEqual(3000);
    expect(COLLECT_TRIES).toBeGreaterThanOrEqual(2);
    expect(COLLECT_TRIES).toBeLessThanOrEqual(6);
  });
});

describe('a head start', () => {
  /** Run the waiting work until nothing waits, and count how many timers that took. */
  const play = (collects: boolean[]) => {
    const { win, timers, idles, turn } = fakeWindow();
    const order: string[] = [];
    let waits = 0;
    headStart({ start: () => { order.push('start'); }, collect: () => { order.push('collect'); return collects.shift() ?? false; } }, win);
    for (let i = 0; i < 100 && (timers.length || idles.length); i++) { waits += timers.length; turn(); }
    return { order, waits, left: timers.length + idles.length };
  };

  it('starts in one quiet moment and collects in a later one', () => {
    const { win, timers, idles, turn } = fakeWindow();
    const order: string[] = [];
    headStart({ start: () => { order.push('start'); }, collect: () => { order.push('collect'); return true; } }, win);
    expect(order).toEqual([]);
    expect(timers.map((t) => t.ms)).toEqual([QUIET_AFTER_MS]);
    turn();
    expect(order).toEqual(['start']);
    // The build is left alone for a while before anything is asked of it.
    expect(timers.map((t) => t.ms)).toEqual([COLLECT_AFTER_MS]);
    turn();
    expect(order).toEqual(['start', 'collect']);
    expect(timers.length + idles.length).toBe(0);
  });

  it('stops as soon as it has collected', () => {
    expect(play([true])).toEqual({ order: ['start', 'collect'], waits: 2, left: 0 });
    expect(play([false, true])).toEqual({ order: ['start', 'collect', 'collect'], waits: 3, left: 0 });
  });

  it('gives up after a fixed number of tries: nothing repeats for ever', () => {
    const played = play([]);
    expect(played.order).toEqual(['start', ...Array<string>(COLLECT_TRIES).fill('collect')]);
    expect(played.waits).toBe(1 + COLLECT_TRIES);
    expect(played.left).toBe(0);
  });

  it('a start that breaks stops there, and a collect that breaks is not tried again', () => {
    const { win, timers, idles, turn } = fakeWindow();
    headStart({ start: () => { throw Error('no'); }, collect: () => true }, win);
    expect(() => { turn(); turn(); turn(); }).not.toThrow();
    expect(timers.length + idles.length).toBe(0);

    const second = fakeWindow();
    let collects = 0;
    headStart({ start: () => undefined, collect: () => { collects++; throw Error('no'); } }, second.win);
    expect(() => { for (let i = 0; i < 20; i++) second.turn(); }).not.toThrow();
    expect(collects).toBe(1);
    expect(second.timers.length + second.idles.length).toBe(0);
  });
});
