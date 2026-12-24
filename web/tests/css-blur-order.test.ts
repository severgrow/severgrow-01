// A BLUR THAT SURVIVES THE BUILD (2026-12-19). The build's CSS minifier reads `-webkit-backdrop-filter`
// written AFTER `backdrop-filter` in the same rule as a replacement of it, and keeps only the
// prefixed line, which Chrome and Android ignore: a window's dark glass (PACT's, since removed) reached Chromium with
// no blur at all (the cockpit showed through it sharp), and so did the lessons chapter menu. Written
// the other way round (prefixed first, standard last) both lines reach the browser.
// Stylesheets imported `?inline` (injected as text, not minified) are left out.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', 'src');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
const all = files(ROOT);
const inline = new Set(
  all.filter((f) => f.endsWith('.ts')).flatMap((f) =>
    [...readFileSync(f, 'utf8').matchAll(/from\s+'(\.[^']+\.css)\?inline'/g)].map((m) => join(f, '..', m[1]!))),
);
const sheets = all.filter((f) => f.endsWith('.css') && !inline.has(f));

/** Rules where the standard blur comes before a prefixed one (the minifier then drops it). */
const misordered = (css: string): number[] => {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const out: number[] = [];
  for (const m of bare.matchAll(/\{([^{}]*)\}/g)) {
    const names = m[1]!.split(';').filter((d) => d.includes(':')).map((d) => d.split(':')[0]!.trim().toLowerCase());
    const std = names.indexOf('backdrop-filter');
    const pre = names.lastIndexOf('-webkit-backdrop-filter');
    if (std >= 0 && pre > std) out.push(bare.slice(0, m.index).split('\n').length);
  }
  return out;
};

describe('backdrop blur reaches every browser (2026-12-19)', () => {
  it('finds the stylesheets (and leaves the inline one out)', () => {
    expect(sheets.length).toBeGreaterThan(10);
    expect([...inline].some((f) => f.endsWith('glass-surface.css'))).toBe(true);
    expect(sheets.some((f) => f.endsWith('desk-window.css'))).toBe(true);
  });
  it('the check catches the order the minifier breaks', () => {
    expect(misordered('.a { backdrop-filter: blur(9px); -webkit-backdrop-filter: blur(9px); }')).toEqual([1]);
    expect(misordered('.a { -webkit-backdrop-filter: blur(9px); backdrop-filter: blur(9px); }')).toEqual([]);
  });
  it('no bundled stylesheet writes the standard blur before the prefixed one', () => {
    const bad = sheets.flatMap((f) => misordered(readFileSync(f, 'utf8')).map((line) => `${relative(ROOT, f)}:${line}`));
    expect(bad).toEqual([]);
  });
});
