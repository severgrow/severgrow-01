// FEATURE STYLESHEETS AS FILES (web/build/inline-css.ts, docs/ARCHITECTURE.md "Styles").
//
// A feature imports its stylesheet as a string (`import css from './replay.css?inline'`) and injects
// it once when it mounts. Two promises are pinned here:
//   1. In tests (and the dev server) that string is the file's real text, byte for byte. Vitest's
//      default would hand every CSS import an empty string, and every test that reads an injected
//      stylesheet would then pass on nothing.
//   2. The production build only removes comments and whitespace. Every declaration, value, vendor
//      prefix and url() reaches the browser as written — Vite's own CSS minifier would add or drop
//      `-webkit-backdrop-filter` (blur on iOS Safari 16–17) depending on the order it was written in.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { minifyInlineCss } from '../build/inline-css.js';
import replayCss from '../src/replay/replay.css?inline';
import { REPLAY_CSS } from '../src/replay/replay-css.js';

const minify = async (css: string): Promise<string> => {
  const { code, warnings } = await minifyInlineCss(css, 'fixture.css');
  expect(warnings).toEqual([]);
  return code;
};

describe('a ?inline stylesheet in tests', () => {
  it('is the file, byte for byte', () => {
    const file = readFileSync(new URL('../src/replay/replay.css', import.meta.url), 'utf8');
    expect(file.length).toBeGreaterThan(10_000);
    expect(replayCss).toBe(file);
  });

  it('reaches the feature module that injects it unchanged', () => {
    expect(REPLAY_CSS).toBe(replayCss);
    expect(REPLAY_CSS).toContain('#replay {');
  });
});

describe('the build only removes comments and whitespace', () => {
  it('adds no vendor prefix and drops none, in either order', async () => {
    // An unprefixed backdrop-filter does not blur on iOS Safari 16–17; it must not start to.
    expect(await minify('.a { backdrop-filter: blur(9px); user-select: none; }')).toBe('.a{backdrop-filter:blur(9px);user-select:none}');
    expect(await minify('.b { -webkit-backdrop-filter: var(--dark-glass-blur); backdrop-filter: var(--dark-glass-blur); }'))
      .toBe('.b{-webkit-backdrop-filter:var(--dark-glass-blur);backdrop-filter:var(--dark-glass-blur)}');
    expect(await minify('.c { backdrop-filter: var(--x) !important; -webkit-backdrop-filter: var(--x) !important; }'))
      .toBe('.c{backdrop-filter:var(--x)!important;-webkit-backdrop-filter:var(--x)!important}');
    expect(await minify('.d { -webkit-mask-image: linear-gradient(#000, transparent); mask-image: linear-gradient(#000, transparent); }'))
      .toBe('.d{-webkit-mask-image:linear-gradient(#000,transparent);mask-image:linear-gradient(#000,transparent)}');
  });

  it('keeps every value as written, fallbacks included', async () => {
    expect(await minify(':root { --t: 150ms; --glass: rgba(8, 10, 10, .42); } .e { height: 100vh; height: 100dvh; opacity: 1.0; }'))
      .toBe(':root{--t: 150ms;--glass: rgba(8, 10, 10, .42)}.e{height:100vh;height:100dvh;opacity:1.0}');
    expect(await minify(".f::after { content: '−'; width: calc(100% - 2px); }")).toBe('.f::after{content:"−";width:calc(100% - 2px)}');
  });

  it('keeps @property, @keyframes, !important, specificity hacks and significant spaces', async () => {
    const out = await minify(`
      /* a comment the build does not need */
      @property --sweep { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
      @keyframes glint { from { opacity: 0; } to { opacity: 1; } }
      html.x #game:not(#no-has) .card { opacity: 0 !important; }
      .hud :focus-visible { outline: 2px solid; }
    `);
    expect(out).not.toContain('a comment');
    expect(out).toBe(
      '@property --sweep{syntax: "<angle>"; inherits: false; initial-value: 0deg;}' +
        '@keyframes glint{from{opacity:0}to{opacity:1}}' +
        'html.x #game:not(#no-has) .card{opacity:0!important}' +
        '.hud :focus-visible{outline:2px solid}',
    );
  });

  it('leaves url() relative to the page, as it was inside the string', async () => {
    expect(await minify(".k { background: url('./hardware/button-frame-supplied.webp') center / 100% 100%; }"))
      .toBe('.k{background:url(./hardware/button-frame-supplied.webp) center / 100% 100%}');
  });
});
