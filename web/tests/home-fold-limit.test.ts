// THE TILE THAT GOES HOME NEVER HANGS OVER THE MENU (2027-01-01): a globe that took it and then lost its graphics, or
// draws a few frames a minute, never says "done". The tile goes by itself after RIDE.rideMs.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FOLD, RIDE } from '../src/descent/ride.js';
import { installFakeDom, makeEl } from './helpers/fake-dom.js';

let page: ReturnType<typeof installFakeDom>;
beforeEach(() => {
  vi.useFakeTimers();
  page = installFakeDom();
  vi.stubGlobal('document', Object.assign(page.document, { documentElement: makeEl('html') }));
  vi.stubGlobal('window', { setTimeout, devicePixelRatio: 1 });
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => setTimeout(() => cb(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const leave = async () => {
  const { foldHome } = await import('../src/descent/fold.js');
  return foldHome({ board: { x: 0, y: 0, w: 300, h: 300 }, unit: { k: 1, x: 150, y: 150 }, lit: false, home: { x: 150, y: 250, tilePx: 40 },
    position: null, tile: { canvas: makeEl('canvas'), high: 40, cx: 20, cy: 20 } as never, to: { x: 195, y: 300 } });
};
const up = () => page.document.body.children.some((e) => e.className === 'home-fold');

test('a globe that took the tile and never finishes: the tile goes by itself', async () => {
  const { rise } = await leave();
  vi.advanceTimersByTime(FOLD.ms + 200);
  rise.wait();
  vi.advanceTimersByTime(RIDE.rideMs - 100);
  expect(up()).toBe(true); // an ordinary ride has all the time it needs
  vi.advanceTimersByTime(400);
  expect(up()).toBe(false);
  rise.end(); // a late "done" finds nothing left to do
  expect(up()).toBe(false);
});
test('a ride that ends in time ends as it did, and a globe that never comes is still given up early', async () => {
  const { rise } = await leave();
  vi.advanceTimersByTime(FOLD.ms + 200);
  rise.wait();
  rise.end();
  vi.advanceTimersByTime(300);
  expect(up()).toBe(false);
  await leave();
  vi.advanceTimersByTime(FOLD.ms + RIDE.waitMs + 300);
  expect(up()).toBe(false);
});
