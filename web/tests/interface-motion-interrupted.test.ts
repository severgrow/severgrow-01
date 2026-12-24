// A SURFACE THAT IS BACK MUST BE SEEN (found 2026-12-24 by the random player: PLANET and Back, twice, and the
// main menu was up and open but fully transparent, with nothing left to press). An exit holds its last frame
// (opacity 0). Reopening jumped it to its end and forgot it, so it went on holding the surface at nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enterSurface, exitSurface, neverStranded, resetSurface, seenAfter } from '../src/ui/interface-motion.js';

type Frame = { opacity?: number };
/** An element whose opacity is what the browser would paint: the last animation still in effect, or its own. */
class Surface {
  nodeType = 1; dataset: Record<string, string> = {}; inert = false;
  style = { removeProperty: () => undefined };
  classList = { add: () => undefined, remove: () => undefined };
  held: { frames: Frame[]; end: boolean }[] = [];
  setAttribute(n: string) { if (n === 'inert') this.inert = true; }
  removeAttribute(n: string) { if (n === 'inert') this.inert = false; }
  animate(frames: Frame[], { duration }: { duration: number }) {
    const effect = { frames, end: false }; this.held.push(effect);
    let done!: () => void, lost!: (e: Error) => void;
    const finished = new Promise<void>((ok, no) => { done = ok; lost = no; });
    const finish = () => { effect.end = true; done(); };
    const timer = setTimeout(finish, duration);
    return { finished, finish: () => { clearTimeout(timer); finish(); },
      cancel: () => { clearTimeout(timer); this.held = this.held.filter((e) => e !== effect); lost(new Error('AbortError')); } };
  }
  get opacity() { const e = this.held.at(-1); return e ? (e.end ? e.frames.at(-1)! : e.frames[0]!).opacity : 1; }
}
const surface = () => new Surface() as unknown as HTMLElement & Surface;
let reduced = false;

describe('a surface interrupted on its way', () => {
  beforeEach(() => {
    vi.useFakeTimers(); reduced = false;
    vi.stubGlobal('document', { documentElement: { classList: { contains: () => reduced } } });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('reopened while it leaves: it is seen, and nothing holds it any more', async () => {
    const el = surface(), gone = vi.fn();
    exitSurface(el, { onDone: gone });
    await vi.advanceTimersByTimeAsync(40);
    enterSurface(el);
    await vi.advanceTimersByTimeAsync(1000);
    expect(el.opacity).toBe(1);
    expect(el.held).toHaveLength(0);
    expect(gone).not.toHaveBeenCalled(); // the old goodbye never hides what is back
    expect(el.inert).toBe(false);
  });

  it('put back at once, without motion, while it leaves: seen the same way', async () => {
    for (const how of [() => ({ duration: 0 }), () => { reduced = true; return {}; }]) {
      reduced = false;
      const el = surface();
      exitSurface(el);
      await vi.advanceTimersByTimeAsync(40);
      enterSurface(el, how());
      expect(el.opacity).toBe(1);
      await vi.advanceTimersByTimeAsync(1000);
      expect(el.opacity).toBe(1);
      expect(el.held).toHaveLength(0);
    }
  });

  it('in, out, in, out, in as fast as fingers go: seen at the end, with nothing piled up', async () => {
    const el = surface();
    for (let i = 0; i < 6; i++) { enterSurface(el); await vi.advanceTimersByTimeAsync(30); exitSurface(el); await vi.advanceTimersByTimeAsync(30); }
    enterSurface(el);
    await vi.advanceTimersByTimeAsync(1000);
    expect(el.opacity).toBe(1);
    expect(el.held).toHaveLength(0);
  });

  it('reset after an interrupted goodbye leaves the surface as its own style has it', async () => {
    const el = surface();
    exitSurface(el); await vi.advanceTimersByTimeAsync(30); exitSurface(el); await vi.advanceTimersByTimeAsync(30);
    resetSurface(el);
    await vi.advanceTimersByTimeAsync(1000);
    expect(el.opacity).toBe(1);
    expect(el.held).toHaveLength(0);
  });

  // The random player again, on GitHub (2026-12-24): the menu's entrance was "running" with its clock at 0 for 30 s.
  // Some compositors accept an animation and never start it; its first frame is opacity 0.
  it('an entrance the browser never starts: the surface is there all the same, well within a second', async () => {
    const el = surface();
    const real = el.animate.bind(el);
    el.animate = ((frames: Frame[]) => ({ ...real(frames, { duration: 1e9 }), currentTime: 0 })) as never;
    enterSurface(el);
    expect(el.opacity).toBe(0);
    await vi.advanceTimersByTimeAsync(900);
    expect(el.opacity).toBe(1);
    expect(el.dataset.ixState).toBe('open');
  });

  it('an entrance that is only late plays to its end: a clock that moves is never cut off', async () => {
    const el = surface(), began = Date.now() + 380;
    const real = el.animate.bind(el);
    let cut = 0;
    el.animate = ((frames: Frame[]) => { const a = real(frames, { duration: 1100 }); return { ...a, cancel: () => { if (Date.now() < began + 700) cut++; a.cancel(); },
      get currentTime() { return Math.max(0, Date.now() - began); } }; }) as never;
    enterSurface(el);
    await vi.advanceTimersByTimeAsync(3000);
    expect(cut).toBe(0);
    expect(el.dataset.ixState).toBe('open');
  });

  it('a stranded entrance that has since left, or come back, is not touched by the old limit', async () => {
    const el = surface(), gone = vi.fn();
    enterSurface(el);
    await vi.advanceTimersByTimeAsync(60);
    exitSurface(el, { onDone: gone });
    await vi.advanceTimersByTimeAsync(2000);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(el.dataset.ixState).toBe('closed');
  });

  it('a key, a picture: what never starts is let go, what is late or done is left alone', async () => {
    const make = (clock: () => number, playState = 'running') => ({ playState, cancel: vi.fn(), get currentTime() { return clock(); } });
    const began = Date.now() + 450;
    const stuck = make(() => 0), late = make(() => Math.max(0, Date.now() - began)), done = make(() => 150, 'finished');
    neverStranded([stuck, late, done] as unknown as Animation[], 150);
    await vi.advanceTimersByTimeAsync(700);
    expect(stuck.cancel).toHaveBeenCalledTimes(1);
    late.playState = 'finished';
    await vi.advanceTimersByTimeAsync(3000);
    expect(late.cancel).not.toHaveBeenCalled();
    expect(done.cancel).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0); // it looks a time or two and is gone: nothing ticks
  });

  it("an entrance written in CSS (the board's rise) has the same limit: asked for once its time is up", async () => {
    const stuck = { playState: 'running', currentTime: 0, cancel: vi.fn() }, over = { playState: 'finished', currentTime: 528, cancel: vi.fn() };
    const getAnimations = vi.fn(() => [stuck, over]);
    seenAfter({ getAnimations } as unknown as HTMLElement, 528);
    expect(getAnimations).not.toHaveBeenCalled(); // nothing is read while the screen opens
    await vi.advanceTimersByTimeAsync(1100);
    expect(stuck.cancel).toHaveBeenCalledTimes(1);
    expect(over.cancel).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    seenAfter(null, 528);
    expect(vi.getTimerCount()).toBe(0);
  });
});
