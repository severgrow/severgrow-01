// A SURFACE GROWS OUT OF THE KEY THAT OPENED IT (2026-12-20). The PLAY doorway's rule
// (`screen-grow.test.ts`) carried to the other doorways: every sheet, the Profile, the sign-in sheets
// and the Online hub. The motion itself is measured in a real browser (`web/e2e/screen-motion.ts`);
// this pins the rule's arithmetic and that each doorway goes through the one helper.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INTERFACE_MOTION } from '../src/ui/interface-motion';
import { KEY_SELECTOR, PRESS_FRESH_MS, freshKey, growFromKey, landsOn, mountPressedKey, pressedKey } from '../src/ui/key-grow';
import { SCREEN_GROW, growOrigin, restShift } from '../src/ui/screen-grow';
import { makeEl } from './helpers/fake-dom';
import { lobbyUiSource } from './helpers/lobby-source.js';

const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');
const box = { left: 20, top: 600, width: 120, height: 50 };

describe('which key opened it', () => {
  it('is the key of a press made just now', () => {
    expect(freshKey({ box, at: 1000 }, 1000)).toEqual(box);
    expect(freshKey({ box, at: 1000 }, 1000 + PRESS_FRESH_MS)).toEqual(box);
  });
  it('is no key at all once the press is old: a surface the game opens later rises as before', () => {
    expect(freshKey({ box, at: 1000 }, 1001 + PRESS_FRESH_MS)).toBeNull();
    expect(freshKey(null, 1000)).toBeNull();
  });
  it('is no key when the pressed key had no box on screen', () => {
    expect(freshKey({ box: { left: 0, top: 0, width: 0, height: 0 }, at: 1000 }, 1000)).toBeNull();
  });
  it('a press and what it opens are one gesture, never a remembered habit', () => {
    expect(PRESS_FRESH_MS).toBeGreaterThanOrEqual(300);
    expect(PRESS_FRESH_MS).toBeLessThanOrEqual(1000);
  });
  it('only a control counts as a key: never the page, a text field or a plain row', () => {
    expect(KEY_SELECTOR.split(',').map((s) => s.trim())).toEqual(['button', 'a[href]', 'summary', '[role="button"]', '[role="tab"]']);
  });
});

describe('a surface that is placed with a transform', () => {
  // The sign-in and report sheets sit at left 50%, top 50% and are pulled back by half their size
  // with `transform: translate(-50%, -50%)`. The box the browser reports includes that pull; the
  // transform origin is counted from the box BEFORE it. Forgetting the difference puts the point the
  // sheet grows from half a sheet away from the key (measured in the built game, web/e2e/doorways.ts).
  it('no transform: the box is where the browser says it is', () => {
    expect(restShift('none')).toEqual({ x: 0, y: 0 });
    expect(restShift('')).toEqual({ x: 0, y: 0 });
  });
  it('a centring pull is read back out of the computed matrix', () => {
    expect(restShift('matrix(1, 0, 0, 1, -200, -150.5)')).toEqual({ x: -200, y: -150.5 });
  });
  it('a surface that is turned, scaled or tilted has no single answer: it rises as before', () => {
    expect(restShift('matrix(0.9, 0, 0, 0.9, 0, 0)')).toBeNull();
    expect(restShift('matrix(1, 0.2, 0, 1, 10, 10)')).toBeNull();
    expect(restShift('matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)')).toBeNull();
  });
  it('the origin lands on the key once the pull is taken back out', () => {
    // A 400x300 sheet centred on a 1440x900 screen: laid out at 720,450, drawn at 520,300.
    const drawn = { left: 520, top: 300 }, shift = restShift('matrix(1, 0, 0, 1, -200, -150)')!;
    const key = { left: 100, top: 800, width: 120, height: 50 };
    // Counted from the laid-out box, the key's centre (160, 825) is at -560px, 375px.
    expect(growOrigin(key, { left: drawn.left - shift.x, top: drawn.top - shift.y })).toBe('-560px 375px');
  });
  describe('the helper does exactly that', () => {
    // A sheet as the page has it: hidden = false already, its box and computed transform readable,
    // and every animation it is asked to play recorded.
    const sheet = (drawn: { left: number; top: number }, transform: string) => {
      const el = makeEl('div');
      const style: Record<string, unknown> = {};
      style.removeProperty = (name: string) => { delete style[name.replace(/-(\w)/g, (_m, c: string) => c.toUpperCase())]; };
      (el as unknown as { style: unknown }).style = style;
      const played: { frames: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
      Object.assign(el, {
        getBoundingClientRect: () => ({ ...drawn, width: 400, height: 300 }),
        animate: (frames: Keyframe[], options: KeyframeAnimationOptions) => {
          played.push({ frames, options });
          return { finished: new Promise<void>(() => undefined), finish: () => undefined, cancel: () => undefined };
        },
      });
      vi.stubGlobal('getComputedStyle', () => ({ transform }));
      return { el: el as unknown as HTMLElement, style, played, marks: el.dataset };
    };
    const motion = (reduce: boolean) =>
      vi.stubGlobal('document', { documentElement: { classList: { contains: (name: string) => reduce && name === 'reduce-motion' } } });
    const key = { left: 100, top: 800, width: 120, height: 50 };
    afterEach(() => { vi.unstubAllGlobals(); });

    it('a centred sheet grows from the key, at the PLAY doorway\'s size, on the shared open beat', () => {
      motion(false);
      // The 400x300 sheet above: drawn at 520,300 because its own transform pulls it back by half.
      const { el, style, played, marks } = sheet({ left: 520, top: 300 }, 'matrix(1, 0, 0, 1, -200, -150)');
      expect(growFromKey(el, key)).toBe(true);
      expect(style.transformOrigin).toBe('-560px 375px');
      expect(marks.grow).toBe('1');
      // one arrival: no travel, the doorway's scale, the interface's own open time
      expect(played).toHaveLength(1);
      expect(played[0]!.frames[0]).toMatchObject({ opacity: 0, translate: '0 0px', scale: String(SCREEN_GROW) });
      expect(played[0]!.frames.at(-1)).toMatchObject({ opacity: 1, translate: '0 0', scale: '1' });
      expect(played[0]!.options.duration).toBe(INTERFACE_MOTION.open);
    });
    it('a sheet with no transform grows from the key counted from where it is drawn', () => {
      motion(false);
      const { el, style } = sheet({ left: 20, top: 100 }, 'none');
      expect(growFromKey(el, key)).toBe(true);
      expect(style.transformOrigin).toBe(growOrigin(key, { left: 20, top: 100 }));
    });
    it('a turned or scaled surface, no key, or motion off: nothing is started and nothing is marked', () => {
      motion(false);
      const turned = sheet({ left: 520, top: 300 }, 'matrix(0.9, 0, 0, 0.9, 0, 0)');
      expect(growFromKey(turned.el, key)).toBe(false);
      const keyless = sheet({ left: 520, top: 300 }, 'none');
      expect(growFromKey(keyless.el, null)).toBe(false);
      expect(growFromKey(keyless.el, { left: 0, top: 0, width: 0, height: 0 })).toBe(false);
      motion(true);
      const still = sheet({ left: 520, top: 300 }, 'none');
      expect(growFromKey(still.el, key)).toBe(false);
      for (const s of [turned, keyless, still]) {
        expect(s.played).toEqual([]);
        expect(s.marks.grow).toBeUndefined();
        expect(s.style.transformOrigin).toBeUndefined();
      }
    });
  });
});

describe('the helper', () => {
  const src = read('../src/ui/key-grow.ts');

  // The page, as far as the helper touches it: something to listen on, and things to press. A
  // target answers `closest` with the key it sits in (itself, a parent, or nothing) and counts how
  // often its box is read.
  type Heard = { type: string; fn: (e: unknown) => void; options: unknown };
  const page = () => {
    const heard: Heard[] = [];
    return { heard, addEventListener: (type: string, fn: (e: unknown) => void, options: unknown) => { heard.push({ type, fn, options }); } };
  };
  class Target {
    measured = 0;
    asked: string[] = [];
    rect: { left: number; top: number; width: number; height: number };
    constructor(rect: { left: number; top: number; width: number; height: number } | null, private readonly within: Target | null = null) {
      this.rect = rect ?? { left: 0, top: 0, width: 0, height: 0 };
      this.isKey = rect !== null;
    }
    readonly isKey: boolean;
    closest(selector: string): Target | null { this.asked.push(selector); return this.isKey ? this : this.within; }
    getBoundingClientRect() { this.measured += 1; return this.rect; }
  }
  const boxA = { left: 100, top: 200, width: 60, height: 44 };
  const boxB = { left: 300, top: 200, width: 60, height: 44 };
  const inA = { clientX: 130, clientY: 222 };
  const inB = { clientX: 330, clientY: 222 };

  // ONE mount for the file, as at boot (the helper mounts once per page).
  const doc = page();
  mountPressedKey(doc as unknown as Document);
  const fire = (type: string, event: Record<string, unknown>) => {
    for (const h of doc.heard) if (h.type === type) h.fn({ type, isTrusted: true, ...event });
  };
  let now = 10_000;
  beforeEach(() => {
    vi.stubGlobal('Element', Target);
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    fire('keydown', { key: 'Escape' }); // every case starts with no press remembered
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('listens passively, once, and keeps no element and no timer', () => {
    expect(doc.heard.map((h) => [h.type, h.options])).toEqual([
      ['pointerdown', { capture: true, passive: true }],
      ['click', { capture: true, passive: true }],
      ['keydown', { capture: true, passive: true }],
    ]);
    // A second mount (a module loaded twice, a hot reload) adds nothing anywhere.
    const again = page();
    mountPressedKey(again as unknown as Document);
    expect(again.heard).toEqual([]);
    expect(doc.heard).toHaveLength(3);
    expect(src).not.toMatch(/setTimeout|setInterval|requestAnimationFrame|WeakRef/);
    // What is remembered is four numbers and a time, not the key itself: the key can move or go
    // away after the press and the answer stays where the press was.
    const key = new Target({ ...boxA });
    const label = new Target(null, key); // the press lands on the key's label
    fire('pointerdown', { target: label, ...inA });
    expect(label.asked).toEqual([KEY_SELECTOR]);
    const held = pressedKey();
    expect(held).toEqual(boxA);
    expect(Object.keys(held!).sort()).toEqual(['height', 'left', 'top', 'width']);
    expect(held).not.toBe(key.rect);
    key.rect.left = 999; key.rect.width = 0;
    expect(pressedKey()).toEqual(boxA);
  });
  it('a tap is measured once, on the way down: its click reads nothing in the middle of the tap', () => {
    // A pointer's click (detail 1 or more) follows its own pointerdown; only a keyboard Enter or
    // Space (detail 0) has to be measured at the click. The press is kept fresh so a long press
    // still opens out of its key.
    const key = new Target({ ...boxA });
    fire('pointerdown', { target: key, ...inA });
    expect(key.measured).toBe(1);
    now += PRESS_FRESH_MS + 2_000; // a long press: the finger comes up well after the press went stale
    expect(pressedKey()).toBeNull();
    fire('click', { target: key, detail: 1, ...inA });
    expect(key.measured).toBe(1);
    expect(key.asked).toHaveLength(1);
    expect(pressedKey()).toEqual(boxA);
  });
  it('an old press never lends its key to a new click: only a click that landed on that key keeps it', () => {
    const box = { left: 100, top: 200, width: 60, height: 44 };
    expect(landsOn(box, { detail: 1, clientX: 130, clientY: 222 })).toBe(true);
    expect(landsOn(box, { detail: 1, clientX: 100, clientY: 244 })).toBe(true);
    // Another key, pressed with no pointer event before it (a switch, a screen reader).
    expect(landsOn(box, { detail: 1, clientX: 300, clientY: 222 })).toBe(false);
    expect(landsOn(box, { detail: 1, clientX: 130, clientY: 245 })).toBe(false);
    // Enter or Space on a key: a click with no point of its own.
    expect(landsOn(box, { detail: 0, clientX: 130, clientY: 222 })).toBe(false);
    // …and through the listener: after a press on A, a click that lands on B is measured as B,
    const a = new Target({ ...boxA }), b = new Target({ ...boxB });
    fire('pointerdown', { target: a, ...inA });
    fire('click', { target: b, detail: 1, ...inB });
    expect(b.measured).toBe(1);
    expect(pressedKey()).toEqual(boxB);
    // and Enter on A (a click with no point, even one reported inside B) is measured as A.
    fire('click', { target: a, detail: 0, ...inB });
    expect(pressedKey()).toEqual(boxA);
    // A press on the bare page is no key at all, and forgets the last one.
    fire('pointerdown', { target: new Target(null), clientX: 5, clientY: 5 });
    expect(pressedKey()).toBeNull();
  });
  it('a press the GAME makes for the player is not a press of its own', () => {
    // A shortcut, a held tap or one key standing in for another ends in `key.click()`. That click is
    // not the player's finger: it must neither invent a key (H would open the rules out of a key
    // nobody touched) nor replace the key the player really pressed (the Planet's key that sends
    // them to sign in). It is the first thing the listener asks, before any read.
    const rules = new Target({ ...boxB });
    fire('click', { target: rules, detail: 0, isTrusted: false, clientX: 0, clientY: 0 });
    expect(pressedKey()).toBeNull();
    const planet = new Target({ ...boxA });
    fire('pointerdown', { target: planet, ...inA });
    fire('click', { target: rules, detail: 0, isTrusted: false, clientX: 0, clientY: 0 });
    fire('pointerdown', { target: rules, isTrusted: false, ...inB });
    expect(pressedKey()).toEqual(boxA);
    expect(rules.measured).toBe(0);
    expect(rules.asked).toEqual([]);
  });
  it('a keyboard key that is not a press forgets the last press (Escape opens nothing out of a key)', () => {
    const key = new Target({ ...boxA });
    for (const [pressedWith, kept] of [['Enter', true], [' ', true], ['Escape', false], ['h', false], ['Tab', false]] as const) {
      fire('pointerdown', { target: key, ...inA });
      fire('keydown', { key: pressedWith });
      expect(pressedKey(), JSON.stringify(pressedWith)).toEqual(kept ? boxA : null);
    }
  });
  it('uses the one surface vocabulary: the shared primitives and the PLAY doorway\'s size', () => {
    // (the size and the open beat are proven by `growFromKey` above)
    expect(src).not.toMatch(/\.animate\(/);
    expect(src).not.toMatch(/startViewTransition/);
  });
  it('is mounted once at boot', () => {
    expect(read('../src/main.ts').match(/mountPressedKey\(\);/g)).toHaveLength(1);
  });
});

describe('each doorway goes through it', () => {
  it('every sheet: grows out of its key, folds back, and the way back to the sheet below never grows', () => {
    const src = read('../src/app/screens.ts');
    expect(src).toContain('function openSheetNow(id: string | null, wasOpen: boolean, opener: KeyBox | null = pressedKey())');
    expect(src).toContain('if (!growFromKey(next, opener)) enterSurface(next, plate ? { travel: INTERFACE_MOTION.screen, scale: PLATE_SCALE } : {});');
    expect(src).toContain('leaveToKey(closing, { travel: Math.round(INTERFACE_MOTION.travel * 1.5), scale: 0.99, onDone: finishClose })');
    expect(src).toMatch(/openSheetNow\(back\.to, true, null\);/);
  });
  it('the Profile', () => {
    const src = read('../src/accounts/profile.ts');
    expect(src).toContain('if (!growFromKey(sheet!, opener?.isConnected ? opener.getBoundingClientRect() : pressedKey())) enterSurface(sheet!);');
    expect(src).toContain('if (!leaveToKey(sheet, { onDone: done })) done();');
  });
  it('the sign-in sheets', () => {
    const src = read('../src/accounts/mount.ts');
    expect(src).toContain('if (!growFromKey(panel, pressedKey())) enterSurface(panel);');
    expect(src).toContain('leaveToKey(panel, { onDone: () => { panel.hidden = true; } });');
  });
  it('the report sheet: it had no motion at all; now it arrives and leaves like every other sheet', () => {
    const src = read('../src/feedback/mount.ts');
    expect(src).toContain('enterSurface(scrim, { travel: 0, scale: 1, duration: 150 });');
    expect(src).toContain('if (!growFromKey(panel, pressedKey())) enterSurface(panel);');
    expect(src).toContain('exitSurface(scrim, { travel: 0, scale: 1, onDone: () => { if (!shown) scrim.hidden = true; } });');
    expect(src).toContain('leaveToKey(panel, { onDone: () => { if (!shown) panel.hidden = true; } });');
    // "Open" is what the player sees, not whether the fade has finished: a sheet on its way out is shut.
    expect(src).toContain('isOpen: () => shown,');
    // No instant hide left behind.
    expect(src).not.toContain('scrim.hidden = panel.hidden = true;\n    if (opener');
  });
  it('the Online hub: only entered from the menu, and it folds only on its own back key', () => {
    const src = lobbyUiSource();
    expect(src).toContain("const from = key === 'hub' && way > 0 && cameFrom === null ? pressedKey() : null;");
    expect(src).toContain('if (!growFromKey(el, from)) enterSurface(el, { travel: way * INTERFACE_MOTION.screen });');
    expect(src.match(/show\(null, true\)/g)).toHaveLength(1);
    expect(src).toMatch(/\$\('online-back'\)\.addEventListener\('click', \(\) => \{\s*show\(null, true\);/);
  });
  it('the Planet is never scaled (its tiles do not move): it is not a doorway of this kind', () => {
    for (const f of ['../src/online/world-view.ts', '../src/online/living-territory.ts']) {
      expect(read(f)).not.toMatch(/growFromKey|leaveToKey/);
    }
  });
});
