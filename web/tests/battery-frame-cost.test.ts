// BATTERY PASS (2026-12-15): what every frame of a match costs while anything moves.
//
// #texture holds the page background AND the sliding star canvases (#space-backdrop is its child).
// In a match it was dimmed with `filter: brightness(.92)`. A filter on that element makes the
// compositor draw the whole background, stars included, into an extra screen-sized picture and
// dim it, on EVERY frame anything on screen moves (measured at 390x844 on software GL: about a
// third of the match screen's frame cost). The same dimming as a plain 8% black layer on top of
// the background looks the same (pixel check: no channel moved by more than 2 of 255) and costs
// one cheap quad.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/player/player.css', import.meta.url), 'utf8');
const IN_GAME = 'html.futa04-information.has-game:not(#no-has) #texture';
const rule = (selector: string): string | null => {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) return null;
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
};

describe('the in-game background dims without a full-screen filter', () => {
  it('#texture carries no filter in a match (it would re-filter the sliding stars every frame)', () => {
    const own = rule(IN_GAME);
    expect(own === null || !/\bfilter\s*:/.test(own)).toBe(true);
    expect(css).not.toMatch(/#texture\s*\{[^}]*filter\s*:\s*brightness/);
  });

  it('the same 8% dimming is one black layer above everything in #texture', () => {
    const after = rule(`${IN_GAME}::after`);
    expect(after).not.toBeNull();
    expect(after).toMatch(/display:\s*block/);
    expect(after).toMatch(/box-shadow:\s*inset 0 0 0 100vmax rgba\(0,\s*0,\s*0,\s*\.08\)/);
  });

  it('Ink keeps its flat paper: only the dimming shows there, never the vignette', () => {
    const ink = rule(`html.futa04-information.has-game:not(#no-has)[data-theme='ink'] #texture::after`);
    expect(ink).toMatch(/background:\s*none/);
  });
});

// The PLAY menu and the practice levels: the keys sit on a glass panel, and the stars slide behind
// both. A key's own blur then re-blurs the panel's already-blurred glass on every frame the stars
// move (measured: ~30% of the PLAY menu's frame cost) for a picture that does not change (pixel
// check: no channel moved by more than 3 of 255). The panel keeps its glass; the keys on it do not
// blur twice.
const polish = readFileSync(new URL('../src/polish-075.css', import.meta.url), 'utf8');
describe('keys on a glass panel over the moving stars blur once (the panel), not twice', () => {
  it('the levels panels keep their glass', () => {
    expect(polish).toMatch(/#play-menu \.levels-inner, #levels \.levels-inner/);
  });
  it('the keys inside them carry no backdrop blur of their own', () => {
    const at = polish.indexOf('html.v075 :is(#play-menu, #levels) .levels-inner :is(');
    expect(at).toBeGreaterThan(-1);
    const body = polish.slice(polish.indexOf('{', at) + 1, polish.indexOf('}', at));
    expect(body).toMatch(/-webkit-backdrop-filter:\s*none !important/);
    expect(body).toMatch(/(^|[^-])backdrop-filter:\s*none !important/);
    const selector = polish.slice(at, polish.indexOf('{', at));
    for (const key of ['.btn', '.difficulty-tile', '.campaign-tile']) expect(selector).toContain(key);
  });
});
