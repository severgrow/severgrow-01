// THE PLANET SCREEN'S POLISH (owner, 2026-12-15, items 13-15 of the screen audit). The built page is
// checked by web/e2e/territory-menu.ts (labels at 320/360/390/desktop, no overlap, 44px keys) and
// web/e2e/eight-details.ts (the dot display); this file guards the source so a later edit that
// drops one of them fails `npm run check` first.
//
// 12 (the first camera) is deliberately NOT changed here: a player with no land opens on free ground
// 10-12 tiles from the busiest area (owner, 2026-11-12), pinned by web/tests/world-planet.test.ts.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ONLINE } from '../../src/strings.js';
import { ACHIEVEMENTS_UI } from '../src/online/achievement-copy.js';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const onlineCss = strip(read('../src/online/online.css'));
const planetCss = strip(/const CSS = `([\s\S]*?)`;/.exec(read('../src/online/world-planet.ts'))![1]!);
const view = read('../src/online/world-view.ts');
const planet = read('../src/sphere/planet.ts');
/** The declarations of the first rule whose selector is exactly `selector`. */
const rule = (css: string, selector: string): string | null => {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1]!.split(',').map((s) => s.replace(/\s+/g, ' ').trim()).includes(selector)) return m[2]!;
  }
  return null;
};

describe('13: the menu row says what each key is', () => {
  it('each key carries a small label in the SAME words it is spoken with, hidden from screen readers', () => {
    const loop = view.slice(view.indexOf('for (const key of rowKeys)'), view.indexOf("document.getElementById('world-panel-close')"));
    expect(loop).toMatch(/label\.className = 'world-key-label'/);
    expect(loop).toMatch(/label\.setAttribute\('aria-hidden', 'true'\)/);
    // The words are the key's aria-label itself, so what is read and what is heard never differ.
    expect(loop).toMatch(/key\.setAttribute\('aria-label', names\[pane \?\? 'chat'\]\)/);
    expect(loop).toMatch(/label\.textContent = names\[pane \?\? 'chat'\]/);
    expect(loop).toMatch(/key\.append\(label\)/);
    // The names it shows are the product's own words.
    expect(view).toMatch(/ranking: ONLINE\.worldRanking, challenges: ONLINE\.worldChallenges,/);
    expect([ONLINE.worldRanking, ONLINE.worldChallenges, ONLINE.worldSkins, ONLINE.worldChat, ACHIEVEMENTS_UI.title].every(Boolean)).toBe(true);
  });

  it('is quiet: the instrument label voice (its tracking and muted ink), smaller than body text', () => {
    const label = rule(onlineCss, '.world-key-label');
    expect(label).not.toBeNull();
    expect(label!).toMatch(/var\(--instrument-label-size, \.6875rem\) \* \.75/);
    expect(label!).toMatch(/letter-spacing: var\(--instrument-tracking, \.08em\)/);
    expect(label!).toMatch(/color: var\(--instrument-muted, #e8ddc5b3\)/);
    expect(label!).toMatch(/pointer-events: none/);
    expect(label!).toMatch(/white-space: nowrap/);
  });

  it('hangs OUTSIDE the key, so the key stays 44px and its icon stays centred', () => {
    const label = rule(onlineCss, '.world-key-label')!;
    expect(label).toMatch(/position: absolute/);
    expect(label).toMatch(/top: calc\(100% \+ 5px\)/);
    expect(label).toMatch(/left: 50%; translate: -50% 0/);
    expect(onlineCss).toMatch(/\.world-grid > \.world-corner, \.world-key \{[^}]*width: 44px; height: 44px; min-width: 44px; min-height: 44px/);
  });

  it('neighbouring labels sit on two alternating lines, so no two ever touch at 320px', () => {
    // Visible keys only (Achievements is hidden until a player has some), alternating along the row.
    // (`:nth-child`, not `:nth-last-child`: territory-keys-motion.test.ts bans the latter's fixed lists.)
    const second = rule(onlineCss, '.world-keys .world-key:nth-child(even of .world-key:not([hidden])) .world-key-label');
    expect(second).not.toBeNull();
    expect(second!).toMatch(/top: calc\(100% \+ 17px\)/);
  });

  it('steps aside while a page is open (its title names it), and the notice below clears both lines', () => {
    expect(rule(onlineCss, ".world-keys:has(.world-key[aria-expanded='true']) .world-key-label")).toMatch(/opacity: 0/);
    const notice = rule(planetCss, '.online-world.planet-screen:not([data-living-territory="menu"]) #online-world-notice')!;
    expect(notice).toMatch(/margin: 86px 0 0 /);
  });
});

describe('14: SCANNING / NO MAP and its key stand in the middle of the map frame', () => {
  it('on a phone: centred both ways in the frame\'s own grid cell, the display above its key', () => {
    const led = rule(planetCss, '.online-world.planet-screen:not([data-living-territory="menu"]) #online-world-notice[data-led][data-frame="empty"]');
    expect(led).not.toBeNull();
    expect(led!).toMatch(/align-self: center; justify-self: center; margin: 0;/);
    expect(led!).toMatch(/align-items: center/);
  });

  it('on the wide stage too; every other notice keeps its place', () => {
    const wide = onlineCss.slice(onlineCss.indexOf('@media (min-width: 960px) and (min-height: 560px) and (min-aspect-ratio: 5/4)'));
    expect(wide).toMatch(/\.online-world #online-world-notice\[data-led\]\[data-frame="empty"\] \{ align-self: center; justify-self: center; margin-bottom: 0; align-items: center; \}/);
    expect(rule(planetCss, '.online-world.planet-screen:not([data-living-territory="menu"]) #online-world-notice')).toMatch(/align-self: start; justify-self: start;/);
  });
});

describe('14: only an EMPTY frame centres it; over a map it keeps its corner (its key must not take the land\'s taps)', () => {
  const led = read('../src/online/world/status-led.ts');
  it('the notice is marked empty only for the dot display with no map behind it, and unmarked otherwise', () => {
    expect(led).toMatch(/export function paintWorldNotice\(notice: HTMLElement, text: string, retry: \(\) => void, mapShown = true\): void \{\n\s*const kind = worldStatusKind\(text\);\n\s*if \(kind && !mapShown\) notice\.dataset\.frame = 'empty';\n\s*else delete notice\.dataset\.frame;/);
  });
  it('the view says whether a map is drawn: the planet\'s world, or the flat map\'s svg', () => {
    expect(view).toMatch(/void this\.refresh\(true\);\n\s*\}, !!\(FEATURES\.planet \? this\.world : this\.svg\)\);/);
    // Nothing else centres the dot display.
    expect(planetCss).not.toMatch(/#online-world-notice\[data-led\] \{/);
    expect(onlineCss).not.toMatch(/\.online-world #online-world-notice\[data-led\] \{/);
  });
});

describe('15: the planet is clipped to the frame\'s own rounded corners', () => {
  it('the frame names its radius for the crop, the same number as its own corner, phone and wide stage', () => {
    const grid = rule(onlineCss, '.world-grid')!;
    expect(grid).toMatch(/--world-frame-radius: 14px;\s*border-radius: 14px;/);
    expect(onlineCss).toMatch(/\.online-world \.world-grid \{[^}]*--world-frame-radius: 20px; border-radius: 20px;/);
    // No other rule may round the frame differently without naming the same radius for the crop.
    const radii = [...onlineCss.matchAll(/([^{}]*\.world-grid)\s*\{([^{}]*)\}/g)].filter((m) => /border-radius:/.test(m[2]!) && !/::/.test(m[1]!));
    for (const m of radii) {
      const own = /border-radius: ([\d.]+px)/.exec(m[2]!)?.[1];
      const named = /--world-frame-radius: ([\d.]+px)/.exec(m[2]!)?.[1];
      expect(named, m[1]!.trim()).toBe(own);
    }
  });

  it('the crop rounds by that variable (a pane with none keeps 14px), with no read and no frame of its own', () => {
    const paint = planet.slice(planet.indexOf('const paintFrame = () => {'), planet.indexOf('const resize = () => {'));
    expect(paint).toMatch(/round var\(--world-frame-radius, \$\{FRAME_RADIUS\}px\)\)`/);
    expect(paint).not.toMatch(/getComputedStyle|getBoundingClientRect|requestAnimationFrame/);
    expect(planet).toMatch(/const FRAME_RADIUS = 14;/);
    // The canvas inherits the variable: it is a child of the frame.
    expect(planetCss).toMatch(/\.world-grid > \.planet-canvas \{/);
  });
});
