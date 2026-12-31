// THE TILE CUES ARE LIGHT, NOT INK (owner, 2026-12-13: "Red outline around a tile that bomb is about
// to be used for - and any similar 2d lines - looks too cheap ... more modern, more elegant").
// One family for every tile the board points at: a rim lit from above, a glow pooled at the edge of
// the tile (the picture and its number stay clear), a soft halo behind the chosen tile, and corner
// brackets when the move destroys something. No flat one-colour outline, no filter, no loop.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BRACKET_REACH, CUE_HALO, CUE_INK, CUE_KINDS, CUE_MOTES, cornerBrackets, cueKind, cueStops, glint } from '../src/ui/tile-cue.js';
import { styleSource } from './helpers/style-source.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const cockpit = readFileSync(join(SRC, 'player/smart-cockpit-2.css'), 'utf8');
const board = readFileSync(join(SRC, 'ui/board.ts'), 'utf8');
const drag = readFileSync(join(SRC, 'ui/drag-layer.css'), 'utf8');
const style = styleSource();

describe('which light a cue wears', () => {
  it('a take and a Bomb share the ember; the others keep their own colour', () => {
    expect(cueKind('replace')).toBe('take');
    expect(cueKind('fruit')).toBe('take');
    expect(cueKind('strengthen')).toBe('strengthen');
    expect(cueKind('bloom')).toBe('bloom');
    expect(cueKind('grow')).toBe('grow');
    expect(cueKind(undefined)).toBe('grow');
    expect([...CUE_KINDS].sort()).toEqual(['bloom', 'grow', 'strengthen', 'take']);
  });
  it('every colour is a real six-digit colour and none is pure white', () => {
    for (const kind of CUE_KINDS) for (const colour of Object.values(CUE_INK[kind])) {
      expect(colour, kind).toMatch(/^#[0-9a-f]{6}$/);
      expect(colour.toLowerCase()).not.toBe('#ffffff');
      expect(colour.toLowerCase().startsWith('#fff')).toBe(false);
    }
  });
  it('the colour families the game already teaches are kept: cream, green, aqua, ember', () => {
    const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
    const [gr, gg, gb] = rgb(CUE_INK.strengthen.hue); expect(gg).toBeGreaterThan(gr); expect(gg).toBeGreaterThan(gb);
    const [br, bg, bb] = rgb(CUE_INK.bloom.hue); expect(bg).toBeGreaterThan(br); expect(bb).toBeGreaterThan(br);
    const [tr, tg, tb] = rgb(CUE_INK.take.hue); expect(tr).toBeGreaterThan(tg); expect(tg).toBeGreaterThan(tb);
    const [cr, cg, cb] = rgb(CUE_INK.grow.hue); expect(cr).toBeGreaterThan(cb); expect(Math.abs(cr - cg)).toBeLessThan(24);
  });
});

describe('the gradients', () => {
  it('the well is empty in the middle and full at the rim, so the tile and its number stay clear', () => {
    const { well } = cueStops('take');
    expect(well[0]!.opacity).toBe(0);
    expect(well.find((stop) => stop.offset >= 0.6)!.opacity).toBeLessThan(0.1);
    expect(well.at(-1)!.offset).toBe(1);
    expect(well.at(-1)!.opacity).toBeGreaterThan(0.8);
    for (let i = 1; i < well.length; i++) { expect(well[i]!.offset).toBeGreaterThan(well[i - 1]!.offset); expect(well[i]!.opacity).toBeGreaterThanOrEqual(well[i - 1]!.opacity); }
  });
  it('the rim is lit from above: brightest at the top, deepest and quieter at the bottom', () => {
    for (const kind of CUE_KINDS) {
      const { rim } = cueStops(kind);
      expect(rim[0]).toMatchObject({ offset: 0, colour: CUE_INK[kind].lit, opacity: 1 });
      expect(rim.at(-1)).toMatchObject({ offset: 1, colour: CUE_INK[kind].deep });
      expect(rim.at(-1)!.opacity).toBeLessThan(1);
    }
  });
  it('the halo is three soft steps, each wider and fainter than the one inside it (no blur, no filter)', () => {
    expect(CUE_HALO.length).toBe(3);
    for (let i = 1; i < CUE_HALO.length; i++) { expect(CUE_HALO[i]!.width).toBeLessThan(CUE_HALO[i - 1]!.width); expect(CUE_HALO[i]!.opacity).toBeGreaterThan(CUE_HALO[i - 1]!.opacity); }
    expect(CUE_HALO[0]!.opacity).toBeLessThanOrEqual(0.08);
    expect(CUE_HALO.at(-1)!.opacity).toBeLessThanOrEqual(0.24);
  });
});

describe('the corner brackets of a move that destroys', () => {
  const hex: [number, number][] = [[10, 0], [20, 5], [20, 15], [10, 20], [0, 15], [0, 5]];
  it('six brackets, each through its corner, reaching a fifth of the way along both sides', () => {
    const d = cornerBrackets(hex);
    const parts = d.split('M').filter(Boolean);
    expect(parts.length).toBe(6);
    expect(BRACKET_REACH).toBe(0.2);
    // the first bracket: from a fifth of the way towards the previous corner, through the corner, a fifth towards the next
    expect(parts[0]).toBe('8.00,1.00L10.00,0.00L12.00,1.00');
    for (const [i, part] of parts.entries()) expect(part.split('L')[1]).toBe(`${hex[i]![0].toFixed(2)},${hex[i]![1].toFixed(2)}`);
  });
  it('never closes into an outline', () => {
    expect(cornerBrackets(hex)).not.toMatch(/Z/i);
    expect(cornerBrackets(hex, 0.5)).toBe(cornerBrackets(hex, 0.34));
    expect(cornerBrackets([])).toBe('');
  });
});

describe('the board wears it', () => {
  it('the gradients are made once per board and handed to the styles by name', () => {
    expect(board).toMatch(/mountCueDefs\(defs, svg, this\.id, this\.url\)/);
  });
  it('the chosen tile gets its halo behind it, and brackets only when it destroys', () => {
    expect(board).toMatch(/for \(const step of CUE_HALO\)/);
    expect(board).toMatch(/class: `cue-halo kind-\$\{cue\}`/);
    expect(board).toMatch(/if \(cueKind\(cue\) === 'take'\)[^\n]*class: 'cue-brackets'/);
  });
  it('a Blast\'s target is the strongest ember mark on the board, not the Bloom\'s aqua', () => {
    // (two Bombs are picked like a Bloom, so the chosen tile used to take the Bloom's colour)
    expect(board).toMatch(/const cue = o\.blastTarget === o\.selectedHex \? 'replace' : selectedKind;/);
    const blast = cockpit.indexOf('html.futa04-information #board .l-over .selected.blast-selected {');
    const bloom = cockpit.indexOf('html.futa04-information #board .l-over :is(.selected,.ghost-tile).kind-bloom {');
    expect(bloom).toBeGreaterThan(0);
    // same weight of selector, so the later rule wins: the Blast's has to come last
    expect(blast).toBeGreaterThan(bloom);
    const rule = cockpit.slice(blast, cockpit.indexOf('}', blast));
    expect(rule).toMatch(/fill:var\(--cue-well-take,/);
    // (the corner brackets are its shape: a rim as well was a second, red outline; owner, 2026-12-31)
    expect(rule).toMatch(/stroke:none/);
  });
  it('a Blast carried over a tile marks it the same way as one hovered with a mouse', () => {
    // (a phone has no hover: its only preview is the drag, and that showed the Bloom's aqua)
    const render = readFileSync(join(SRC, 'app/match-render.ts'), 'utf8');
    expect(render).toMatch(/pending\?\.t === 'MegaBomb' \? coordKey\(pending\.target\) : app\.blastHoverKey \?\? app\.dragHoverKey;/);
  });
  it('legal tiles, the chosen tile and previews take their fill and rim from the gradients', () => {
    for (const kind of ['grow', 'strengthen', 'bloom']) expect(cockpit).toMatch(new RegExp(`\\.target\\.kind-${kind} \\{[^}]*fill:var\\(--cue-well-${kind},[^}]*stroke:var\\(--cue-rim-${kind},`));
    expect(cockpit).toMatch(/\.target:is\(\.kind-replace,\.kind-fruit\) \{[^}]*fill:var\(--cue-well-take,[^}]*stroke:var\(--cue-rim-take,/);
    expect(cockpit).toMatch(/:is\(\.selected,\.ghost-tile\):is\(\.kind-replace,\.kind-fruit\) \{[^}]*fill:var\(--cue-well-take,[^}]*stroke:none/);
  });
  it('the tiles painted for a Bloom wear the same light as the legal tiles they grow out of', () => {
    const painted = /html\.futa04-information #board \.l-draw \.ghost-tile \{[^}]*\}/.exec(cockpit)![0];
    const legal = /html\.futa04-information #board \.l-over \.target\.kind-bloom \{[^}]*\}/.exec(cockpit)![0];
    const shared = /html\.futa04-information #board \.l-over \.target:is\(\.kind-strengthen,\.kind-bloom,\.kind-replace,\.kind-fruit\) \{[^}]*\}/.exec(cockpit)![0];
    const part = (rule: string, name: string) => new RegExp(`(?:^|[\\s;{])${name}:([^;]+);`, 'g').exec(rule.replace(/fill:#[0-9a-f]{6};/, ''))?.[1];
    // The browser suite compares the two computed values, so they are written the same way here.
    expect(part(painted, 'fill')).toBe(part(legal, 'fill'));
    expect(part(painted, 'stroke')).toBe(part(legal, 'stroke'));
    expect(part(painted, 'stroke-width')).toBe(part(shared, 'stroke-width'));
    expect(painted).toMatch(/stroke-linejoin:round/);
    expect(cockpit).toMatch(/\.l-draw \.ghost\.cant \.ghost-tile \{\s*fill:#e5a18b; fill:var\(--cue-well-take,#e5a18b\); stroke:var\(--cue-rim-take,#db917a\);/);
  });
  it('rims are round at the corners; no cue is dashed', () => {
    const cues = cockpit.slice(cockpit.indexOf('/* TILE CUES ARE LIGHT, NOT INK'), cockpit.indexOf('/* END TILE CUES */'));
    expect(cues.length).toBeGreaterThan(400);
    expect(cues).toMatch(/stroke-linejoin:round/);
    expect(cues).not.toMatch(/stroke-dasharray:(?!none)/);
    expect(cues).not.toMatch(/filter:/);
    expect(cues).not.toMatch(/infinite/);
  });
  it('the lock-on arrives by scale and opacity only, once, and not at all with Reduce motion', () => {
    const at = cockpit.indexOf('@keyframes cue-lock');
    const frames = cockpit.slice(at, cockpit.indexOf('}\n', cockpit.indexOf('to', at)));
    expect(frames).toMatch(/transform:scale\(/);
    expect(frames).toMatch(/opacity:/);
    expect(frames).not.toMatch(/stroke|fill|filter/);
    expect(cockpit).toMatch(/\.cue-brackets\.arrive \{ animation:cue-lock \d+ms [^;]* both; \}/);
    expect(cockpit).toMatch(/html\.futa04-information\.reduce-motion #board \.l-over :is\(\.cue-brackets,\.cue-halo\) \{ animation:none; \}/);
    expect(cockpit).toMatch(/@media \(prefers-reduced-motion:reduce\) \{ html\.futa04-information #board \.l-over :is\(\.cue-brackets,\.cue-halo\) \{ animation:none; \} \}/);
  });
});

describe('the little card under the finger', () => {
  it('is a real mini card: a dark plate with a hairline, not a bare shadow', () => {
    expect(drag).toMatch(/\.drag-ghost\.drag-mini\.futa04-mini-card \{[^}]*background:rgba\(10, ?14, ?11, ?\.9\);[^}]*border:1px solid /);
  });
  it('is the card itself, small, whenever it has a picture; the plate is only for one without', () => {
    const layer = readFileSync(new URL('../src/ui/drag-layer.ts', import.meta.url), 'utf8');
    expect(layer).toContain("ghost.classList.toggle('futa04-mini-card', mini && !ghost.querySelector('.futa04-card-art'));");
    expect(drag).not.toMatch(/\.futa04-card-art \{ display: none/);
    // the card's own shape (95 x 121), and the aim where a finger has learnt it: about 66 px over the touch
    const n = (name: string) => Number(new RegExp(`const ${name} = ([\\d.]+)`).exec(layer)![1]);
    expect(n('MINI_W') / n('MINI_H')).toBeCloseTo(94.8 / 121.5, 1.5);
    const lift = Number(/mini \? ([\d.]+) : 1\.15/.exec(layer)![1]);
    expect(Math.round(n('MINI_H') * lift + n('CHEVRON_H') * .35)).toBe(66);
  });
  it('its aim mark is a fine chevron, not a filled triangle', () => {
    const rule = /\.drag-ghost \.drag-chevron \{[^}]*\}/.exec(drag)![0];
    expect(rule).not.toMatch(/polygon\(50% 0, ?100% 100%, ?0 100%\)/);
    expect(rule).toMatch(/clip-path: polygon\(50% 0, 100% 100%, 80% 100%, 50% 36%, 20% 100%, 0 100%\)/);
  });
});

describe('the tile the keyboard is on', () => {
  it('is a solid lit rim with the halo behind it, never a dashed line', () => {
    expect(board).toMatch(/if \(o\.focusKey\) \{[^\n]*\n[^\n]*for \(const step of CUE_HALO\)[^\n]*class: 'cue-halo kind-focus'/);
    const rule = /html\.futa04-information #board \.l-over \.focus \{[^}]*\}/.exec(cockpit)![0];
    expect(rule).toMatch(/stroke:var\(--cue-rim-grow,/);
    expect(rule).toMatch(/stroke-dasharray:none/);
    expect(rule).toMatch(/stroke-linejoin:round/);
    // It has to stay the clearest mark on the board for someone playing by keys.
    expect(Number(/stroke-width:([\d.]+)/.exec(rule)![1])).toBeGreaterThanOrEqual(1.5);
    expect(rule).toMatch(/stroke-opacity:1/);
  });
});

describe('the small lights that live on the board (a glint on gold, a mote on lava)', () => {
  it('are soft points of light: bright in the middle, gone at the edge, never an outline', () => {
    for (const mote of ['ember', 'glint'] as const) {
      const stops = CUE_MOTES[mote];
      expect(stops[0]!.offset).toBe(0);
      expect(stops[0]!.opacity).toBeGreaterThanOrEqual(0.9);
      expect(stops.at(-1)!.offset).toBe(1);
      expect(stops.at(-1)!.opacity).toBe(0);
      for (let i = 1; i < stops.length; i++) expect(stops[i]!.opacity).toBeLessThan(stops[i - 1]!.opacity);
    }
    const bubble = /\.amb-bubble \{[^}]*\}/.exec(style)![0];
    expect(bubble).toMatch(/fill: var\(--cue-mote-ember,/);
    expect(bubble).toMatch(/stroke: none/);
    const star = /\.amb-glint \{[^}]*\}/.exec(style)![0];
    expect(star).toMatch(/fill: var\(--cue-mote-glint,/);
  });
  it('the mote keeps the colour of the fire it rises from', () => {
    expect(CUE_MOTES.ember.every((stop) => stop.colour === 'var(--m-fireTip, #ffb08a)')).toBe(true);
  });
  it('the glint is a fine four-point star, slimmer than the old one', () => {
    const d = glint(10, 10, 6);
    expect(d.startsWith('M10.00,4.00')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect((d.match(/L/g) ?? []).length).toBe(7);
    // The waist sits at 15% of the reach (it was 28%).
    expect(d).toContain('L10.90,9.10');
    expect(board).toMatch(/d: glint\([^\n]*class: 'amb-glint'/);
  });
  it('they still move by scale and opacity only', () => {
    for (const name of ['amb-glint', 'amb-bubble']) {
      const at = style.indexOf(`@keyframes ${name} {`);
      const frames = style.slice(at, style.indexOf('\n}\n', at));
      expect(frames).not.toMatch(/stroke|fill|filter|r:/);
    }
  });
});
