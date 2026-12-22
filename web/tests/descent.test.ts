// ONE UNBROKEN CAMERA (owner, 2026-12-22): the globe the menu showed is the one that flies down onto the
// board, exactly once, and it is always let go of whether or not it flew.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { leaveFrom, offerPlanet, parksPlanet, takePlanet, takeRise, type Craft } from '../src/descent/pad.js';
import { DESCENT } from '../src/descent/mount.js';
import { DESCENT_LIVE, descentOnRoute } from '../src/test-route.js';

const craft = (): Craft => ({ dive: vi.fn(() => true), hurry: vi.fn(), dispose: vi.fn() });
afterEach(() => { offerPlanet(() => null); leaveFrom(null); });

describe('the globe between the menu and a match', () => {
  it('is kept on /test only', () => {
    expect(DESCENT_LIVE).toBe(false);
    expect([descentOnRoute('/'), descentOnRoute('/test/'), descentOnRoute('/testing')]).toEqual([false, true, false]);
    expect(parksPlanet()).toBe(false); // (a unit test runs at no address)
  });
  it('is handed over by whoever holds it, and there may be none', () => {
    expect(takePlanet()).toBeNull();
    let held: Craft | null = craft();
    const first = held;
    offerPlanet(() => { const c = held; held = null; return c; });
    expect(takePlanet()).toBe(first);
    expect(takePlanet()).toBeNull();
  });
  it('rises once from the place the match left', () => {
    leaveFrom({ x: 1, y: 2, tilePx: 3 });
    expect(takeRise()).toEqual({ x: 1, y: 2, tilePx: 3 });
    expect(takeRise()).toBeNull();
  });
  it('shows the board before it lands, and gives up on a flight that never ends', () => {
    expect(DESCENT.boardAt).toBeLessThan(1);
    expect(DESCENT.giveUpMs).toBeGreaterThan(DESCENT.ms * 2);
    expect(DESCENT.ms).toBeLessThanOrEqual(1100);
  });
  it('out of time, the globe still ends on the tile: the order reaches the planet itself', () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
    expect(read('../src/descent/mount.ts')).toContain('craft.hurry(true);\n      if (end === land) limit = window.setTimeout(land, DESCENT.lastFrameMs);');
    expect(read('../src/online/world-planet.ts')).toContain('hurry: (now) => planet.hurry(now),');
  });
});
