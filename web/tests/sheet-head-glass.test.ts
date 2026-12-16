// THE HEAD IS THE SHEET'S OWN GLASS (Steam pass D5, owner 2026-12-16: "everything looks intentional").
// A blur inside the sheet's blur sees only the sheet, so in Chromium the title row laid the sheet's
// tint over itself again and drew a hard-edged darker band (up to 118/255 under the pause title). The
// head blurs only once rows have scrolled under it; at rest it is the sheet's own glass.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { headUnder } from '../src/ui/sheet-head-glass.js';
import { mainSource } from './helpers/main-source.js';

const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8');
const source = readFileSync(fileURLToPath(new URL('../src/ui/sheet-head-glass.ts', import.meta.url)), 'utf8');

describe('a sheet\'s head is the sheet\'s own glass', () => {
  it('rows are under the head only once the sheet has scrolled', () => {
    expect(headUnder(0)).toBe('0');
    expect(headUnder(0.5)).toBe('1');
    expect(headUnder(240)).toBe('1');
  });
  it('at rest the head has no blur of its own; it blurs only what has scrolled under it', () => {
    const rest = css.match(/\/\* A sheet's title bar is part of the same glass[\s\S]*?html\.futasaku-product \.sheet \.sheet-head \{([^}]*)\}/);
    expect(rest).not.toBeNull();
    expect(rest![1]).toMatch(/background: transparent;/);
    expect(rest![1]).not.toMatch(/backdrop-filter/);
    expect(css).toMatch(/html\.futasaku-product \.sheet\[data-under='1'\] \.sheet-head \{\s*-webkit-backdrop-filter: var\(--dark-glass-blur\);\s*backdrop-filter: var\(--dark-glass-blur\);\s*\}/);
  });
  it('one passive listener for every sheet, read again when a sheet opens; mounted by the page', () => {
    expect(source).toMatch(/addEventListener\('scroll', onScroll, \{ capture: true, passive: true \}\)/);
    expect(source).toMatch(/attributeFilter: \['hidden'\]/);
    expect(source).not.toMatch(/setInterval|requestAnimationFrame|setTimeout/);
    expect(mainSource()).toContain('mountSheetHeadGlass()');
  });
});
