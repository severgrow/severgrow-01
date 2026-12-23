// The match window on a phone (app/hand-window.ts): its sums, and what it leaves alone.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { HAND, handOpeningPane, handWindowBox, pinFor } from '../src/logic/hand-window-plan.js';
import type { HandScreen } from '../src/logic/hand-window-plan.js';

const phone = (o: Partial<HandScreen> = {}): HandScreen => ({ width: 390, viewTop: 0, viewBottom: 844, typing: false, safeBottom: 0, headBottom: 38, boardTop: 128, boardBottom: 558, dockTop: 565, ...o });
const small = phone({ width: 320, viewBottom: 568, headBottom: 34, boardTop: 24, boardBottom: 330, dockTop: 340 });

describe('where the window lies', () => {
  it.each([['a tall phone', phone()], ['the smallest phone', small], ['a home bar', phone({ safeBottom: 34 })]])('%s: over the whole cockpit, with the whole board above it', (_, s) => {
    const at = handWindowBox(s);
    expect(at.top).toBeLessThan(s.dockTop);
    expect(at.height).toBeGreaterThanOrEqual(HAND.least);
    expect(at.top + at.height).toBeLessThanOrEqual(s.viewBottom - Math.max(HAND.edge, s.safeBottom));
    const half = (s.boardBottom - s.boardTop) * at.scale / 2;
    expect(at.boardMiddle - half).toBeGreaterThanOrEqual(s.headBottom);
    expect(at.boardMiddle + half).toBeLessThanOrEqual(at.top);
  });
  it('a tall phone\'s board steps back only a little', () => expect(handWindowBox(phone()).scale).toBeGreaterThan(0.8));
  it('always steps back at least a little, or nothing would seem to happen', () => expect(handWindowBox(phone({ viewBottom: 1400, dockTop: 1000 })).scale).toBeLessThanOrEqual(HAND.most));
  it('over a keyboard it sits on the keyboard and the board still reads', () => {
    const at = handWindowBox(phone({ typing: true, viewBottom: 480 }));
    expect(at.top + at.height).toBeLessThanOrEqual(480);
    expect(at.height).toBeGreaterThanOrEqual(HAND.leastTyping);
    expect(at.scale).toBeGreaterThanOrEqual(HAND.smallest);
    expect(at.boardMiddle + 430 * at.scale / 2).toBeLessThanOrEqual(at.top);
  });
});

describe('the step back', () => {
  it('one scale about its pin carries the board\'s middle where it belongs', () => {
    const [box, middle, k, to] = [40, 343, 0.86, 235];
    const pin = pinFor(box, middle, k, to);
    expect(box + pin + (middle - box - pin) * k).toBeCloseTo(to, 6);
    expect(pinFor(box, middle, 1, to)).toBe(0);
  });
});

describe('what it opens on', () => {
  it('a waiting message first, then where you were, then the chat', () => {
    const all = ['chat', 'planet', 'world'] as const;
    expect(handOpeningPane(all, { unread: true, remembered: 'planet' })).toBe('chat');
    expect(handOpeningPane(all, { unread: false, remembered: 'planet' })).toBe('planet');
    expect(handOpeningPane(all, { unread: false, remembered: null })).toBe('chat');
    expect(handOpeningPane([], { unread: true, remembered: 'chat' })).toBeNull();
  });
});

describe('what it costs', () => {
  const read = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  it('moves by scale, translate and opacity alone, with no blur and nothing endless', () => {
    const css = read('app/hand-window.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/infinite|@keyframes|\bblur\(|\bfilter:(?! *none)/);
    expect(read('app/hand-window.ts')).not.toMatch(/setInterval/);
  });
  it('the camera and the layout keep thinking of the board at rest', () => {
    expect(read('player/camera.ts')).toContain('boardAtRest() ?? measureAtRest(');
    expect(read('app/camera-fit.ts')).toContain("boardAtRest() ?? measureAtRest($('board-wrap'), () => board.svg.getBoundingClientRect())");
    expect(read('app/layout.ts')).toContain('if (layoutHeld()) return;');
  });
});
