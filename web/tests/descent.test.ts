// ONE UNBROKEN CAMERA (owner, 2026-12-22): the globe the menu showed is the one that flies down onto the
// board, exactly once, and it is always let go of whether or not it flew.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { boardIsDown, boardIsHome, comingDown, leaveFrom, offerPlanet, parksPlanet, takePlanet, takeRise, type Craft } from '../src/descent/pad.js';
import { DESCENT } from '../src/descent/mount.js';
import { RIDE, homeTurn } from '../src/descent/ride.js';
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
    const rise = { at: { x: 1, y: 2, tilePx: 3 }, seated: Promise.resolve(), wait: () => 0, step: vi.fn(), end: vi.fn() };
    leaveFrom(rise);
    expect(takeRise()).toBe(rise);
    expect(takeRise()).toBeNull();
  });
  it('shows the board before it lands, and gives up on a flight that never ends', () => {
    expect(DESCENT.boardAt).toBeLessThan(1);
    expect(DESCENT.giveUpMs).toBeGreaterThan(DESCENT.ms * 2);
    expect(DESCENT.giveUpMs).toBe(3200); // web/e2e/descent.ts GIVE_UP_MS
    expect(DESCENT.ms).toBeLessThanOrEqual(1100);
  });
  it('out of time, the globe still ends on the tile: the order reaches the planet itself', () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
    expect(read('../src/descent/mount.ts')).toContain('craft.hurry(true);\n      if (end === land) limit = window.setTimeout(land, DESCENT.lastFrameMs);');
    expect(read('../src/online/world-planet.ts')).toContain('hurry: (now) => planet.hurry(now),');
  });
});

describe('the match\'s own opening', () => {
  it('waits until the board is down, and not at all without a flight', async () => {
    comingDown(null);
    await boardIsDown();
    let land = (): void => undefined, opened = false;
    comingDown(new Promise((done) => { land = done; }));
    const opening = boardIsDown().then(() => { opened = true; });
    await new Promise((r) => setTimeout(r, 5));
    expect(opened).toBe(false);
    land();
    await opening;
    expect(opened).toBe(true);
    comingDown(null);
  });
  it('my land has turned into the set I play before the board is whole', () => {
    expect([homeTurn(0), homeTurn(RIDE.turnFrom), homeTurn(RIDE.turnTo), homeTurn(1)]).toEqual([0, 0, 1, 1]);
    expect(RIDE.turnTo).toBeLessThan(DESCENT.boardAt);
  });
});

describe('the globe behind the menu', () => {
  it('is built once the board has become a tile and lies still, and at once when nothing folds', async () => {
    leaveFrom(null);
    await boardIsHome();
    let seat = (): void => undefined, built = false;
    leaveFrom({ at: { x: 0, y: 0, tilePx: 1 }, seated: new Promise((done) => { seat = done; }), wait: () => 0, step: () => undefined, end: () => undefined });
    const building = boardIsHome().then(() => { built = true; });
    await new Promise((r) => setTimeout(r, 5));
    expect(built).toBe(false);
    seat();
    await building;
    expect(built).toBe(true);
    leaveFrom(null);
  });
});
