// THE LAND BECOMES THE PLANET (win-scene/globe.ts; owner, 2026-12-31: "could it be going onto the planet landing on
// it --- perhaps if player has tiles it's his actual tiles map from the planet").
import { afterEach, describe, expect, it } from 'vitest';
import { RISE, around, berthFor, berthOver, nightAt, onBall, poseAt } from '../src/win-scene/globe.js';
import { landFrom, landOnPlanet, offerLand } from '../src/win-scene/my-land.js';

const from = { x: 195, y: 520 }, tile = 55, to = berthFor(390, 844);
const END = RISE.ms + RISE.settleMs;

describe('the way up', () => {
  it('starts as exactly the flat land that filled the screen', () => {
    const o = poseAt(0, from, to, tile);
    for (const [dx, dy] of [[0, 0], [55, 0], [-140, 260], [180, -500]] as const) {
      const at = onBall(dx, dy, o)!;
      expect(Math.hypot(at.x - from.x - dx, at.y - from.y - dy)).toBeLessThan(.5);
      expect([at.a, at.b, at.c, at.d].map((v) => Math.round(v * 100) / 100 + 0)).toEqual([1, 0, 0, 1]);
    }
  });
  it('ends as a ball in its place, home on its shoulder, nothing outside its edge', () => {
    const o = poseAt(END, from, to, tile);
    expect([o.cx, o.cy, o.r].map(Math.round)).toEqual([to.x, to.y, to.r].map(Math.round));
    const home = onBall(0, 0, o)!;
    expect(Math.abs(home.x - to.x)).toBeLessThan(.5);
    expect((to.y - home.y) / to.r).toBeCloseTo(RISE.shoulder, 2);
    for (let a = 0; a < 6.28; a += .2) for (let d = 0; d < 900; d += 30) {
      const at = onBall(Math.cos(a) * d, Math.sin(a) * d, o);
      if (at) expect(Math.hypot(at.x - o.cx, at.y - o.cy)).toBeLessThanOrEqual(o.r + .5);
    }
  });
  it('never jumps: two frames apart, a tile has moved a little', () => {
    for (const [dx, dy] of [[0, 0], [110, 90], [-165, -200]] as const) {
      let was = onBall(dx, dy, poseAt(0, from, to, tile))!;
      for (let t = 16; t <= END; t += 16) {
        const at = onBall(dx, dy, poseAt(t, from, to, tile));
        if (!at) break;
        expect(Math.hypot(at.x - was.x, at.y - was.y), `${dx},${dy} at ${t}`).toBeLessThan(24);
        was = at;
      }
    }
  });
  it('neighbours stay joined on the ball: a tile\'s own squeeze is the gap to the next one', () => {
    const o = poseAt(END, from, to, tile), here = onBall(60, 40, o)!, next = onBall(61, 40, o)!;
    expect(next.x - here.x).toBeCloseTo(here.a, 1);
    expect(next.y - here.y).toBeCloseTo(here.b, 1);
  });
  it('carries enough land to cover the ball we see', () => {
    const o = poseAt(END, from, to, tile);
    // straight down from home is the longest way round the ball to its edge
    let d = 0;
    while (onBall(0, d, o)) d += 5;
    expect(d / tile).toBeLessThanOrEqual(RISE.reach);
    expect(around('0,4')).toHaveLength(1 + 3 * RISE.reach * (RISE.reach + 1));
  });
  it('keeps the finish short, and the night comes only once it is a ball', () => {
    expect(RISE.ms + RISE.settleMs).toBeLessThan(1400);
    expect([nightAt(0), nightAt(.45), nightAt(1)]).toEqual([0, 0, 1]);
  });
});

describe('its place above the card', () => {
  it('fits the room there is, and steps back when there is none', () => {
    for (const top of [150, 240, 340, 420]) {
      const b = berthOver(390, top, 0)!;
      expect(b.y - b.r).toBeGreaterThanOrEqual(0);
      expect(b.y + b.r).toBeLessThan(top);
    }
    expect(berthOver(390, 100, 0)).toBeNull();
  });
});

describe('my own tiles on it', () => {
  afterEach(() => offerLand(() => null));
  const claims = [
    { cellId: '10,-4', ownerId: 'me', colour: '#111' }, { cellId: '11,-4', ownerId: 'me', colour: '#111' },
    { cellId: '9,-3', ownerId: 'you', colour: '#c05' }, { cellId: '60,-3', ownerId: 'you', colour: '#c05' },
  ];
  it('are seen from my home, no farther than the ball shows', () => {
    const land = landFrom(claims, 'me', '10,-4', RISE.reach)!;
    expect([...land.mine]).toEqual(['0,0', '1,0']);
    expect([...land.others]).toEqual([['-1,1', '#c05']]);
  });
  it('a guest, or a player with no tile yet, gets the land they just won', () => {
    expect(landFrom(claims, null, null, 12)).toBeNull();
    offerLand(() => landFrom(claims, 'nobody', null, 12));
    expect(landOnPlanet()).toBeNull();
    offerLand(() => landFrom([], 'me', '0,0', 12));
    expect(landOnPlanet()).toBeNull();
  });
});
