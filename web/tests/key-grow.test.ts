// A SURFACE GROWS OUT OF THE KEY THAT OPENED IT (2026-12-20). The PLAY doorway's rule
// (`screen-grow.test.ts`) carried to the other doorways: every sheet, the Profile, the sign-in sheets
// and the Online hub. The motion itself is measured in a real browser (`web/e2e/screen-motion.ts`);
// this pins the rule's arithmetic and that each doorway goes through the one helper.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KEY_SELECTOR, PRESS_FRESH_MS, freshKey, landsOn } from '../src/ui/key-grow';
import { growOrigin, restShift } from '../src/ui/screen-grow';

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
  it('the helper does exactly that', () => {
    const src = read('../src/ui/key-grow.ts');
    expect(src).toContain('const shift = restShift(getComputedStyle(el).transform);');
    expect(src).toContain('el.style.transformOrigin = growOrigin(key, { left: box.left - shift.x, top: box.top - shift.y });');
  });
});

describe('the helper', () => {
  const src = read('../src/ui/key-grow.ts');
  it('listens passively, once, and keeps no element and no timer', () => {
    expect(src.match(/addEventListener\(/g)).toHaveLength(3);
    expect(src.match(/passive: true/g)).toHaveLength(3);
    expect(src).not.toMatch(/setTimeout|setInterval|requestAnimationFrame|WeakRef/);
    // What is remembered is four numbers and a time, not the key itself.
    expect(src).toMatch(/pressed = \{ box: \{ left: r\.left, top: r\.top, width: r\.width, height: r\.height \}, at: performance\.now\(\) \};/);
  });
  it('a tap is measured once, on the way down: its click reads nothing in the middle of the tap', () => {
    // A pointer's click (detail 1 or more) follows its own pointerdown; only a keyboard Enter or
    // Space (detail 0) has to be measured at the click. The press is kept fresh so a long press
    // still opens out of its key.
    expect(src).toMatch(/if \(e\.type === 'click' && pressed && landsOn\(pressed\.box, e as MouseEvent\)\) \{\s*pressed = \{ box: pressed\.box, at: performance\.now\(\) \};\s*return;\s*\}/);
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
  });
  it('a press the GAME makes for the player is not a press of its own', () => {
    // A shortcut, a held tap or one key standing in for another ends in `key.click()`. That click is
    // not the player's finger: it must neither invent a key (H would open the rules out of a key
    // nobody touched) nor replace the key the player really pressed (the Planet's key that sends
    // them to sign in). It is the first thing the listener asks, before any read.
    expect(src).toMatch(/const note = \(e: Event\): void => \{\s*(?:\/\/[^\n]*\n\s*)*if \(!e\.isTrusted\) return;/);
  });
  it('a keyboard key that is not a press forgets the last press (Escape opens nothing out of a key)', () => {
    expect(src).toMatch(/if \(e\.key !== 'Enter' && e\.key !== ' '\) pressed = null;/);
  });
  it('uses the one surface vocabulary: the shared primitives and the PLAY doorway\'s size', () => {
    expect(src).toContain('{ travel: 0, scale: SCREEN_GROW }');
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
    const src = read('../src/online/lobby-ui.ts');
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
