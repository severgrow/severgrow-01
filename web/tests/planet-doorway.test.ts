// THE PLANET'S DOORWAY SPEAKS THE GAME'S LANGUAGE (2026-12-20). Every other doorway grows out of the
// key that opened it (`key-grow.test.ts`). The Planet could not: its screen holds the globe, and the
// owner's rule (2026-11-02) is that the tiles "don't move at all", so the screen is never scaled.
// What CAN grow is the panel's furniture around the window: the head, the Seeds line and the corner
// key. Each grows out of the pressed key at the doorway's scale, about the SAME point on the page,
// so together they open like one sheet of glass while the globe flies in behind them, untouched.
//
// The built game measures the same thing where the player meets it (`web/e2e/doorways.ts`).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INTERFACE_MOTION } from '../src/ui/interface-motion';
import { SCREEN_GROW } from '../src/ui/screen-grow';
import { PANEL_FURNITURE, arrivePanel, settlePanel } from '../src/online/world/panel-arrival';
import { makeEl } from './helpers/fake-dom';

type Played = { frames: Keyframe[]; options: KeyframeAnimationOptions };
const BOXES: Record<string, { left: number; top: number; width: number; height: number }> = {
  '.online-head': { left: 16, top: 12, width: 358, height: 44 },
  '#online-world-wallet': { left: 16, top: 64, width: 358, height: 44 },
  '#online-world-menu': { left: 320, top: 126, width: 44, height: 44 },
};
/** The Planet screen as the page has it at the press: three parts with boxes, nothing turned. */
const panel = () => {
  const parts = new Map<string, { el: HTMLElement; style: Record<string, unknown>; played: Played[]; ends: Array<() => void>; marks: Record<string, string | undefined> }>();
  for (const [selector, rect] of Object.entries(BOXES)) {
    const el = makeEl('div');
    const style: Record<string, unknown> = {};
    style.removeProperty = (name: string) => { delete style[name.replace(/-(\w)/g, (_m, c: string) => c.toUpperCase())]; };
    (el as unknown as { style: unknown }).style = style;
    const played: Played[] = [];
    const ends: Array<() => void> = [];
    Object.assign(el, {
      getBoundingClientRect: () => rect,
      animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => {
        played.push({ frames, options });
        let end = (): void => undefined;
        const finished = new Promise<void>((done) => { end = done; });
        ends.push(end);
        return { finished, finish: end, cancel: () => undefined };
      },
    });
    parts.set(selector, { el: el as unknown as HTMLElement, style, played, ends, marks: el.dataset as Record<string, string | undefined> });
  }
  const asked: string[] = [];
  const screen = { querySelector: (selector: string) => { asked.push(selector); return parts.get(selector)?.el ?? null; } } as unknown as ParentNode;
  return { screen, parts, asked };
};
const motion = (reduce: boolean) => {
  vi.stubGlobal('document', { documentElement: { classList: { contains: (name: string) => reduce && name === 'reduce-motion' } } });
  vi.stubGlobal('getComputedStyle', () => ({ transform: 'none' }));
};
/** The menu's THE PLANET key on a 390x844 phone. */
const KEY = { left: 16, top: 562, width: 358, height: 50 };
const keyCentre = { x: KEY.left + KEY.width / 2, y: KEY.top + KEY.height / 2 };
const px = (origin: unknown) => String(origin).split(' ').map((v) => Number.parseFloat(v));

afterEach(() => vi.unstubAllGlobals());

describe('what arrives around the Planet’s window', () => {
  it('is the head, the Seeds line and the corner key', () => {
    expect([...PANEL_FURNITURE]).toEqual(['.online-head', '#online-world-wallet', '#online-world-menu']);
  });
  it('is never the window, the globe, the map or the screen: the tiles do not move', () => {
    for (const selector of PANEL_FURNITURE) {
      expect(selector).not.toMatch(/world-grid|planet-canvas|world-map|online-world-screen|online-inner/);
    }
    motion(false);
    const { screen, asked } = panel();
    arrivePanel(screen, KEY);
    expect(asked.every((selector) => (PANEL_FURNITURE as readonly string[]).includes(selector)), asked.join(', ')).toBe(true);
  });
  it('leaves the row of keys alone: it is rolled shut, and a fade would flash it open', () => {
    expect((PANEL_FURNITURE as readonly string[]).includes('#online-world-keys')).toBe(false);
  });
});

describe('opened by a key on screen', () => {
  it('every part grows from the doorway’s scale, with no travel, and is marked', () => {
    motion(false);
    const { screen, parts } = panel();
    expect(arrivePanel(screen, KEY)).toBe('grown');
    for (const [selector, part] of parts) {
      expect(part.played.length, selector).toBe(1);
      const first = part.played[0]!.frames[0] as Record<string, unknown>;
      expect(first.scale, selector).toBe(String(SCREEN_GROW));
      expect(first.translate, selector).toBe('0 0px');
      expect(first.opacity, selector).toBe(0);
      expect(part.played[0]!.options.duration, selector).toBe(INTERFACE_MOTION.open);
      expect(part.played[0]!.options.delay ?? 0, selector).toBe(0);
      expect(part.marks.grow, selector).toBe('1');
    }
  });
  it('all of them grow about ONE point on the page, the centre of the pressed key: one sheet, not three', () => {
    motion(false);
    const { screen, parts } = panel();
    arrivePanel(screen, KEY);
    for (const [selector, part] of parts) {
      const [ox, oy] = px(part.style.transformOrigin);
      expect(BOXES[selector]!.left + ox!, selector).toBeCloseTo(keyCentre.x, 6);
      expect(BOXES[selector]!.top + oy!, selector).toBeCloseTo(keyCentre.y, 6);
    }
  });
});

describe('once it has arrived', () => {
  const settled = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
  it('nothing of the grow stays on a part: its own press turns about its own centre again', async () => {
    motion(false);
    const { screen, parts } = panel();
    arrivePanel(screen, KEY);
    for (const part of parts.values()) part.ends[0]!();
    await settled();
    for (const [selector, part] of parts) {
      expect(part.marks.grow, selector).toBeUndefined();
      expect(part.style.transformOrigin, selector).toBeUndefined();
    }
  });
  it('an arrival cut short by a newer one clears nothing of the newer one', async () => {
    motion(false);
    const { screen, parts } = panel();
    arrivePanel(screen, KEY);
    arrivePanel(screen, KEY);
    for (const part of parts.values()) part.ends[0]!();
    await settled();
    for (const [selector, part] of parts) {
      expect(part.marks.grow, selector).toBe('1');
      expect(part.style.transformOrigin, selector).toBeDefined();
    }
  });
});

describe('opened with no key on screen (a shortcut, a link, a return from a match)', () => {
  it('arrives as it always has: the head lands from above one beat later, nothing else moves', () => {
    motion(false);
    const { screen, parts } = panel();
    expect(arrivePanel(screen, null)).toBe('landed');
    const head = parts.get('.online-head')!;
    expect(head.played.length).toBe(1);
    expect((head.played[0]!.frames[0] as Record<string, unknown>).translate).toBe(`0 ${-INTERFACE_MOTION.travel}px`);
    expect((head.played[0]!.frames[0] as Record<string, unknown>).scale).toBe(String(INTERFACE_MOTION.scale));
    expect(head.played[0]!.options.delay).toBe(INTERFACE_MOTION.stagger);
    for (const selector of ['#online-world-wallet', '#online-world-menu']) expect(parts.get(selector)!.played.length, selector).toBe(0);
    for (const part of parts.values()) { expect(part.marks.grow).toBeUndefined(); expect(part.style.transformOrigin).toBeUndefined(); }
  });
  it('a key with no box on screen is no key', () => {
    motion(false);
    const { screen, parts } = panel();
    expect(arrivePanel(screen, { left: 0, top: 0, width: 0, height: 0 })).toBe('landed');
    expect(parts.get('#online-world-menu')!.played.length).toBe(0);
  });
});

describe('Reduce motion', () => {
  it('nothing plays and nothing is marked: the panel is simply there', () => {
    motion(true);
    const { screen, parts } = panel();
    expect(arrivePanel(screen, KEY)).toBe('still');
    for (const part of parts.values()) { expect(part.played.length).toBe(0); expect(part.marks.grow).toBeUndefined(); expect(part.style.transformOrigin).toBeUndefined(); }
  });
});

describe('when the panel goes', () => {
  it('nothing of the grow stays on its parts', () => {
    motion(false);
    const { screen, parts } = panel();
    arrivePanel(screen, KEY);
    settlePanel(screen);
    for (const part of parts.values()) { expect(part.marks.grow).toBeUndefined(); expect(part.style.transformOrigin).toBeUndefined(); }
  });
  it('a second arrival starts clean: an old mark never lends its point to a new opening', () => {
    motion(false);
    const { screen, parts } = panel();
    arrivePanel(screen, KEY);
    expect(arrivePanel(screen, null)).toBe('landed');
    for (const part of parts.values()) expect(part.marks.grow).toBeUndefined();
  });
});

describe('the Planet goes through this one helper', () => {
  const territory = readFileSync(new URL('../src/online/living-territory.ts', import.meta.url), 'utf8');
  it('the key is read at the press, in open(), and spent once in enter()', () => {
    expect(territory).toMatch(/opener\s*=\s*fromMenu\s*\?\s*pressedKey\(\)\s*:\s*null/);
    expect(territory).toMatch(/arrivePanel\(screen,\s*opener\)/);
  });
  it('the head has no second arrival of its own left in the file', () => {
    expect(territory).not.toMatch(/enterSurface\(head/);
  });
});
