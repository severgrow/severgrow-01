// THE BLUR PAIR (docs/VISUAL-CONVENTIONS.md: "Reuse that pair").
//
// iPhones on iOS 16 and 17 only blur what is written `-webkit-backdrop-filter`; every other browser
// reads `backdrop-filter`. A rule with only the plain word is a sheet that is see-through on those
// phones: its words sit straight on whatever is behind it. The chat's phrase list and its message
// preview were written that way (found 2026-12-14). This reads every stylesheet and every stylesheet
// written inside a script, and holds each blur to its twin with the same value.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WEB = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['node_modules', 'dist', 'tests', 'e2e', 'public']);

const walk = (dir: string, out: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name.startsWith('.')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(css|html|ts)$/.test(name)) out.push(path);
  }
  return out;
};

/** Every `{ … }` block that blurs what is behind it without the same value for iPhones. */
const lonelyBlurs = (source: string): string[] => {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const found: string[] = [];
  for (const [, block] of text.matchAll(/\{([^{}]*)\}/g)) {
    const values = (pattern: RegExp) => [...block!.matchAll(pattern)].map((m) => m[1]!.trim()).sort();
    const plain = values(/(?<![-\w])backdrop-filter\s*:\s*([^;}]+)/g);
    if (!plain.length) continue;
    const twin = values(/-webkit-backdrop-filter\s*:\s*([^;}]+)/g);
    if (plain.join('|') !== twin.join('|')) found.push(block!.trim().replace(/\s+/g, ' ').slice(0, 120));
  }
  return found;
};

describe('the blur pair', () => {
  it('reads a lonely blur, a twin with another value, and a proper pair', () => {
    expect(lonelyBlurs('.a{backdrop-filter:blur(4px);}')).toHaveLength(1);
    expect(lonelyBlurs('.a{-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(4px);}')).toHaveLength(1);
    expect(lonelyBlurs('.a{-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);}')).toEqual([]);
    expect(lonelyBlurs('.a{backdrop-filter:none;-webkit-backdrop-filter:none;}')).toEqual([]);
    expect(lonelyBlurs('/* backdrop-filter: blur(4px) */ .a{color:red;}')).toEqual([]);
  });

  it('every blur in the game is written for iPhones too', () => {
    const files = walk(WEB);
    expect(files.length).toBeGreaterThan(300);
    const lonely = files.flatMap((file) => lonelyBlurs(readFileSync(file, 'utf8')).map((block) => `${relative(WEB, file)}: ${block}`));
    expect(lonely).toEqual([]);
  });
});
