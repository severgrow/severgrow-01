// THE CARD'S SUIT DETAIL (owner, 2026-11-20): the native browser tooltip ("Ash") is gone and the
// game's own quiet bubble carries the same word; the card button still names the full card, so
// keyboard and touch access is unchanged.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountCardTip } from '../src/ui/card-tip.js';
import { cardFace } from '../src/ui/effects.js';
import { listenerBag, makeEl, type FakeEl } from './helpers/fake-dom.js';

// The page as the bubble touches it: a document to listen on, a body to live in, a window with a
// size and a clock (fake timers), and one card in the hand whose suit glyph carries the detail.
const page = () => {
  const doc = listenerBag(), win = listenerBag();
  const head = makeEl('head'), body = makeEl('body');
  const sized = (el: FakeEl, box: { left: number; top: number; width: number; height: number }) => Object.assign(el, {
    getBoundingClientRect: () => ({ ...box, right: box.left + box.width, bottom: box.top + box.height }),
  });
  const created: FakeEl[] = [];
  const document = {
    ...doc, head, body,
    documentElement: { classList: { contains: (name: string) => name === 'reduce-motion' } },
    getElementById: (id: string) => [...head.children, ...body.children].find((n) => n.id === id) ?? null,
    createElement: (tag: string) => {
      const el = sized(makeEl(tag), { left: 0, top: 0, width: 60, height: 24 });
      Object.assign(el, { getAnimations: () => [] });
      created.push(el);
      return el;
    },
  };
  const card = sized(makeEl('button'), { left: 100, top: 400, width: 80, height: 120 });
  card.className = 'card';
  const glyph = sized(makeEl('span'), { left: 110, top: 410, width: 20, height: 20 });
  glyph.setAttribute('data-card-detail', 'Ash');
  const rank = makeEl('span');
  card.append(glyph, rank);
  body.append(card);
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', {
    ...win, innerWidth: 390, innerHeight: 844,
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms), clearTimeout: (id: number) => clearTimeout(id),
  });
  // Only a real element is an Element: the document, the window and a text node are not.
  vi.stubGlobal('Element', class { static [Symbol.hasInstance](x: unknown) { return !!x && (x as { nodeType?: number }).nodeType === 1 && x !== document; } });
  mountCardTip(document as unknown as Document);
  const tip = body.children.find((n) => n.id === 'card-tip')!;
  return { doc, win, document, body, head, card, glyph, rank, tip, created };
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('the card face no longer uses a browser-native tooltip', () => {
  it('puts the suit name on data-card-detail, never on title', () => {
    const ash = cardFace({ id: 1, suit: 1, rank: 5 });
    expect(ash).toContain('data-card-detail="Ash"');
    expect(ash).not.toMatch(/\stitle=/);
    const moss = cardFace({ id: 2, suit: 0, rank: 9 });
    expect(moss).toContain('data-card-detail="Moss"');
    const bomb = cardFace({ id: 3, suit: null, rank: 0 });
    expect(bomb).toContain('data-card-detail="Bomb"');
    expect(bomb).not.toMatch(/\stitle=/);
  });
  it('ignores a delegated target that is not an element (document, window, a text node)', () => {
    // `document.dispatchEvent(new PointerEvent('pointerdown'))` targets the document itself (online
    // journey: a pointer release that never reached the page). `document.closest` does not exist.
    const { doc, document, tip } = page();
    const strays = [document, globalThis.window, { nodeType: 3, textContent: 'Ash' }, null];
    for (const target of strays) {
      expect(() => {
        doc.fire('pointerover', { target, pointerType: 'mouse' });
        doc.fire('pointerout', { target, pointerType: 'mouse' });
        doc.fire('pointerdown', { target, pointerType: 'touch', clientX: 5, clientY: 5 });
        doc.fire('focusin', { target });
      }).not.toThrow();
      vi.advanceTimersByTime(3_000);
      expect(tip.hidden).toBe(true);
    }
  });
  it('the bubble is the existing FUTASAKU detail material, and it keeps mouse, touch and keyboard paths', () => {
    const { doc, win, body, head, card, glyph, rank, tip } = page();
    // ONE bubble, in the board's own detail material, spoken as a tooltip, hidden until asked for.
    expect(body.children.filter((n) => n.id === 'card-tip')).toHaveLength(1);
    expect(tip.className).toBe('ctool-tip');
    expect(tip.getAttribute('role')).toBe('tooltip');
    expect(tip.hidden).toBe(true);
    expect(head.children.map((n) => n.id)).toEqual(['card-tip-style']);

    // MOUSE: resting on the suit glyph shows its name after a moment; leaving hides it at once.
    doc.fire('pointerover', { target: glyph, pointerType: 'mouse' });
    expect(tip.hidden).toBe(true);
    vi.advanceTimersByTime(220);
    expect([tip.hidden, tip.textContent]).toEqual([false, 'Ash']);
    // it stands above the whole card (never on its face), centred on the glyph, inside the screen
    expect(tip.style).toMatchObject({ left: '90px', top: '368px' });
    doc.fire('pointerout', { target: glyph, pointerType: 'mouse' });
    expect(tip.hidden).toBe(true);
    // the rest of the card says nothing on hover
    doc.fire('pointerover', { target: rank, pointerType: 'mouse' });
    vi.advanceTimersByTime(1_000);
    expect(tip.hidden).toBe(true);

    // TOUCH: a 450 ms long-press shows it (a tap never does), and it leaves by itself.
    const press = () => doc.fire('pointerdown', { target: glyph, pointerType: 'touch', clientX: 120, clientY: 420 });
    press();
    vi.advanceTimersByTime(449);
    expect(tip.hidden).toBe(true);
    vi.advanceTimersByTime(1);
    vi.advanceTimersByTime(1); // (the fake clock runs a 0 ms timer made inside a timer one tick later)
    expect([tip.hidden, tip.textContent]).toEqual([false, 'Ash']);
    vi.advanceTimersByTime(1_800);
    expect(tip.hidden).toBe(true);
    // an early release, a cancelled touch or a drag is not a long-press
    for (const end of [
      () => doc.fire('pointerup', {}),
      () => doc.fire('pointercancel', {}),
      () => doc.fire('pointermove', { clientX: 120, clientY: 429 }),
    ]) {
      press();
      vi.advanceTimersByTime(200);
      end();
      vi.advanceTimersByTime(2_000);
      expect(tip.hidden).toBe(true);
    }
    // a finger that only trembles still gets it
    press();
    doc.fire('pointermove', { clientX: 123, clientY: 424 });
    vi.advanceTimersByTime(451);
    expect(tip.hidden).toBe(false);
    vi.advanceTimersByTime(1_800);
    // a mouse press is not a long-press (the mouse has its hover)
    doc.fire('pointerdown', { target: glyph, pointerType: 'mouse', clientX: 120, clientY: 420 });
    vi.advanceTimersByTime(2_000);
    expect(tip.hidden).toBe(true);

    // A card focused because it was PRESSED is in play already: no bubble over a card being carried, and the
    // one its hover had opened goes.
    doc.fire('pointerover', { target: glyph, pointerType: 'mouse' });
    vi.advanceTimersByTime(220);
    expect(tip.hidden).toBe(false);
    doc.fire('pointerdown', { target: glyph, pointerType: 'mouse', clientX: 120, clientY: 420 });
    expect(tip.hidden).toBe(true);
    doc.fire('focusin', { target: card });
    vi.advanceTimersByTime(1_000);
    expect(tip.hidden).toBe(true);

    // KEYBOARD: focusing the card (a button) shows the same word at once; leaving it hides it.
    doc.fire('keydown', { key: 'Tab' });
    doc.fire('focusin', { target: card });
    vi.advanceTimersByTime(0);
    expect([tip.hidden, tip.textContent]).toEqual([false, 'Ash']);
    doc.fire('focusout', { target: card });
    expect(tip.hidden).toBe(true);

    // A fixed bubble never points at a card that moved: a scroll or a resize hides it.
    for (const moved of [() => doc.fire('scroll', {}), () => win.fire('resize', {})]) {
      doc.fire('focusin', { target: card });
      vi.advanceTimersByTime(0);
      expect(tip.hidden).toBe(false);
      moved();
      expect(tip.hidden).toBe(true);
    }
    // Nothing is left ticking once it is hidden.
    expect(vi.getTimerCount()).toBe(0);
  });
});
