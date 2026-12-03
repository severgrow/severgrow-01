// THE BOARD'S TERRITORY CONTOUR WITH SKINS ON (owner, 2026-12-03: "add a small black outline to each
// territory - so each player is contoured slightly. just black" on the planet; on the board, "7 we
// can try"). Guard: the trial changes only the existing edge's paint (crisp black, no filter), only
// with skins on, and keeps its place in the layers, under the homes' canopy and smoke.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/polish-075.css', import.meta.url), 'utf8');
const model = readFileSync(new URL('../src/ui/skinChoice.ts', import.meta.url), 'utf8');
const art = readFileSync(new URL('../src/ui/defaultArtBoard.ts', import.meta.url), 'utf8');

describe('the board contour with skins on', () => {
  it('is crisp black with no filter, only under html.skins-on', () => {
    const rule = css.slice(css.indexOf('html.v075.skins-on.futa04-information #board .l-territory-contour'));
    expect(rule.slice(0, rule.indexOf('}'))).toMatch(/stroke: #000;[^}]*stroke-width: 1\.3;[^}]*filter: none;/);
  });
  it('the class follows the skins gate, from the one place skins are painted', () => {
    expect(model).toContain("document.documentElement?.classList?.toggle('skins-on', skinPickerVisible());");
  });
  it('the contour keeps its place: the homes and their canopy still stand over it', () => {
    expect(art).toContain("this.svg.insertBefore(planetSkin, this.layers.contour);");
    expect(art).toContain('this.layers.homes.after(this.frontLayer);');
  });
});
