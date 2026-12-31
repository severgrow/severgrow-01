// The world map's SURFACE, locked at the source so it cannot silently drift again.
//
// Owner (2026-10-16): "the background behind it should use the same grained background we have
// under main menu etc ... everything alligned really well, consistent with menu and the duel game".
//
// The page background is ONE global element (`#texture` in web/src/style.css) which paints the soil
// radial gradient and the vignette at z-index 0. Every `.screen` is transparent over it, which is
// exactly how the main menu and the game screen rest on it. The world map screen used to paint its
// own flat `var(--c-bg)` fill at z-index 3, covering that surface on that one screen (measured:
// background luminance sd 0.42 vs 3.80 on the same patch of the menu).
//
// The GRAIN moved OFF this element on 2026-10-16 (owner: "always on top top top layer - even when we
// add new things"). It is now the analogue film, `#futa04-film-grain` in web/src/player/atmosphere.ts,
// which sits above every layer - so it covers the interface, instead of the interface being cut out
// of it. It must NOT come back here: #texture sets a z-index, so it is a stacking context, and grain
// inside it could only ever rise above the background, never above the app.
// `tests/grain-on-top.test.ts` owns the layering rule; this file owns the surface.
//
// The retired browser suite `world-map-header` measures the built page, pixels included. This test guards the CSS
// that produces it, so a rename or a stray override fails `npm run check` immediately instead of
// waiting for the next visual pass.
import { readFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WORLD_CELLS } from '../../server/src/world.js';
import { classMember, topLevelConst, worldFileWithMember, worldViewSource } from './helpers/world-source.js';
import { styleSource } from './helpers/style-source.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const styleCss = styleSource();
const onlineCss = read('../src/online/online.css');
const worldView = worldViewSource();
const swordGlyph = read('../src/online/swords-glyph.ts');
const atmosphereTs = read('../src/player/atmosphere.ts');
const html = read('../index.html');

/** Every flat rule of a stylesheet, preludes tidied (comments removed, whitespace collapsed). */
const rules = (css: string): { prelude: string; body: string }[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map((m) => ({
      prelude: (m[1] ?? '').slice((m[1] ?? '').lastIndexOf('*/') + 2).replace(/\s+/g, ' ').trim(),
      body: m[2] ?? '',
    }))
    .filter((r) => !r.prelude.startsWith('@') && r.prelude !== '');

/** The selector list of a rule, split so a multi-line list matches each selector exactly. */
const selectorsOf = (prelude: string): string[] => prelude.split(',').map((s) => s.replace(/\s+/g, ' ').trim());

/** The declaration body of the rule whose selector list contains EXACTLY `selector`. */
const bodyOf = (css: string, selector: string): string | null =>
  rules(css).find((r) => selectorsOf(r.prelude).includes(selector))?.body ?? null;

describe('the world map rests on the ONE shared page surface', () => {
  it('the world screen paints NO background of its own (the grain shows through)', () => {
    const body = bodyOf(onlineCss, '.online-world');
    expect(body, 'the .online-world base rule must exist').not.toBeNull();
    expect(body!, 'the world screen must declare background: none').toContain('background: none');
    expect(body!, 'no opaque fill may be re-added to the world screen').not.toMatch(/background:\s*(var\(--c-bg\)|#[0-9a-f]{3,8}|rgb)/i);
  });

  it('the other online screens KEEP their opaque fill (this change is the world map only)', () => {
    // The hub / waiting / join centre a narrow column and are asserted opaque by
    // web/e2e/online-lobby-overlay.ts; only the world map stands on the shared surface.
    for (const selector of ['.online-hub', '.online-waiting', '.online-join']) {
      const body = bodyOf(onlineCss, selector);
      expect(body, `${selector} base rule must exist`).not.toBeNull();
      expect(body!, `${selector} must stay opaque`).toContain('background: var(--c-bg)');
    }
  });

  it('the shared .screen rule stays transparent, so EVERY screen inherits the grain', () => {
    const body = bodyOf(styleCss, '.screen');
    expect(body, 'the shared .screen rule must exist').not.toBeNull();
    expect(body!, '.screen must not paint a background').not.toMatch(/background\s*:/);
  });

  it('the world map defines no grain of its own (there is ONE definition, on the film)', () => {
    expect(onlineCss, 'online.css must not carry a noise data-URI').not.toContain('feTurbulence');
    expect(onlineCss, 'online.css must not carry an inline SVG background').not.toContain('data:image/svg+xml');
  });

  it('the grain lives ONCE, on the film above everything, and NOT on the background', () => {
    // The ONE page-surface element, in the page markup.
    expect((html.match(/id="texture"/g) ?? []).length, 'exactly one #texture element').toBe(1);
    // The surface must NOT carry the grain any more. Same strength as before: the grain rule must
    // still exist with the same noise and the same opacity, it has simply moved UP a layer.
    expect(
      bodyOf(styleCss, "[data-theme='soil'] #texture::before"),
      'the background must not paint the grain again - it would be cut out by the interface',
    ).toBeNull();
    const grain = bodyOf(atmosphereTs, '#futa04-film-grain');
    expect(grain, 'the film grain rule must exist').not.toBeNull();
    expect(grain!, 'the grain is the same SVG noise it always was').toContain('feTurbulence');
    expect(grain!, 'one value everywhere: the in-match bump was removed at the owner request').toContain('.085');
    // The page surface itself is unchanged: fixed, and at the bottom under every screen.
    const texture = bodyOf(styleCss, '#texture');
    expect(texture, 'the #texture rule must exist').not.toBeNull();
    expect(texture!).toContain('position: fixed');
    expect(texture!, 'the page surface sits at z-index 0, under every screen').toContain('z-index: 0');
  });

  it('the world screen applies the safe-area inset EXACTLY ONCE', () => {
    // REGRESSION (owner's iPhone 15 Pro, 2026-10-16): the shared `.screen` rule pads by
    // env(safe-area-inset-*) and the world's own `.online-inner` pads by the same insets again. Both
    // were in force, so on a notched phone the column started 59px down AND was 100dvh tall, putting
    // its bottom at 911 on an 852px screen - and `.online-world` is `overflow: hidden`, so the last
    // 59px was silently cut. The owner saw it as "choose a tile to see who holds it is not visible".
    // So the screen must NOT reserve the insets; the inner owns them.
    const world = bodyOf(onlineCss, '.online-world');
    expect(world, 'the .online-world rule must exist').not.toBeNull();
    expect(world!.replace(/\s+/g, ''), 'the screen must not pad by the safe-area insets - that double-counts them')
      .toContain('padding:0');
    const inner = bodyOf(onlineCss, '.online-world .online-inner');
    expect(inner, 'the world column rule must exist').not.toBeNull();
    expect(inner!, 'the column is where the insets belong').toContain('env(safe-area-inset-top)');
    expect(inner!, 'and the bottom one too').toContain('env(safe-area-inset-bottom)');
  });

  it('the world wordmark sits where the live game puts it', () => {
    // OWNER CHANGED THE RULE (2026-12-31, "symmetry, alignment … any menu"): every header has ONE middle line, the mark's.
    // The 44px row's middle is put on it, and the 22px mark is the middle of the row (11px down).
    const brand = bodyOf(onlineCss, '.online-world .online-head > .online-brand');
    expect(brand, 'the world wordmark rule must exist').not.toBeNull();
    expect(brand!, 'must not centre in the row').toContain('align-self: start');
    expect(brand!.replace(/\s+/g, ''), 'the middle of its 44px row').toContain('margin-top:11px');
    expect(onlineCss).toContain('margin-top: calc(var(--futasaku-logo-top, 16px) + var(--futasaku-logo-height, 22px) / 2 - var(--online-top) - 22px);');
  });

  it('the map keeps its contained window (a bounded inset surface, not a bare area)', () => {
    const grid = bodyOf(onlineCss, '.world-grid');
    expect(grid, 'the .world-grid window rule must exist').not.toBeNull();
    expect(grid!, 'the window keeps its corner').toContain('border-radius: 14px');
    expect(grid!, 'the window keeps its own inset surface').toContain('radial-gradient');
    expect(grid!, 'the window keeps its inset shadow').toContain('inset');
  });

  it('the map window FILLS the column’s height (a fixed CSS ratio would letterbox again)', () => {
    // Owner, 2026-10-16. First the map letterboxed INSIDE a taller window (65px of band at 360x640,
    // 144px at 390x844); the fix then sized the window to the map's aspect, which moved the void
    // OUTSIDE the window. He chose a bigger map, so the window now takes the column's whole height
    // and the view is framed to the WINDOW in JS instead. A CSS `aspect-ratio` here would pin the
    // window to the map's shape again — exactly the letterboxing this replaced — so its absence is
    // the point, and the flex must genuinely grow.
    const grid = bodyOf(onlineCss, '.world-grid');
    expect(grid, 'the .world-grid window rule must exist').not.toBeNull();
    expect(grid!, 'the window must take the column’s leftover height').toMatch(/flex:\s*1 1 0/);
    expect(grid!, 'a fixed CSS ratio would letterbox the map again').not.toMatch(/aspect-ratio\s*:/);
    expect(grid!, 'the height must not be clamped to the map’s own shape').not.toMatch(/max-height:\s*calc\([^)]*\*[^)]*\)/);
  });

  it('the world geometry drives the width cap, and the framing lives in the view', () => {
    // Mirrors the viewBox `web/src/online/world-view.ts` builds from the cells: R = 10, X = sqrt(3),
    // and world-view.ts's own `PAD` (18 units) on every side. If the world's shape ever changes, this
    // fails and the cap has to move with it. (The view itself is framed by the WINDOW’s aspect at
    // runtime, which is why the ratio appears in the dvh cap and in world-view.ts, and no longer as a
    // CSS aspect-ratio.)
    const R = 10;
    const X = Math.sqrt(3);
    const PAD = 18;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const { q, r } of WORLD_CELLS) {
      const x = X * (q + r / 2) * R;
      const y = 1.5 * r * R;
      minX = Math.min(minX, x - R); maxX = Math.max(maxX, x + R);
      minY = Math.min(minY, y - R); maxY = Math.max(maxY, y + R);
    }
    const svgRatio = (maxX - minX + 2 * PAD) / (maxY - minY + 2 * PAD);
    expect(svgRatio, `the world is nearly square: ${svgRatio.toFixed(4)}`).toBeGreaterThan(0.99);

    const grid = bodyOf(onlineCss, '.world-grid')!;
    const cap = /calc\(\(100dvh - \d+px\) \* ([\d.]+) \/ ([\d.]+)\)/.exec(grid);
    expect(cap, 'the width cap must express the map ratio against the viewport height').toBeTruthy();
    const capRatio = Number(cap![1]) / Number(cap![2]);
    expect(Math.abs(capRatio - svgRatio), `cap ${capRatio.toFixed(4)} vs world ${svgRatio.toFixed(4)}`).toBeLessThan(0.002);

    // The framing rule: the view is sized to the WINDOW's aspect, and the framed view is BOTH zoom
    // limits, so zooming out can never widen the box back to the world and letterbox it.
    expect(worldView, 'the view must frame itself to the window').toContain('boundsFor');
    // Decorative SVG scale must not feed back into logical framing. The behavioral regression
    // in living-viewport.test.ts supplies scaled bounds and verifies the exact resulting camera.
    expect(worldView, 'the view must measure the layout viewport')
      .toMatch(/const rect = measure \? this\.viewportSize\(\) : null/);
    expect(worldView, 'the window’s aspect must remain its measured width divided by height')
      .toMatch(/const aspect = rect[^;]*rect\.width \/ rect\.height/);
    // The step itself is pure now (`zoomedView`, web/tests/world-zoom.test.ts proves it as numbers);
    // the LIMIT it must never cross is still this one line, and it must stay exactly that.
    // `topLevelConst` throws unless there is exactly one declaration: the zoom step has one home.
    const zoomStep = topLevelConst(worldView, 'zoomedView');
    expect(zoomStep, 'the zoom step must have one home').toMatch(/^export const zoomedView = \(/);
    // Whole-map overview and readable interaction now have independent zoom limits (owner, Nov 3).
    expect(zoomStep, 'legacy callers retain the framed-quarter default').toContain('closestWidth = frame[2] / 4');
    expect(zoomStep, 'zoom stays between its readable floor and the whole-map frame')
      .toMatch(/Math\.max\(closestWidth, Math\.min\(frame\[2\], bw \/ step\)\)/);
    expect(worldView, 'a resize must re-frame the view').toContain('ResizeObserver');
  });

  it('no focus state may paint a default ring, and the keyboard indicator stays ours', () => {
    // Owner, 2026-10-16: a pointer click on a tabindex=0 hex focuses it WITHOUT matching
    // :focus-visible, so a :focus-visible-only rule left the browser painting its own rounded blue
    // ring — the "weird" bracket he photographed. Every focus state must be ring-free, and the
    // keyboard marker must be OUR hex-following stroke (turning the outline off alone would have
    // taken the only focus indicator away from keyboard users).
    const anyFocus = bodyOf(onlineCss, '.world-hex:focus');
    expect(anyFocus, '.world-hex:focus must exist (a pointer click focuses a hex)').not.toBeNull();
    expect(anyFocus!, 'no focus state may keep the browser ring').toContain('outline: none');
    const visible = bodyOf(onlineCss, '.world-hex:focus-visible');
    expect(visible, '.world-hex:focus-visible must exist').not.toBeNull();
    expect(visible!, 'the keyboard marker must be ours').toMatch(/stroke:\s*#[0-9a-f]{3,8}/i);
    expect(visible!, 'and a slight bump, so it is visible').toMatch(/stroke-width:\s*[\d.]+/);
  });

  it('tile shading comes from the owner colour, so no new colour enters the palette', () => {
    // Owner, 2026-10-16: "add some gradient ... but restrained ... FUTASAKU style". Each tile's fill
    // is a gradient built in world-view.ts from the colour the server already sends, so the palette
    // stays closed: the CSS must carry no new hex fill for the tiles, and the territory colour must
    // still drive the stroke.
    expect(worldView, 'the gradient must be derived from the owner colour').toContain('const shade');
    expect(worldView, 'and built as an SVG linearGradient').toContain('linearGradient');
    expect(worldView, 'the empty tiles need their own recessive face').toMatch(/EMPTY_FACE = face\(/);
    const held = bodyOf(onlineCss, '.world-hex.held');
    expect(held, '.world-hex.held must exist').not.toBeNull();
    expect(held!, 'owned tiles still derive their edge from --territory').toContain('var(--territory)');
    expect(held!, 'the gradient does the shading, so this rule paints no fill').not.toMatch(/fill\s*:/);
  });

  it('tile FILLS paint BELOW the tile EDGES, so a neighbour cannot bury a stroke', () => {
    // Owner, 2026-10-16: "highlighting a tile is better but still looks wonky - uneven edges". Each
    // tile's stroke was painted together with its own fill, so the NEXT neighbour's fill covered the
    // shared edge — a cream highlight only where a tile met open ground, and no line at all between
    // two highlighted tiles. The fix is two layers in world-view.ts: every FILL in a faces group
    // that paints first, every EDGE in a lines group above it, and one accent path above both.
    expect(worldView, 'the fills must live in their own group').toContain("faces.classList.add('world-faces')");
    expect(worldView, 'the edges must live in their own group').toContain("lines.classList.add('world-lines')");
    // The challenge layer (frontier marks, timer rings, the crossed swords) paints above the edges
    // and below the selection accent; the fills still paint first and the edges above them. The
    // swords are the LAST of the challenge groups, so the ring is never drawn over the glyph, and
    // the QUIET disputes layer (other players' marks) is inserted before them: my own contested
    // tiles always paint above background news about somebody else's.
    // Assert the INVARIANT, not the spelling of the call. A new layer may join this list (the
    // `quiet` disputes layer did, 2026-10-29); what must never change is the ORDER: faces first,
    // then lines, then the challenge layers, with MY swords last of all.
    const appendLine = worldView.match(/svg\.append\(faces,[^)]*\)/)?.[0] ?? '';
    const order = (appendLine.match(/\(([^)]*)\)/)?.[1] ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    expect(order.length, 'the map must be assembled in one append').toBeGreaterThan(3);
    const at = (name: string) => order.indexOf(name);
    expect(at('faces'), 'the map must be appended').toBe(0);
    expect(at('lines'), 'the edges must paint above the fills').toBeGreaterThan(at('faces'));
    expect(at('marks'), 'the challenge marks must paint above the edges').toBeGreaterThan(at('lines'));
    expect(at('rings'), 'the timer rings must paint above the marks').toBeGreaterThan(at('marks'));
    expect(at('swords'), 'MY swords must be the last challenge layer').toBe(order.length - 1);
    // The quiet layer carries OTHER players' disputes: it must exist, and it must paint BELOW mine,
    // so a call to action always outranks background news about somebody else.
    expect(at('quiet'), 'the quiet disputes layer must paint below my own').toBeGreaterThan(at('rings'));
    expect(at('quiet'), 'the quiet disputes layer must paint below my own').toBeLessThan(at('swords'));
    expect(worldView, 'the selection must draw last of all, above every edge').toMatch(/svg\.append\(accentGroup\)/);
    // The fill layer MUST paint before the stroke layer, and a face must not swallow a tap.
    const face = bodyOf(onlineCss, '.world-hex-face');
    expect(face, '.world-hex-face must exist').not.toBeNull();
    expect(face!, 'the face carries no stroke').not.toMatch(/stroke\s*:/);
    expect(face!, 'the face must not swallow taps meant for the edge').toContain('pointer-events: none');
    // The edge layer paints no surface of its own, owns the tap, and rounds its joins so a hex
    // vertex cannot spike the way a miter join would.
    const line = bodyOf(onlineCss, '.world-hex');
    expect(line, '.world-hex must still exist').not.toBeNull();
    expect(line!.replace(/\s+/g, ''), 'the edge paints no fill of its own').toContain('fill:none');
    expect(line!, 'the edge owns every tap').toContain('pointer-events: all');
    expect(line!, 'round joins keep a hex vertex from spiking').toContain('stroke-linejoin: round');
    // The selection accent is the cream highlight, on top and pointer-transparent.
    const accent = bodyOf(onlineCss, '.world-accent-line');
    expect(accent, '.world-accent-line must exist').not.toBeNull();
    expect(accent!, 'the accent is the selection cream').toMatch(/stroke:\s*#[0-9a-f]{3,8}/i);
    expect(accent!, 'the accent must not take a tap').toContain('pointer-events: none');
  });

  it('the crossed swords are a solid heraldic mark, not a hairline outline', () => {
    // Owner, 2026-10-24: "change the shape of the swords very close to the reference image", then
    // 2026-10-25: "i want you to trace the reference picture as it is and use that". The glyph is
    // now a literal potrace of the reference — ONE filled composite silhouette of the whole X, not
    // a hand-authored sword drawn twice. This test protects the facts that make it that: the fill
    // (never a stroke), one closed subpath (no seam and no hole at the crossing), the reach inside
    // the hex, and the single draw (no second rotated copy that would double the mark).
    const glyph = bodyOf(onlineCss, '.world-swords-glyph');
    expect(glyph, '.world-swords-glyph must exist').not.toBeNull();
    expect(glyph!.replace(/\s+/g, ''), 'the glyph is filled, not stroked').toContain('fill:#f8f2e1');
    expect(glyph!.replace(/\s+/g, ''), 'and it paints no outline of its own').toContain('stroke:none');
    expect(glyph!, 'the challenge red bloom is what makes it a challenge marker').toContain('#ff3b2e');
    expect(glyph!, 'the glyph is information, never a tap target').toContain('pointer-events: none');

    // The committed trace is one closed subpath. Its chunks join with '' (not ' '), so splitting
    // the data across lines cannot silently insert whitespace into a number.
    const path = /export const SWORD_PATH = \[([\s\S]*?)\]\.join\(''\)/.exec(swordGlyph);
    expect(path, 'SWORD_PATH must stay one joined array').not.toBeNull();
    const d = [...path![1]!.matchAll(/'([^']*)'/g)].map((m) => m[1]!).join('');
    expect(d.startsWith('M'), 'the path starts with a move').toBe(true);
    expect((d.match(/M/g) ?? []).length, 'exactly one subpath').toBe(1);
    expect((d.match(/Z/g) ?? []).length, 'exactly one closed subpath, so no seam or hole at the crossing').toBe(1);

    // Every command argument is an x,y pair (C takes three of them), so pairing the numbers in
    // order recovers every on-path and control point without parsing command-specific grammar.
    const nums = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    expect(nums.length % 2, 'the path data is a whole number of coordinate pairs').toBe(0);
    const points = Array.from({ length: nums.length / 2 }, (_, i) => ({ x: nums[i * 2]!, y: nums[i * 2 + 1]! }));
    expect(points.length, 'a real trace, not a handful of hand-placed corners').toBeGreaterThan(1000);

    // Reach must stay inside the hex so the mark never touches the timer ring on the outline
    // (hex inradius is R * sqrt(3)/2 = 8.66 map units at the 10-unit radius the world uses).
    // The trace's scale is baked in: its furthest point is 7.0 units from the centre.
    const reach = Math.max(...points.map((p) => Math.hypot(p.x, p.y)));
    expect(reach, 'the blades must clear the ring').toBeLessThan(8.66);
    expect(reach, 'but still fill the tile, not shrink into a dot').toBeGreaterThan(6);
    expect(reach, 'the committed trace targets 7.0 units').toBeCloseTo(7, 2);

    // The reference already contains both swords crossing, so `makeMarker` draws SWORD_PATH once.
    // A future edit that reintroduces the old rotate(45)/rotate(-45) pair would draw two Xs.
    // The file that draws the marker imports the trace, by its own relative path.
    const markerFile = worldFileWithMember('makeMarker');
    const glyphPath = relative(dirname(markerFile), fileURLToPath(new URL('../src/online/swords-glyph.js', import.meta.url)));
    expect(readFileSync(markerFile, 'utf8'), 'the marker imports the traced path').toContain(`from '${glyphPath.startsWith('.') ? glyphPath : `./${glyphPath}`}'`);
    const marker = classMember(worldView, 'makeMarker');
    expect(marker, 'makeMarker must exist').not.toBe('');
    expect((marker.match(/createElementNS\(NS, 'path'\)/g) ?? []).length, 'the whole X is one path').toBe(1);
    expect(marker, 'no second rotated copy of the swords').not.toMatch(/rotate\(/);
    expect(marker, 'no per-sword rotation loop').not.toMatch(/for \(const turn of/);
    expect(worldView, 'the size is baked into the trace, not a second scale transform').not.toContain('SWORD_SCALE');
  });
});

describe('the world column shares the menu column edge', () => {
  it('the world column uses the menu’s 16px side gutters', () => {
    // Owner, 2026-10-16: the world's full-bleed padding was 12px against the menu column's 16px.
    const inner = bodyOf(onlineCss, '.online-world .online-inner');
    expect(inner, 'the world column rule must exist').not.toBeNull();
    const padding = /padding:\s*([^;]+);/.exec(inner!)![1]!;
    // Each side is `max(<n>px, env(safe-area-inset-<side>))`, so read the number off the side's own
    // term rather than splitting the shorthand on whitespace (the max() call contains spaces).
    const sideGutter = (side: string) =>
      Number(new RegExp(`max\\((\\d+)px,\\s*env\\(safe-area-inset-${side}\\)\\)`).exec(padding)?.[1]);
    expect(sideGutter('left'), 'the left gutter must be the menu\u2019s 16px').toBe(16);
    expect(sideGutter('right'), 'the right gutter must be the menu\u2019s 16px').toBe(16);
    // And the menu column really is a 16px gutter on a phone: `min(420px, 100% - 32px)`.
    expect(bodyOf(styleCss, '.menu-inner'), 'the menu column rule must exist').toContain('width: min(420px, 100% - 32px)');
  });

  it('the tile bar floats at the map\u2019s bottom edge, so picking a tile never changes the map\u2019s height', () => {
    // Owner, 2026-10-28: the tile's grow / sell / challenge key lives on the map, not in the menu.
    // It floats over the window's foot (absolute), so the map keeps the whole column and is never
    // re-framed when a tile is picked.
    const selection = bodyOf(onlineCss, '.world-selection');
    expect(selection, 'the selection rule must exist').not.toBeNull();
    expect(selection!, 'the bar floats over the map').toContain('position: absolute');
    expect(selection!, 'the bar anchors to the bottom edge').toMatch(/bottom:\s*10px/);
  });

  it('nothing draws a rule above the “Choose a tile” hint', () => {
    // Owner, 2026-10-17: a line under the map, between it and "Choose a tile to see who holds it",
    // was redundant. The bar's own height separates it from the map, so it must carry no border.
    const selection = bodyOf(onlineCss, '.world-selection');
    expect(selection, 'the selection rule must exist').not.toBeNull();
    expect(selection!, 'the selection bar must not draw a divider').not.toMatch(/border(-top)?\s*:/);
  });
});
