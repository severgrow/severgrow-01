// NO NEW ENDLESS LOOP THAT THE PAGE HAS TO DRAW (performance pass, 2026-12-13).
// A browser runs an endless animation of `transform`, `opacity`, `scale`, `translate` or `rotate`
// on its graphics layer, without the page. Anything else (a dash offset, a stroke opacity, a
// shadow, a filter) is drawn by the page on every frame, and while the page draws frames it
// restyles EVERY animated element each time: one such loop on a waiting screen cost 780-1,030 ms of
// work per second at 4x CPU slowdown (the territory heartbeat, docs/PERFORMANCE-RELIABILITY-2026-11.md).
// The loops below are the ones that still do, each for a stated reason. A new endless loop must
// either move and fade only, or be added here with its reason.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { styleSource } from './helpers/style-source.js';

const SRC = join(__dirname, '../src');
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : /\.(css|ts)$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
});
const sources = files(SRC).map((path) => readFileSync(path, 'utf8'));

/** What the graphics layer can animate alone (plus the per-keyframe easing, which is not a change). */
const CHEAP = new Set(['transform', 'opacity', 'scale', 'translate', 'rotate', 'animation-timing-function']);

/** name -> the properties its keyframes change. */
const keyframes = new Map<string, Set<string>>();
for (const text of sources) {
  for (const m of text.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    let i = m.index + m[0].length, depth = 1;
    while (depth && i < text.length) { if (text[i] === '{') depth++; else if (text[i] === '}') depth--; i++; }
    const props = keyframes.get(m[1]!) ?? new Set<string>();
    for (const block of text.slice(m.index + m[0].length, i - 1).matchAll(/\{([^}]*)\}/g)) {
      for (const declaration of block[1]!.split(';')) {
        const property = declaration.split(':')[0]!.trim();
        if (/^[a-z-]+$/.test(property)) props.add(property);
      }
    }
    keyframes.set(m[1]!, props);
  }
}
const endless = new Set<string>();
for (const text of sources) {
  for (const [, block = ''] of text.matchAll(/\{([^{}]*)\}/g)) {
    const everyLayer = /animation-iteration-count\s*:\s*infinite/.test(block);
    for (const [, value = ''] of block.matchAll(/(?:^|[;\s{])animation\s*:\s*([^;}]+)/g)) {
      if (!everyLayer && !/\binfinite\b/.test(value)) continue;
      for (const word of value.matchAll(/[\w-]+/g)) if (keyframes.has(word[0])) endless.add(word[0]);
    }
  }
}

/**
 * Endless loops the page still draws, and why each is left. None of them runs on the ordinary
 * waiting board (web/e2e/tap-budget.ts counts that).
 */
const PAGE_DRAWN: Record<string, string> = {
  // Online: the last five seconds of a live clock (short, and the page is busy then anyway).
  'live-vignette-breathe': 'box-shadow',
  // The Planet's lamps and glints: the Planet has its own rest (45 s) and its own measurements.
  'world-lamp': 'box-shadow',
  'world-glint': 'filter',
  // Lessons and the coach: a few seconds at a time, in the tutorial.
  'tutorial-next-blink': 'box-shadow',
  'coach-breathe': 'stroke-opacity',
  'demo-fill': 'background',
  'ghost-breathe': 'fill-opacity',
  // The idle re-prompt's pile cue (measured 2026-12-13: not running on today's Draw step, where
  // the pile breathes by scale).
  'idle-urgency-draw': 'box-shadow',
  // Flowing strokes of the older board looks (a dash offset has no cheap form).
  'lava-streaks': 'stroke-dashoffset',
  'lava-rafts': 'stroke-dashoffset',
  'amb-pulse': 'stroke-dashoffset',
  // Skin effects on some sets.
  'skin-flow': 'stroke-dashoffset',
  'skin-breathe': 'filter',
};

describe('endless loops move and fade only', () => {
  it('the scan finds the loops (it is not empty by accident)', () => {
    expect(keyframes.size).toBeGreaterThan(150);
    expect(endless.size).toBeGreaterThan(80);
    for (const known of ['territory-heartbeat', 'futa04-card-breathe', 'hand-breath-a6', 'amb-glint']) expect(endless).toContain(known);
  });
  it('the living territory is not among the page-drawn loops any more', () => {
    expect([...keyframes.get('territory-heartbeat')!].sort()).toEqual(['opacity', 'transform']);
    expect(PAGE_DRAWN['territory-heartbeat']).toBeUndefined();
  });
  it('every endless loop that the page has to draw is a known one, with its reason', () => {
    const drawn = [...endless].filter((name) => [...keyframes.get(name)!].some((property) => !CHEAP.has(property))).sort();
    expect(drawn).toEqual(Object.keys(PAGE_DRAWN).sort());
  });
  it('the list says what each one really animates', () => {
    for (const [name, property] of Object.entries(PAGE_DRAWN)) expect([...(keyframes.get(name) ?? [])], name).toContain(property);
  });
});

describe('the weakest-link ring', () => {
  const css = styleSource();
  const frames = (name: string) => { const at = css.indexOf(`@keyframes ${name} {`); return css.slice(at, css.indexOf('\n}', at)); };
  it('fades by opacity (the ring is a stroke with no fill, so it is the same picture)', () => {
    expect(frames('weak-pulse')).not.toMatch(/stroke-opacity/);
    expect(frames('weak-pulse')).toMatch(/opacity: 0\.9;[\s\S]*opacity: 0;/);
    expect(frames('breathe')).not.toMatch(/stroke-opacity/);
    expect(frames('breathe')).toMatch(/opacity: 0\.45;/);
    const ring = css.slice(css.indexOf('.badge-ring {'), css.indexOf('@keyframes weak-pulse'));
    expect(ring).toMatch(/fill: none;/);
  });
  it('does not animate at all where its badge is hidden (the live look)', () => {
    // Measured 2026-12-13: the hidden ring kept pulsing, and because it faded by stroke opacity the
    // page redrew every frame of every waiting screen from the moment a weak link existed (turn 3
    // of the measured game): 138-150 style passes in 4 s, ~850 ms of work a second at 4x CPU.
    const information = readFileSync(join(SRC, 'player/information.css'), 'utf8');
    expect(information).toMatch(/html\.futa04-information #board \.badge\.weak \{ display: none !important; \}/);
    expect(information).toMatch(/html\.futa04-information #board \.badge\.weak \.badge-ring \{ animation: none !important; \}/);
  });
});
