// A SURFACE THAT IS BACK MUST BE SEEN (found 2026-12-24 by the random player: PLANET and Back, twice, and the
// main menu was up and open but fully transparent, with nothing left to press). An exit holds its last frame
// (opacity 0). Reopening jumped it to its end and forgot it, so it went on holding the surface at nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enterSurface, exitSurface, resetSurface } from '../src/ui/interface-motion.js';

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
});
