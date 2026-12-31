import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AIM_MS, aimedAt, sinceMoved } from '../src/logic/pile-aim.js';
import { mountPileAim } from '../src/app/pile-aim.js';

// Measured at 1440x900: at rest, and where they stand 300 ms into my Draw step.
const stood = { deck: { left: 1233, right: 1305, top: 510, bottom: 630 }, discard: { left: 1313, right: 1385, top: 510, bottom: 630 } };

describe('a tap on the piles as they slide aside', () => {
  it('counts for the pile that stood there when the finger set off', () => {
    expect(aimedAt({ x: 1269, y: 570, stood, since: 160 })).toBe('deck');    // the Throw pile may have slid under the finger
    expect(aimedAt({ x: 1378, y: 570, stood, since: 160 })).toBe('discard'); // nothing may be there any more
  });
  it('leaves every other tap alone', () => {
    expect(aimedAt({ x: 1269, y: 570, stood, since: AIM_MS + 1 })).toBeNull(); // seen, and aimed at
    expect(aimedAt({ x: 1180, y: 570, stood, since: 160 })).toBeNull();        // new ground
    expect(aimedAt({ x: 1269, y: 570, stood: null, since: 160 })).toBeNull();  // never seen at rest
  });
  // GitHub, 2026-12-31: the finger landed 244 ms into the step, a busy page handled it at 465 ms, and the wrong card was drawn.
  it('counts from when the finger landed, not from when a busy page got round to it', () => {
    expect(sinceMoved({ landed: 1244, now: 1465, moved: 1000 })).toBe(244);
    expect(sinceMoved({ landed: 980, now: 1300, moved: 1000 })).toBe(0);            // on its way before the piles moved
    expect(sinceMoved({ landed: 1200, now: 1300, moved: Infinity })).toBe(0);       // the move is not on the screen yet
    expect(sinceMoved({ landed: 1798731282000, now: 1200, moved: 1000 })).toBe(200); // a browser that stamps with the date
    expect(sinceMoved({ landed: 0, now: 1200, moved: 1000 })).toBe(200);             // or with nothing
    expect(sinceMoved({ landed: 1200, now: 1200, moved: -Infinity })).toBe(Infinity);
  });
});

// The whole tap, with a page small enough to read: two piles, a finger, and the order things reach the page in.
describe('the whole tap', () => {
  type Name = 'deck' | 'discard';
  let drawn: Name[], felt: number, win: EventTarget, step: (s: string) => void, frame: () => void;
  const pile = (id: Name) => {
    const el = { id, getBoundingClientRect: () => ({ ...stood[id], width: 72 }), closest: (s: string) => (s === '#futa04-box' || s.includes(`#${id}`) ? el : null),
      click: () => { send('click', id); } };
    return el;
  };
  const piles = { deck: pile('deck'), discard: pile('discard') };
  // as in the game: a click that reaches a pile draws from it
  const send = (type: string, on: Name): boolean => {
    const e = Object.assign(new Event(type, { cancelable: true }), { button: 0, isPrimary: true, clientX: 1269, clientY: 570 });
    Object.defineProperties(e, { target: { value: piles[on] }, timeStamp: { value: performance.now() } });
    const before = felt;
    win.dispatchEvent(e);
    return felt > before;
  };
  beforeEach(() => {
    vi.useFakeTimers();
    drawn = []; felt = 0; win = new EventTarget();
    const root = { dataset: { step: 'opp' } as Record<string, string> };
    let seen = () => {}; const frames: (() => void)[] = [];
    vi.stubGlobal('window', Object.assign(win, { setTimeout: globalThis.setTimeout }));
    vi.stubGlobal('document', { documentElement: root, getElementById: (id: Name) => piles[id] });
    vi.stubGlobal('MutationObserver', class { constructor(f: () => void) { seen = f; } observe() {} });
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
    step = (s) => { root.dataset.step = s; seen(); };
    frame = () => { for (const f of frames.splice(0)) f(); };
    mountPileAim();
    win.addEventListener('pointerdown', () => { felt++; });
    win.addEventListener('click', (e) => { drawn.push((e.target as unknown as { id: Name }).id); });
    step('throw'); vi.advanceTimersByTime(500);
    step('draw');
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('the Throw pile is already under the finger: the Draw pile gives the card', () => {
    frame(); vi.advanceTimersByTime(200);
    expect(send('pointerdown', 'discard')).toBe(false); // the Throw pile never feels it
    send('pointerup', 'discard'); send('click', 'discard');
    expect(drawn).toEqual(['deck']);
  });
  it('the piles slide between the finger coming down and lifting: still the Draw pile', () => {
    expect(send('pointerdown', 'deck')).toBe(true);     // the right pile: it feels the press as always
    frame(); vi.advanceTimersByTime(300);
    send('pointerup', 'discard'); send('click', 'discard');
    expect(drawn).toEqual(['deck']);
  });
  it('an ordinary tap is one draw, from the pile that was tapped', () => {
    send('pointerdown', 'deck'); send('pointerup', 'deck'); send('click', 'deck');
    expect(drawn).toEqual(['deck']);
    frame(); vi.advanceTimersByTime(AIM_MS + 100);
    send('pointerdown', 'discard'); send('pointerup', 'discard'); send('click', 'discard');
    expect(drawn).toEqual(['deck', 'discard']);
  });
  it('the time runs from the first picture of the move, however late a slow phone paints it', () => {
    vi.advanceTimersByTime(AIM_MS + 200);
    frame();
    send('pointerdown', 'discard'); send('pointerup', 'discard'); send('click', 'discard');
    expect(drawn).toEqual(['deck']);
  });
});
