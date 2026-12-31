// THE BULB'S KEY (web/src/bulb/mount.ts; docs/game/BULB.md): tap, tap again, touch anywhere, hold. The screen part, the light and
// the worker are stand-ins; what they are asked for is the test.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apply, legalActions, newMatch, viewFor } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { botSeed, chooseLevelAction } from '../../src/bots/levels.js';
import { bulbMoves } from '../src/logic/bulb-moves.js';
import { bulbIdeas } from '../src/logic/bulb.js';
import type { BulbMode } from '../src/logic/bulb.js';
import { HOLD_MS, mountBulb } from '../src/bulb/mount.js';
import { listenerBag, makeEl } from './helpers/fake-dom.js';

const seedOf = (s: State) => botSeed(s.seed, 8, s.turnNumber, 0);
/** The first of my steps, in a few fixed games, whose bulb has `n` ideas or more. */
const step = (n: number): State => {
  for (let g = 0; g < 12; g++) {
    let s = newMatch(300 + g);
    while (s.phase !== 'GAME_OVER') {
      const v = viewFor(s, s.actor);
      if (s.actor === 0 && s.turnNumber > 6 && bulbIdeas({ view: v, legal: legalActions(v), moves: bulbMoves(v, seedOf(s)), mode: 'moves', card: null }).length >= n) return s;
      s = apply(s, chooseLevelAction(v, 5, seedOf(s)));
    }
  }
  throw new Error('no such step');
};

const setUp = (first: State, o: { mode?: BulbMode | 'off'; lesson?: boolean } = {}) => {
  const key = makeEl('button');
  const page = { ...listenerBag(), documentElement: makeEl('html'), activeElement: null as unknown, querySelectorAll: () => [] };
  vi.stubGlobal('document', page); vi.stubGlobal('window', globalThis);
  const at = { state: first, mine: true };
  const words: (string | null)[] = [], lights: string[][] = [], store = new Map<string, string>();
  let rules = 0, shown = 0, repaints = 0, asks = 0;
  const screen = { show: () => { shown++; }, words: (w: { text: string } | null) => { words.push(w?.text ?? null); }, clear() {}, drop() {}, hush() {}, no() {} };
  const position = () => { const view = viewFor(at.state, 0); return { state: at.state, view, legal: at.mine ? legalActions(view) : [], mine: at.mine }; };
  const bulb = mountBulb(key as unknown as HTMLButtonElement, {
    position, mode: () => o.mode ?? 'moves', card: () => null,
    lesson: () => (o.lesson ? { level: 5, move: null } : null),
    ask: async (view) => { asks++; return bulbMoves(view, seedOf(at.state)); },
    screen: async () => screen as never, light: (s) => { lights.push(s); }, rules: () => { rules++; }, repaint: () => { repaints++; },
    store: { get: (k) => store.get(k) ?? null, set: (k, v) => store.set(k, v) },
  });
  const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
  const press = async () => { bulb.tap(); await settle(); };
  return { bulb, key, page, at, words, lights, store, settle, press, get rules() { return rules; }, get shown() { return shown; }, get repaints() { return repaints; }, get asks() { return asks; } };
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('one tap, one answer', () => {
  it('is ready before anybody asks: one question a step, however often the page renders', async () => {
    const t = setUp(step(1));
    for (let i = 0; i < 5; i++) t.bulb.update();
    await t.settle();
    expect(t.asks).toBe(1);
    expect(t.bulb.on()).toBe(false);
    expect(t.words).toEqual([]);
  });
  it('lights the board and says one line; the next tap gives the second idea, the one after ends it', async () => {
    const t = setUp(step(2));
    t.bulb.update(); await t.settle();
    await t.press();
    expect(t.bulb.on()).toBe(true);
    expect(t.key.getAttribute('aria-pressed')).toBe('true');
    expect(t.words).toHaveLength(1);
    await t.press();
    expect(t.words).toHaveLength(2);
    expect(t.words[1]).not.toBe(t.words[0]);
    while (t.bulb.on()) await t.press();
    expect(t.key.getAttribute('aria-pressed')).toBe('false');
    expect(t.lights.at(-1)).toEqual([]);
    expect(t.repaints).toBe(1);
  });
  it('asked before the answer is there: it comes by itself', async () => {
    const t = setUp(step(1));
    t.bulb.update();
    await t.press(); await t.settle();
    expect(t.bulb.on()).toBe(true);
  });
  it('touching anything puts it away, and the touch is left alone', async () => {
    const t = setUp(step(1));
    t.bulb.update(); await t.settle(); await t.press();
    const e = t.page.fire('pointerdown', { target: makeEl('div') });
    expect(t.bulb.on()).toBe(false);
    expect(e.defaultPrevented || e.stopped).toBe(false);
  });
  it('a new step puts it away and asks again', async () => {
    const t = setUp(step(1));
    t.bulb.update(); await t.settle(); await t.press();
    t.at.state = apply(t.at.state, legalActions(viewFor(t.at.state, 0))[0]!);
    t.bulb.update();
    expect(t.bulb.on()).toBe(false);
  });
  it('on their turn it only speaks: nothing dims, no move is shown', async () => {
    const t = setUp(step(1));
    t.at.state = { ...t.at.state, actor: 1 } as State; t.at.mine = false;
    t.bulb.update(); await t.press();
    expect(t.bulb.on()).toBe(false);
    expect(t.shown).toBe(0);
    expect(t.words).toHaveLength(1);
    expect(t.bulb.speaking()).toBe(true);
  });
});

describe('hold it for the rules', () => {
  it('a hold opens them, and the click that ends the hold does nothing more', () => {
    const t = setUp(step(1));
    t.key.fire('pointerdown', { button: 0 });
    vi.advanceTimersByTime(HOLD_MS + 1);
    expect(t.rules).toBe(1);
    expect(t.key.fire('click').stopped).toBe(true);
    expect(t.key.fire('click').stopped).toBe(false);
  });
  it('a short press is a tap', () => {
    const t = setUp(step(1));
    t.key.fire('pointerdown', { button: 0 }); vi.advanceTimersByTime(HOLD_MS - 50); t.key.fire('pointerup');
    vi.advanceTimersByTime(HOLD_MS);
    expect(t.rules).toBe(0);
    expect(t.key.fire('click').stopped).toBe(false);
  });
  it('right-click opens them too, once', () => {
    const t = setUp(step(1));
    expect(t.key.fire('contextmenu').defaultPrevented).toBe(true);
    expect(t.rules).toBe(1);
  });
});

describe('where it may not help', () => {
  it('Blitz and Ranked: never asks, never lights; a tap is the rules', async () => {
    const t = setUp(step(1), { mode: 'off' });
    t.bulb.update(); await t.press();
    expect([t.asks, t.shown, t.rules]).toEqual([0, 0, 1]);
    expect(t.key.dataset.glow).toBe('off');
  });
  it('against a person: warnings and rules, and the bot is never asked', async () => {
    const t = setUp(step(1), { mode: 'rules' });
    t.bulb.update(); await t.settle(); await t.press();
    expect(t.asks).toBe(0);
    expect(t.words).toHaveLength(1);
  });
});

it('is always lit in the levels', async () => {
  const t = setUp(step(1), { lesson: true });
  t.bulb.update(); await t.settle();
  expect(['soft', 'warm']).toContain(t.key.dataset.glow);
});
