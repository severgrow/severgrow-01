// THE PLANET'S STATUS IS ON THE DOT DISPLAY (owner, 2026-12-13: "Do all 8 of the ideas", detail 6 of
// the "Eight details"). Loading and "could not load" were plain sentences on an empty panel. Now the
// match's own dot display carries them: SCANNING while the map loads, NO MAP in red if it fails, with
// a real key to try again. The sentence is still there for screen readers (and for the checks that
// read it); only how it LOOKS has changed. When a notice appears is unchanged (online/blips.ts).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ONLINE } from '../../src/strings.js';
import { GLYPH_CHARS } from '../src/player/led-cells.js';
import { LIGHT_CAPS } from '../src/player/light.js';
import { WORLD_STATUS, worldStatusKind } from '../src/online/world/status-led.js';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('detail 6: the Planet\'s loading and failure are shown on the dot display', () => {
  it('loading is SCANNING in amber, failure is NO MAP in red, and nothing else is touched', () => {
    expect(worldStatusKind(ONLINE.worldLoading)).toBe('scanning');
    expect(worldStatusKind(ONLINE.worldError)).toBe('nomap');
    expect(worldStatusKind(ONLINE.worldEmpty)).toBeNull();
    expect(worldStatusKind('')).toBeNull();
    expect(WORLD_STATUS.scanning).toEqual({ word: ONLINE.worldLedLoading, tone: 'amber', retry: false });
    expect(WORLD_STATUS.nomap).toEqual({ word: ONLINE.worldLedError, tone: 'red', retry: true });
  });

  it('says it in words the display can draw', () => {
    expect(ONLINE.worldLedLoading).toBe('SCANNING');
    expect(ONLINE.worldLedError).toBe('NO MAP');
    for (const word of [ONLINE.worldLedLoading, ONLINE.worldLedError]) {
      for (const char of word.replace(/ /g, '')) expect(GLYPH_CHARS.has(char)).toBe(true);
    }
    expect(ONLINE.worldRetry).toBe('Try again');
  });

  it('keeps the sentence as the notice\'s only text: the display and the key add none', () => {
    const source = read('../src/online/world/status-led.ts');
    expect(source).toMatch(/words\.textContent = text/);
    expect(source).toMatch(/setAttribute\('aria-hidden', 'true'\)/); // the display is a picture of the sentence
    expect(source).toMatch(/setAttribute\('aria-label', ONLINE\.worldRetry\)/); // the key is named, not worded
    expect(source).not.toMatch(/key\.textContent/);
  });

  it('blinks like the display\'s own alarm, and stops by itself', () => {
    const css = read('../src/online/online.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const blink = /#online-world-notice\[data-led='scanning'\] \.world-notice-led canvas \{ animation: world-led-scan (\d+)ms steps\(1, end\) (\d+); \}/.exec(css);
    expect(blink).not.toBeNull();
    expect(Number(blink![1])).toBe(LIGHT_CAPS.alarmMs); // 1 Hz, never a strobe
    expect(Number(blink![2])).toBeGreaterThan(0); // a count, never `infinite`
    expect(Number(blink![2])).toBeLessThanOrEqual(30);
    const off = /@keyframes world-led-scan \{ 0%, (\d+)% \{ opacity: 1; \} [\d.]+%, 100% \{ opacity: [.\d]+; \} \}/.exec(css);
    expect(off).not.toBeNull();
    expect(100 - Number(off![1])).toBe(LIGHT_CAPS.alarmOffMs / LIGHT_CAPS.alarmMs * 100); // dark for 200ms of each second
    expect(css).toMatch(/\.reduce-motion #online-world-notice \.world-notice-led canvas \{ animation: none; \}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*#online-world-notice \.world-notice-led canvas \{ animation: none; \}/);
  });

  it('the notice is still not a control, but its key can be pressed and is finger-sized', () => {
    const css = read('../src/online/online.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const key = /#online-world-notice \.world-notice-retry \{([^}]*)\}/.exec(css);
    expect(key).not.toBeNull();
    expect(key![1]).toMatch(/pointer-events: auto/);
    expect(key![1]).toMatch(/min-height: 44px/);
  });

  it('runs no timer of its own, and the Planet asks for the map again when the key is pressed', () => {
    const source = read('../src/online/world/status-led.ts').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(source).not.toMatch(/setInterval|setTimeout|requestAnimationFrame/);
    const view = read('../src/online/world-view.ts');
    expect(view).toMatch(/paintWorldNotice\(/);
    expect(view).toMatch(/this\.notice\(ONLINE\.worldLoading\);\s*void this\.refresh\(true\);/);
  });
});
