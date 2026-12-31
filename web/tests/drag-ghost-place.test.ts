// The card under the finger (ui/drag-layer.ts), driven through its own listeners: it is placed before it is ever painted, and a
// finger that stops while the card is still shrinking finds it where it belongs (owner, 2026-12-31: "nothing can look or feel cheap").
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeEl, listenerBag } from './helpers/fake-dom';
import type { FakeEl } from './helpers/fake-dom';
import { newGame, legalActions, viewFor } from '../../src/engine/index.js';
import type { State } from '../../src/engine/index.js';
import { mountDragLayer } from '../src/ui/drag-layer';

const FULL = { w: 95, h: 121 }, MINI = { w: 37, h: 47 };
const at = (t: string | undefined) => (/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(t ?? '') ?? []).slice(1).map(Number) as [number, number];

const table = () => {
  const start = newGame(7), state: State = { ...start, phase: 'ACT', actor: 0, turnPlayer: 0 };
  const view = viewFor(state, 0), legal = legalActions(view), grow = legal.find((a) => a.t === 'Sprout')!;
  const key = grow.t === 'Sprout' ? `${grow.coord.q},${grow.coord.r}` : '';
  const doc = listenerBag(), body = makeEl('body'), head = makeEl('head');
  const boxed = (tag: string) => {
    const el = makeEl(tag) as FakeEl & { getBoundingClientRect(): object; querySelector(q: string): FakeEl | null };
    // the browser's answer mid-morph: still (nearly) the big card
    el.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, width: FULL.w, height: FULL.h });
    return el;
  };
  const steps: ((now: number) => void)[] = [];
  vi.stubGlobal('document', { ...doc, body, head, hidden: false, createElement: boxed });
  vi.stubGlobal('window', { ...listenerBag(), setTimeout: () => 1, clearTimeout: () => undefined });
  vi.stubGlobal('requestAnimationFrame', (f: (now: number) => void) => steps.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  const hand = makeEl('div'), card = boxed('div');
  card.className = 'card'; card.dataset.card = String(grow.t === 'Sprout' ? grow.card : 0);
  card.closest = () => card; hand.append(card);
  const layer = mountDragLayer({
    canDrag: () => true, view: () => view, legal: () => legal, sel: () => ({ card: null, hex: null, kind: null }) as never,
    keyAt: (_x: number, y: number) => (y < 400 ? key : null), pointOf: () => null, overDiscardPile: () => false,
    commit: () => undefined, openBloom: () => undefined, led: () => undefined, onEnterTarget: () => undefined,
    reducedMotion: () => false, flyBack: () => undefined,
  } as never);
  layer.attachHand(hand as never);
  const point = (x: number, y: number, t: number) => ({ pointerId: 1, button: 0, clientX: x, clientY: y, timeStamp: t, target: card });
  hand.fire('pointerdown', point(500, 700, 0));
  return {
    move: (x: number, y: number, t: number) => { doc.fire('pointermove', point(x, y, t)); },
    ghost: () => body.children.find((c) => c.className.includes('drag-ghost')),
    settle: () => { for (let i = 1, f; (f = steps.shift()) && i < 400; i++) f(i * 16); },
  };
};

afterEach(() => { vi.unstubAllGlobals(); });

describe('the card under the finger', () => {
  it('is above the finger from its very first frame, never in the corner of the screen', () => {
    const t = table();
    t.move(500, 660, 300);
    const [x, y] = at(t.ghost()!.style.transform);
    expect(x).toBeCloseTo(500 - FULL.w / 2, 0);
    expect(y + FULL.h).toBeLessThan(660);
  });
  it('comes to rest over a finger that stopped while the card was still shrinking', () => {
    const t = table();
    t.move(500, 660, 300);
    t.move(330, 300, 340);
    t.settle();
    const g = t.ghost()!, [x, y] = at(g.style.transform);
    expect(g.classList.contains('drag-mini')).toBe(true);
    expect(Math.abs(x + MINI.w / 2 - 330)).toBeLessThan(2);
    const gap = 300 - (y + MINI.h);
    expect(gap).toBeGreaterThan(8);
    expect(gap).toBeLessThan(24);
  });
});
