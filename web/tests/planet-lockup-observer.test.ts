// THE LOGO GROUP NEVER RESIZES WHAT IT WATCHES FROM INSIDE ITS OBSERVER (2026-12-06). The lockup
// watches the wordmark and the menu column. When the wordmark's font arrives, fitting the logo to it
// resizes the column; done inside the ResizeObserver callback, that is a resize the browser cannot
// deliver in the same pass, and WebKit reports "ResizeObserver loop completed with undelivered
// notifications" as a page error (art-lab-ios on CI, once the lockup mounted before the font). The
// observer's report is acted on in the next frame, once however many reports arrive, and the globe
// behind the menu is told the group moved (LOCKUP_MOVED).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Callback = () => void;

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });

let observed: Callback | null = null;
let frames: Callback[] = [];
let writes = 0;
let moved = 0;
const listeners = new Map<string, Callback[]>();

beforeEach(() => {
  vi.resetModules();
  observed = null; frames = []; writes = 0; moved = 0; listeners.clear();
  const text = { nodeType: 3 };
  const title = { firstChild: text, getBoundingClientRect: () => rect(100, 300, 200, 40), querySelectorAll: () => [] };
  const inner = { style: { translate: '' } };
  const logo = {
    parentElement: null as unknown,
    style: { translate: '', setProperty: () => { writes++; } },
    getBoundingClientRect: () => rect(100, 200, 200, 57),
  };
  const stack = {
    insertBefore: (el: typeof logo) => { el.parentElement = stack; },
    closest: () => inner,
    querySelectorAll: () => [logo, title],
  };
  vi.stubGlobal('Node', { TEXT_NODE: 3 });
  vi.stubGlobal('DOMRect', class { constructor(public left: number, public top: number, public width: number, public height: number) {} });
  vi.stubGlobal('getComputedStyle', () => ({ letterSpacing: '0px' }));
  vi.stubGlobal('requestAnimationFrame', (fn: Callback) => { frames.push(fn); return frames.length; });
  vi.stubGlobal('ResizeObserver', class { constructor(cb: Callback) { observed = cb; } observe() {} disconnect() {} });
  vi.stubGlobal('Event', class { constructor(public type: string) {} });
  vi.stubGlobal('window', {
    innerWidth: 400, innerHeight: 800,
    addEventListener: (type: string, fn: Callback) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    dispatchEvent: (e: { type: string }) => { if (e.type === 'futasaku:lockup-moved') moved++; return true; },
  });
  vi.stubGlobal('document', {
    getElementById: (id: string) => (id === 'logo' ? logo : id === 'menu' ? {} : null),
    querySelector: (sel: string) => (sel === '#menu .menu-stack' ? stack : sel === '#menu .title' ? title : null),
    createElement: () => ({}),
    head: { append: () => undefined },
    documentElement: { classList: { add: () => undefined } },
    createRange: () => ({ selectNodeContents: () => undefined, getBoundingClientRect: () => rect(100, 300, 200, 40) }),
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

const flush = () => { const due = frames; frames = []; for (const fn of due) fn(); };

describe('the planet lockup observer', () => {
  it('fits once when mounted and tells the globe', async () => {
    const { mountPlanetLockup } = await import('../src/player/planet-lockup.js');
    mountPlanetLockup();
    expect(writes).toBe(1);
    expect(moved).toBe(1);
    expect(observed).not.toBeNull();
  });

  it('a size report changes nothing inside the observer; the fit lands in the next frame, once', async () => {
    const { mountPlanetLockup } = await import('../src/player/planet-lockup.js');
    mountPlanetLockup();
    const [w0, m0] = [writes, moved];
    observed!();
    observed!();
    expect(writes).toBe(w0); // nothing resized from inside the ResizeObserver callback
    expect(moved).toBe(m0);
    expect(frames).toHaveLength(1); // two reports in one pass: one frame asked for
    flush();
    expect(writes).toBe(w0 + 1);
    expect(moved).toBe(m0 + 1); // and the globe behind the menu is told
    observed!();
    expect(frames).toHaveLength(1); // a later report asks again
  });

  // Back from the Planet the logo came up 1 px wide and pushed the whole menu 51 px (a computer: 80) down a
  // moment later (2026-12-24): a hidden title has no width, and the word's negative letter-spacing made it 1.3.
  it('a hidden menu is not measured: the logo keeps the size it had', async () => {
    const { mountPlanetLockup } = await import('../src/player/planet-lockup.js');
    mountPlanetLockup();
    const w0 = writes;
    vi.stubGlobal('getComputedStyle', () => ({ letterSpacing: '-1.31px' }));
    (document as unknown as { createRange: unknown }).createRange = () => ({ selectNodeContents: () => undefined, getBoundingClientRect: () => rect(0, 0, 0, 0) });
    observed!();
    flush();
    expect(writes).toBe(w0);
  });

  it('a window resize still fits at once (it is not inside an observer)', async () => {
    const { mountPlanetLockup } = await import('../src/player/planet-lockup.js');
    mountPlanetLockup();
    const w0 = writes;
    for (const fn of listeners.get('resize') ?? []) fn();
    expect(writes).toBe(w0 + 1);
  });
});
