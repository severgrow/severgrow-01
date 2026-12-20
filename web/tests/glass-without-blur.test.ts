// THE GLASS WHERE NOTHING CAN BE BLURRED (2026-12-14).
//
// The dark glass is a 42% smoked tint over a BLUR of what is behind it, and the veil behind an open
// window darkens the page through the same filter (brightness 0.58; 0.34 for the invitations). A
// browser that cannot blur what is behind an element draws none of that: the window's words sit on
// a sharp, almost undimmed game. So where the browser says it cannot (`@supports not`), the same
// tokens every window already reads are given the shade the filter would have given: nearly solid
// glass, and a veil as dark as the filtered one. One place, no new surfaces, nothing changes on a
// browser that can blur.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { styleSource } from './helpers/style-source.js';

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const style = styleSource().replace(/\/\*[\s\S]*?\*\//g, '');

/** The body of the first block that opens with `head` (balanced braces). */
const block = (source: string, head: string): string => {
  const at = source.indexOf(head);
  if (at < 0) return '';
  const open = source.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(open + 1, i);
  }
  return '';
};
const token = (css: string, name: string): string => (css.match(new RegExp(`${name}\\s*:\\s*([^;]+);`)) ?? ['', ''])[1]!.trim();
const alpha = (colour: string): number => Number((colour.match(/,\s*([\d.]+)\s*\)$/) ?? ['', 'NaN'])[1]);
const percent = (value: string): number => Number(value.replace('%', ''));

const NO_BLUR = '@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))';

describe('the glass where the browser cannot blur', () => {
  const root = block(style, ':root');
  const fallback = block(style, NO_BLUR);

  it('is untouched where it can: the owner\'s recipe stands', () => {
    expect(token(root, '--dark-glass')).toBe('rgba(8, 10, 10, 0.42)');
    expect(token(root, '--dark-glass-blur')).toBe('blur(9px) saturate(1.05)');
    expect(token(root, '--veil')).toBe('blur(7px) brightness(0.58) saturate(0.85)');
    expect(token(root, '--veil-shade')).toBe('24%');
    expect(token(root, '--invite-shade')).toBe('58%');
  });

  it('is asked of the browser in both spellings, so an iPhone that only knows the prefixed word is not sent here', () => {
    expect(style).toContain(NO_BLUR);
    expect(fallback).toContain(':root');
  });

  it('is nearly solid there, in the same near-black', () => {
    const glass = token(fallback, '--dark-glass');
    expect(glass).toMatch(/^rgba\(8, 10, 10, /);
    expect(alpha(glass)).toBeGreaterThanOrEqual(0.84);
    expect(alpha(glass)).toBeLessThan(1); // never a flat black plate
  });

  it('has a veil as dark as the filter would have made it', () => {
    // filtered: 0.58 brightness under a 24% shade leaves 44% of the light; a shade alone needs 56%+
    expect(percent(token(fallback, '--veil-shade'))).toBeGreaterThanOrEqual(56);
    expect(percent(token(fallback, '--veil-shade'))).toBeLessThanOrEqual(70);
    // the invitations: 0.34 under 58% leaves 14%; a shade alone needs 86%+
    expect(percent(token(fallback, '--invite-shade'))).toBeGreaterThanOrEqual(86);
  });

  it('reaches the veil: the scrim reads its shade from the token, not a number of its own', () => {
    const scrim = block(style, 'html.futasaku-product .install-prompt-scrim');
    expect(scrim).toContain('var(--veil-shade)');
    expect(scrim).not.toMatch(/var\(--c-bg\)\s+\d+%/);
  });

  // A blurring element is also the frame its absolutely placed children sit in. With no blur that
  // frame is gone: the Paused window's Close key ("right 0, top 50%" of its header) landed beside
  // RESUME. The header frames it itself now. web/e2e/notch-clearance.ts checks every window.
  it('keeps the Paused window\'s Close key in its header without the header\'s blur', () => {
    const head = block(style, '#sheet-menu .gm-head');
    expect(head).toMatch(/position:\s*relative/);
    expect(head).not.toMatch(/position:\s*static/);
  });

  it('reaches the lesson window and Match Intel, which wrote the recipe out by hand', () => {
    const glass = block(read('../src/player/glass-surface.css'), '#futasaku-glass');
    expect(glass).toContain('background:var(--dark-glass, rgba(8,10,10,.42))');
  });
});
