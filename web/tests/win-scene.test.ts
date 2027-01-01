// WINNING AS A SCENE (win-scene/, /test only; owner, 2026-12-22: "Your land takes over the whole screen
// first, and the numbers come after"). The plan is pure: these pin what the player is promised.
import { afterEach, describe, expect, it } from 'vitest';
import { cellScale, centerOf, setBoardBulge } from '../src/ui/geom.js';
import { allCoords, allNeighbors, coordKey, hexDistance, parseKey } from '../../src/engine/index.js';
import { FLOOD, floodPlan, landing } from '../src/win-scene/plan.js';
import { RISE } from '../src/win-scene/globe.js';
import { strangleFinish } from '../src/logic/landmark.js';

const phone = { x0: -200, y0: -430, x1: 200, y1: 430 };
const desk = { x0: -520, y0: -300, x1: 700, y1: 320 };
const plan = (rect = phone, home = '0,4') => floodPlan(home, rect);

describe('the land takes the whole screen', () => {
  it('leaves no gap: every point of the screen is inside a hex of the flood', () => {
    for (const rect of [phone, desk]) {
      const at = floodPlan('0,4', rect).map((c) => c);
      for (let x = rect.x0; x <= rect.x1; x += 17) for (let y = rect.y0; y <= rect.y1; y += 17) {
        const near = Math.min(...at.map((c) => Math.hypot(c.x - x, c.y - y)));
        expect(near, `${x},${y}`).toBeLessThanOrEqual(30); // a hex reaches 30 at its corners
      }
    }
  });

  it('starts at my home and only ever spreads outward', () => {
    const cells = plan();
    const home = cells.find((c) => c.key === '0,4')!;
    expect(home.at).toBe(0);
    const c = centerOf('0,4');
    expect([home.x, home.y]).toEqual([c.x, c.y]);
    const mean = (d: number) => {
      const ring = cells.filter((k) => hexDistance(parseKey(k.key), parseKey('0,4')) === d);
      return ring.reduce((s, k) => s + k.at, 0) / ring.length;
    };
    for (let d = 1; d < 9; d++) expect(mean(d)).toBeGreaterThan(mean(d - 1));
  });

  it('takes the same short time on a phone and on a wide desktop', () => {
    for (const rect of [phone, desk]) {
      const last = Math.max(...floodPlan('0,4', rect).map((c) => c.at));
      expect(last).toBeLessThanOrEqual(FLOOD.spreadMs + FLOOD.jitterMs);
      expect(last).toBeGreaterThan(FLOOD.spreadMs * 0.9);
    }
    expect(FLOOD.spreadMs + FLOOD.jitterMs + FLOOD.landMs + FLOOD.holdMs).toBeLessThanOrEqual(1800);
  });

  it('sets off under the last beat of a Surround: the card about 3 s after the home begins to close, no beat before it shorter', () => {
    const beats = strangleFinish({ speed: 1, reduceMotion: false }, 'volcano');
    const kept = beats.filter((b) => b.k !== 'bloom').reduce((n, b) => n + b.ms, 0);
    expect(beats.map((b) => b.k)).toEqual(['pulse', 'hold', 'smother', 'bloom']);
    expect(kept).toBeGreaterThanOrEqual(1450);
    expect(FLOOD.underMs).toBeLessThan(beats.at(-1)!.ms);
    const card = (FLOOD.spreadMs + FLOOD.jitterMs) * RISE.spread + FLOOD.landMs - RISE.overlapMs + RISE.ms * RISE.card;
    expect(kept + FLOOD.underMs + 80 /* the hit-stop */ + card).toBeLessThanOrEqual(3300);
    // the ground is a ball by then, not half way there
    expect(RISE.card).toBeGreaterThanOrEqual(.55);
  });

  it('draws rows from the top down, so a thick tile hangs over the one behind it', () => {
    const cells = plan();
    for (let i = 1; i < cells.length; i++) expect(cells[i]!.y).toBeGreaterThanOrEqual(cells[i - 1]!.y - 1e-6);
  });

  it('is the same every time, and stays a sensible size', () => {
    expect(plan()).toEqual(plan());
    expect(plan().length).toBeLessThan(420);
    expect(new Set(plan().map((c) => c.key)).size).toBe(plan().length);
  });
});

describe('one tile landing', () => {
  it('is nothing before its time and exactly in place after it', () => {
    expect(landing(-1, false)).toBeNull();
    for (const mine of [true, false]) expect(landing(FLOOD.landMs, mine)).toEqual({ alpha: 1, scale: 1, lift: 0 });
  });
  it('new land grows into place; land that was already mine only lifts, never shrinks', () => {
    expect(landing(30, false)!.scale).toBeLessThan(1);
    for (let t = 0; t <= FLOOD.landMs; t += 10) {
      expect(landing(t, true)!.scale).toBe(1);
      expect(landing(t, true)!.lift).toBeGreaterThanOrEqual(0);
      expect(landing(t, false)!.scale).toBeLessThanOrEqual(1.05);
    }
  });
});

describe('on the board that is bent like a small planet', () => {
  afterEach(() => setBoardBulge(null));
  it('keeps every board hex exactly where the board has it, and leaves no gap past the rim', () => {
    const keys = allCoords(4).map(coordKey);
    setBoardBulge(keys);
    const cells = plan(desk);
    const by = new Map(cells.map((c) => [c.key, c] as const));
    for (const key of keys) {
      const c = by.get(key)!, at = centerOf(key);
      expect([c.x, c.y, c.s]).toEqual([at.x, at.y, cellScale(key)]);
    }
    for (const c of cells) for (const n of allNeighbors(parseKey(c.key))) {
      const o = by.get(coordKey(n));
      if (!o) continue;
      const apart = Math.hypot(o.x - c.x, o.y - c.y), reach = ((c.s + o.s) / 2) * Math.sqrt(3) * 30;
      expect(apart / reach, `${c.key} to ${o.key}`).toBeLessThan(1.05); // the thick sides cover a hair
      expect(apart / reach).toBeGreaterThan(0.9);
    }
  });
});
