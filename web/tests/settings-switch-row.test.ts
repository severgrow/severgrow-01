// A SETTINGS SWITCH STAYS ON ITS LABEL'S LINE, WITHOUT `:has()` (0.9 polish, 2026-12-04). A row that
// holds a switch does not wrap, so a long label wraps beside its switch instead of pushing it onto a
// line of its own (web/e2e/settings-visual.ts checks the look). The first version picked those rows
// with `.row:has(> input[type='checkbox'])`; in Chrome that selector made every card redraw re-check
// the spans across the page (style recalculation +23% in the effects measurement, see
// docs/PERFORMANCE-RELIABILITY-2026-11.md). The rows carry a plain class now. These checks keep the
// class on every switch row (and only there) and keep `:has()` off `.row`.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { styleSource } from './helpers/style-source.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
/** The stylesheet's rules, without its comments (a comment may name the old selector). */
const css = styleSource().replace(/\/\*[\s\S]*?\*\//g, '');

/** Every element whose class list holds `row`: its opening tag and its source up to the closing tag. */
const rows = (): { tag: string; classes: string[]; body: string }[] => {
  const out: { tag: string; classes: string[]; body: string }[] = [];
  const open = /<(label|div|button)\b[^>]*\bclass="([^"]*)"[^>]*>/g;
  for (let m = open.exec(html); m; m = open.exec(html)) {
    const classes = m[2]!.split(/\s+/);
    if (!classes.includes('row')) continue;
    const end = html.indexOf(`</${m[1]}>`, m.index);
    out.push({ tag: m[0], classes, body: html.slice(m.index + m[0].length, end) });
  }
  return out;
};

describe('Settings switch rows', () => {
  it('every row that holds a switch is a switch-row, and no other row is', () => {
    const all = rows();
    const switches = all.filter((r) => /<input\b[^>]*type="checkbox"/.test(r.body));
    // (11 until 2026-12-13, when the owner made Sound a fader: web/tests/fader.test.ts)
    expect(switches.length).toBeGreaterThanOrEqual(10);
    for (const r of all) {
      const holdsSwitch = switches.includes(r);
      expect(r.classes.includes('switch-row'), r.tag).toBe(holdsSwitch);
    }
  });

  it('keeps the switch beside its label with the class, not with :has()', () => {
    expect(css).not.toMatch(/\.row[^{,]*:has\(/);
    expect(css).toMatch(/\.row\.switch-row\s*\{[^}]*flex-wrap:\s*nowrap/);
    expect(css).toMatch(/\.row\.switch-row\s*>\s*span\s*\{[^}]*flex:\s*1 1 0/);
  });
});
