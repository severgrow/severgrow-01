// THE MATCH BOARD'S TERRITORY EDGE IS THE LIVE ONE, SKINS OR NOT. OWNER CHANGED THE RULE (2026-12-03):
// "the black outline works for skins on the planet, but not in game. on live build, we don't have any
// outline do we? on futasaku.com? make it the same - no outline." The board trial (a crisp black edge
// with skins on) is gone; the edge keeps live's own spill mask; the planet keeps its black territory outline
// (web/tests/planet-skin.test.ts and the planet's own guards). Guard: nothing restyles or masks the
// board's contour for skins, and the skins class itself still follows the gate (other skin features
// read it).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/polish-075.css', import.meta.url), 'utf8');
const model = readFileSync(new URL('../src/ui/skinChoice.ts', import.meta.url), 'utf8');
const art = readFileSync(new URL('../src/ui/defaultArtBoard.ts', import.meta.url), 'utf8');

describe('the board contour is the same with skins on as on live', () => {
  it('no skins-only rule restyles the board edge', () => {
    expect(css).not.toMatch(/skins-on[^{]*#board \.l-territory-contour/);
    expect(css).toContain('html.v075.futa04-information #board .l-territory-contour .territory-contour:is(.p0,.p1) {');
  });
  it('the board edge keeps the spill mask live already has, set once, and no CSS switches it off', () => {
    expect(art.match(/layers\.contour\.setAttribute\('mask', this\.url\('fa-spill'\)\)/g)).toHaveLength(1);
    expect(art.slice(art.indexOf('protected override afterSetup('), art.indexOf('private frontLayer'))).toContain("this.layers.contour.setAttribute('mask', this.url('fa-spill'));");
    expect(css).not.toMatch(/\.l-territory-contour \{ mask:/);
  });
  it('the skins class still follows the gate, from the one place skins are painted', () => {
    expect(model).toContain("document.documentElement?.classList?.toggle('skins-on', skinPickerVisible());");
  });
});
