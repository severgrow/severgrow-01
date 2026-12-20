// THE CONTENT STUDIO ALWAYS WEARS THE GAME'S LATEST LOOK (the owner's standing ask: /content always
// renders the latest game look).
//
// A clip is painted on a canvas, and parts of that painter were hand-made copies of the game's own
// painters and styles. A copy stays behind when the game moves: the flat one-colour outline round a
// tile was replaced in the game by light (ui/tile-cue.ts, 2026-12-13) and stayed in every clip; the
// territory's edge was never in a clip at all, because the page lacked the name the game's rules
// are written for. These tests hold each of those parts to the game's own code or values, so a
// change in the game reaches a clip without anyone remembering the Studio.
//
// What the pictures really look like is checked in the browser (web/e2e/content-studio.ts,
// "THE GAME'S OWN LOOK").
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NO_OVERLAY } from '../src/ui/board.js';
import { S } from '../src/ui/geom.js';
import { CUE_HALO } from '../src/ui/tile-cue.js';
import { CUT_NUMBER_CSS } from '../src/ui/cut-number.js';
import { LED_INK } from '../src/player/light.js';
import { CELL_PITCH, UNLIT } from '../src/replay/led-plate.js';
import { materialsOf } from '../src/logic/materials.js';
import { FULL_LOOK } from '../src/ui/geom.js';
import { CUE_NAMES, CUE_OF_TONE, CUE_PX_PER_UNIT, CUE_REACH, cueFor, cueOverlay, cueStage, drawCue } from '../src/studio/cue.js';
import type { CueSprites } from '../src/studio/cue.js';
import { cutNumberLook } from '../src/studio/cut-look.js';
import { CARD_LIGHT, GAME_CARD_WIDTH, cardLightInks, paintCardLight } from '../src/studio/card-look.js';
import { styleSource } from './helpers/style-source.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string): string => readFileSync(resolve(here, path), 'utf8');
const painter = read('../src/studio/render.ts');
const capture = read('../src/studio/capture.ts');
const cue = read('../src/studio/cue.ts');
const studioCss = read('../src/studio/studio.css');
/** A stylesheet with its comments taken out and its white space made single. */
const tidy = (css: string): string => css.replace(/\/\*[^]*?\*\//g, '').replace(/\s+/g, ' ');
/** The declarations of the first rule whose selector ends with `selector`. */
const ruleOf = (css: string, selector: string): string => {
  const at = tidy(css).indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  const text = tidy(css).slice(at + selector.length + 2);
  return text.slice(0, text.indexOf('}')).trim();
};
/** One declaration's value in a rule. */
const valueOf = (rule: string, name: string): string => new RegExp(`(?:^|; ?)${name}: ?([^;]+);`).exec(rule)?.[1]?.trim() ?? '';

describe('1. the light on a tile a clip points at is the game\'s tile cue', () => {
  it('is drawn by the game\'s board, from the game\'s own overlay, and photographed', () => {
    // every cue is one of the board's own overlay fields, and nothing else is asked of it
    const blank = JSON.stringify({ ...NO_OVERLAY });
    for (const name of CUE_NAMES) {
      const overlay = cueOverlay(name, '1,-1');
      const set = Object.entries(overlay).filter(([field, value]) => JSON.stringify(value) !== JSON.stringify((NO_OVERLAY as Record<string, unknown>)[field])).map(([field]) => field).sort();
      if (name === 'doomed') expect(overlay.cutKeys).toEqual(['1,-1']);
      else if (name.endsWith('-point')) expect(overlay.focusKey).toBe('1,-1');
      else expect(overlay.selectedHex).toBe('1,-1');
      expect(set, name).toEqual(name === 'doomed' ? ['cutKeys'] : name.endsWith('-point') ? ['focusKey'] : ['selectedHex', 'selectedKind']);
    }
    expect(JSON.stringify({ ...NO_OVERLAY })).toBe(blank);
    // the board's own names for a move: a Bloom, your own tile made stronger, a tile taken
    expect(cueOverlay('chosen-bloom', 'k').selectedKind).toBe('bloom');
    expect(cueOverlay('chosen-yours', 'k').selectedKind).toBe('strengthen');
    expect(cueOverlay('chosen-take', 'k').selectedKind).toBe('replace');
    // the game's board draws it (the same view a match is drawn by), and the tile is photographed
    expect(capture).toContain('const made = await shootCues(svg, (overlay) => view.render(homesOnly, overlay), first.board, mineStill);');
    expect(capture).toContain('mark(cueOverlay(name, at.key));');
    expect(capture).toContain('const shot = await rasterizeSvg(svg, side);');
    // under the game's own styles for a cue, which only reach a board named as the game names it
    expect(read('../src/player/smart-cockpit-2.css')).toContain('html.futa04-information #board .l-over .cue-halo');
    // nothing of a cue is built or coloured in the Studio
    expect(cue).not.toMatch(/createElementNS|Gradient|strokeStyle|fillStyle|#[0-9a-f]{6}\b/i);
  });

  it('one chosen tile has the halo; several tiles, or a move not played, are the game\'s preview', () => {
    expect(cueFor('cyan', 1)).toBe('chosen-bloom');
    expect(cueFor('cyan', 3)).toBe('shown-bloom');
    expect(cueFor('cyan', 1, true)).toBe('shown-bloom');
    expect(cueFor('amber', 1)).toBe('chosen-point');
    expect(cueFor('green', 1)).toBe('chosen-yours');
    expect(cueFor('red', 2)).toBe('shown-take');
    // the halo is for ONE tile (ui/tile-cue.ts): a preview is the same photograph with the halo left out
    expect(cueStage('chosen-bloom')).toBe('shoot-cue');
    expect(cueStage('shown-bloom')).toBe('shoot-cue shoot-cue-plain');
    expect(cueStage('doomed')).toBe('shoot-cue');
    expect(capture).toContain("'#studio-capture.shoot-cue-plain svg .l-over .cue-halo { display: none !important; }'");
    // every tone a script may name has a mark, and the two a clip sets side by side differ
    for (const tone of Object.keys(LED_INK)) expect(CUE_OF_TONE[tone as keyof typeof CUE_OF_TONE], tone).toBeTruthy();
    expect(CUE_OF_TONE.amber).not.toBe(CUE_OF_TONE.cyan);
  });

  it('the photograph is wide enough for the game\'s widest halo, and sharp enough for a frame', () => {
    const widest = Math.max(...CUE_HALO.map((step) => step.width));
    expect(CUE_REACH).toBeGreaterThan(S - 3 + widest / 2);
    expect(CUE_REACH).toBeLessThan(S * 1.5);
    // a frame shows the board about three pixels to the unit, a close-up about four
    expect(CUE_PX_PER_UNIT).toBeGreaterThanOrEqual(5);
    // the game's reach and halo are read, never typed in
    expect(cue).toContain('export const CUE_REACH = (S - 3 + Math.max(...CUE_HALO.map((step) => step.width)) / 2) * 1.125;');
  });

  it('is stamped on the tile at the tile\'s own size', () => {
    const calls: number[][] = [];
    const g = { drawImage: (_: unknown, ...at: number[]) => calls.push(at) } as unknown as CanvasRenderingContext2D;
    const sprite = { width: 400 } as HTMLCanvasElement;
    const cues: CueSprites = { r: 160, of: { doomed: sprite } };
    drawCue(g, cues, 'doomed', { cx: 500, cy: 300, r: 80 });
    // a tile half the photographed size: the photograph at half size, the tile in its middle
    expect(calls).toEqual([[400, 200, 200, 200]]);
    drawCue(g, cues, 'chosen-bloom', { cx: 500, cy: 300, r: 80 });
    drawCue(g, null, 'doomed', { cx: 500, cy: 300, r: 80 });
    expect(calls).toHaveLength(1);
  });

  it('no flat or dashed line is drawn round a tile any more', () => {
    const board = painter.slice(painter.indexOf('const drawBoard = '), painter.indexOf('// ---- the hand'));
    expect(board).toContain("drawCue(g, shots.cues, 'doomed', hex);");
    expect(board).toContain('const cue = cueFor(o.tone, o.keys.length, !!o.dashed);');
    expect(board).toContain('if (hex) drawCue(g, shots.cues, cue, hex);');
    expect(board).not.toMatch(/setLineDash|lineDashOffset/);
    expect(painter).not.toContain('TONE_STROKE');
    // the red ring of a tile about to go was this colour, with a glow
    expect(board).not.toContain("g.strokeStyle = '#ea4430'");
  });

  it('a card the clip points at is lit in the display\'s own glow, read from the game', () => {
    expect(painter).toContain("export const toneLight = (tone: Tone): string => LED_INK[tone].glow.replace(/^rgba\\(([^)]+),[^,)]+\\)$/, 'rgb($1)');");
    // the game's glow for each tone is a colour that formula can read
    for (const ink of Object.values(LED_INK)) expect(ink.glow).toMatch(/^rgba\(\d+,\d+,\d+,[.\d]+\)$/);
    expect(painter).toContain('g.strokeStyle = toneLight(lit.tone);');
    expect(painter).toContain("g.strokeStyle = toneLight('cyan');");
  });
});

describe('2. the photographed board is named and styled as the game\'s board', () => {
  it('the page carries the name the game\'s board rules are written for, and the cockpit\'s own sheet', () => {
    // the game: player/information.ts writes the name, player/smart-cockpit.ts loads the sheet
    expect(read('../src/player/information.ts')).toContain("root.classList.add('futa04-information');");
    expect(read('../src/player/smart-cockpit.ts')).toContain("import cockpitCssAfterAlarm from './smart-cockpit-2.css?inline';");
    expect(capture).toContain("document.documentElement.classList.add('v075', 'futa04-information', 'test-typography-v2');");
    expect(capture).toContain("import gameBoardCss from '../player/smart-cockpit-2.css?inline';");
    expect(capture).toContain('game.textContent = gameBoardCss;');
  });

  it('so the territory has its recessed edge, as in the game', () => {
    // the two rules that draw it both need the name; without it the edge had no stroke at all
    const polish = read('../src/polish-075.css');
    expect(polish).toContain('html.v075.futa04-information #board .l-territory-contour .territory-contour:is(.p0,.p1) {');
    expect(read('../src/player/smart-cockpit-2.css')).toContain('html.futa04-information #board .l-territory-contour .territory-contour {');
    expect(read('../src/ui/board.ts')).toContain("class: `territory-contour p${owner}`, fill: 'none'");
  });

  it('every rule of that sheet names one of the game\'s ids, so it reaches the board and never the Studio\'s page', () => {
    const sheet = tidy(read('../src/player/smart-cockpit-2.css'));
    const selectors: string[] = [];
    let depth = 0;
    let text = '';
    for (const ch of sheet) {
      if (ch === '{') {
        if (depth === 0 && !text.trim().startsWith('@')) selectors.push(text.trim());
        depth++;
        text = '';
      } else if (ch === '}') {
        depth--;
        text = '';
      } else text += ch;
    }
    expect(selectors.length).toBeGreaterThan(100);
    // (inside @media and @keyframes the same holds: a block opened by an @-rule is read one level in)
    for (const selector of selectors) for (const one of selector.split(/,(?![^(]*\))/)) expect(one, one).toMatch(/#[a-z]/);
    // and the Studio's page uses none of the game's ids but the photographed board's
    const ids = new Set<string>();
    for (const file of ['main.ts', 'capture.ts', 'reel.ts', 'grid-preview.ts', 'controls.ts', 'format-cards.ts', 'page-sound.ts']) for (const m of read(`../src/studio/${file}`).matchAll(/\bid(?: =|:) '([a-z0-9-]+)'/g)) ids.add(m[1]!);
    for (const m of read('../content/index.html').matchAll(/\bid="([a-z0-9-]+)"/g)) ids.add(m[1]!);
    for (const id of ids) if (id !== 'board') expect(sheet.includes(`#${id} `) || sheet.includes(`#${id}.`) || sheet.includes(`#${id}:`), id).toBe(false);
  });

  it('wears the theme and the materials the game names on its page', () => {
    // the game: app/look.ts
    const look = read('../src/app/look.ts');
    expect(look).toContain('root.dataset.theme = t.id;');
    expect(look).toContain('for (const k of MATERIAL_TOKENS) root.style.setProperty(`--m-${k}`, mat.colors[k]);');
    expect(look).toContain("root.style.setProperty('--m-rim', String(lk.rim));");
    expect(capture).toContain('const theme = THEMES.soil;');
    expect(capture).toContain('document.documentElement.dataset.theme = theme.id;');
    expect(capture).not.toContain("dataset.theme = 'ink'");
    expect(capture).toContain('for (const k of MATERIAL_TOKENS) document.documentElement.style.setProperty(`--m-${k}`, materialsOf(theme.id).colors[k]);');
    expect(capture).toContain("document.documentElement.style.setProperty('--m-rim', String(FULL_LOOK.rim));");
  });
});

describe('3. cards sit under the game\'s one lamp', () => {
  const light = read('../src/ui/card-light.css');
  const seat = ruleOf(light, 'html.v075 .hand .card.lifted');
  const far = ruleOf(light, 'html.v075 .hand .card-light::before');
  const tokens = ruleOf(light, 'html.v075 .card');

  it('the format picker\'s cards wear the game\'s own declarations, word for word', () => {
    const face = ruleOf(studioCss, '.studio .st-card-face');
    expect(valueOf(seat, 'box-shadow')).toMatch(/^inset 0 1px 0 var\(--cl-rim\), inset 0 -1\.5px 0 var\(--cl-lip\), 0 4px 7px -3px /);
    expect(valueOf(face, 'box-shadow')).toBe(valueOf(seat, 'box-shadow'));
    expect(valueOf(face, '--cl-rim')).toBe(valueOf(tokens, '--cl-rim'));
    expect(valueOf(face, '--cl-lip')).toBe(valueOf(tokens, '--cl-lip'));
    // the chosen card is lifted: the same seat, the game's far shadow for a card that high, and its glow
    const chosen = ruleOf(studioCss, '.studio .st-hand .st-card-key.on .st-card-face');
    expect(valueOf(chosen, 'box-shadow').startsWith(`${valueOf(seat, 'box-shadow')}, ${valueOf(far, 'box-shadow')}, `)).toBe(true);
    // (its lift, studio.css: the chosen card rises 16px)
    expect(valueOf(chosen, '--cl-h')).toBe('16px');
    expect(studioCss).toContain('translate: 0 calc(var(--fan) * var(--fan) * .7px - 16px);');
  });

  it('nothing on a Studio card is lit from the top-left any more', () => {
    const cards = studioCss.slice(studioCss.indexOf('.studio .st-card-face'), studioCss.indexOf('/* ---------- switches'));
    // (a light on the left edge, a shade on the right edge, a shadow thrown to the right)
    expect(cards).not.toMatch(/inset -?1px 1px|inset -1px|[, ]\dpx \d+px \d+px -\d+px #000[cd]/);
    for (const shadow of cards.match(/box-shadow:[^;]+;/g) ?? []) for (const part of shadow.replace('box-shadow:', '').split(/,(?![^(]*\))/)) {
      const x = /^\s*(?:inset )?(-?[\d.]+)(?:px)?\s/.exec(part)?.[1];
      if (x !== undefined) expect(Number(x), part).toBe(0);
    }
  });

  it('a clip\'s cards are painted with the same two hairlines, from the game\'s materials', () => {
    // the two numbers a stylesheet holds, held to it
    expect(valueOf(tokens, '--cl-rim')).toContain(`calc(var(--m-rim, .3) * ${CARD_LIGHT.rim.share * 100}%)`);
    expect(valueOf(tokens, '--cl-lip')).toContain(`calc(var(--m-rim, .3) * ${CARD_LIGHT.lip.share * 100}%)`);
    expect(valueOf(seat, 'box-shadow')).toContain(`inset 0 ${CARD_LIGHT.rim.px}px 0 var(--cl-rim)`);
    expect(valueOf(seat, 'box-shadow')).toContain(`inset 0 -${CARD_LIGHT.lip.px}px 0 var(--cl-lip)`);
    // the rim light's colour and strength are the game's own
    const rgb = [1, 3, 5].map((i) => parseInt(materialsOf('soil').colors.rimLight.slice(i, i + 2), 16)).join(',');
    expect(cardLightInks().rim).toBe(`rgba(${rgb},${(FULL_LOOK.rim * CARD_LIGHT.rim.share).toFixed(3)})`);
    expect(cardLightInks().lip).toBe(`rgba(0,0,0,${(FULL_LOOK.rim * CARD_LIGHT.lip.share).toFixed(3)})`);
    // the game's hand card on a phone (style.css)
    const cw = /--cw: clamp\((\d+)px, ([\d.]+)vw, (\d+)px\);/.exec(styleSource())!;
    expect(GAME_CARD_WIDTH).toBeCloseTo((Number(cw[2]) / 100) * 390, 5);
    expect(GAME_CARD_WIDTH).toBeGreaterThanOrEqual(Number(cw[1]));
    expect(GAME_CARD_WIDTH).toBeLessThanOrEqual(Number(cw[3]));
    // light on the top edge, shade on the bottom edge: the card less itself moved down, then up
    const fills: { ink: string; shift: number }[] = [];
    let ys: number[] = [];
    const g = {
      save: () => undefined, restore: () => undefined, clip: () => undefined, closePath: () => undefined, arcTo: () => undefined,
      beginPath: () => { ys = []; },
      moveTo: (_x: number, y: number) => ys.push(y),
      fillStyle: '',
      fill(rule: string) { expect(rule).toBe('evenodd'); fills.push({ ink: this.fillStyle, shift: ys[1]! - ys[0]! }); },
    };
    paintCardLight(g as unknown as CanvasRenderingContext2D, GAME_CARD_WIDTH * 3, 220, 9);
    expect(fills).toEqual([{ ink: cardLightInks().rim, shift: 3 * CARD_LIGHT.rim.px }, { ink: cardLightInks().lip, shift: -3 * CARD_LIGHT.lip.px }]);
    const hand = painter.slice(painter.indexOf('const drawHand = '), painter.indexOf('// ---- the instrument layer'));
    expect(hand.match(/paintCardLight\(g, w, h, w \* 0\.06\);/g)).toHaveLength(2);
  });
});

describe('4. the display on a clip', () => {
  it('lays its unlit cells on the game\'s own grid, in the game\'s own unlit dot', () => {
    // the game's display: player/smart-cockpit.css; its canvas painter: replay/led-plate.ts
    const cockpit = tidy(read('../src/player/smart-cockpit.css'));
    expect(cockpit).toContain(`background-size:${CELL_PITCH.x}px ${CELL_PITCH.y}px;`);
    expect(cockpit).toContain(`radial-gradient(circle,${UNLIT} ${String(CELL_PITCH.r).replace(/^0/, '')}px,`);
    const plate = painter.slice(painter.indexOf('const plateSprite'), painter.indexOf('/** The LED scale at which'));
    expect(plate).toContain('g.fillStyle = UNLIT;');
    expect(plate).toContain('const px = CELL_PITCH.x * cell;');
    expect(plate).toContain('const py = CELL_PITCH.y * cell;');
    expect(plate).toContain('CELL_PITCH.r * cell, 0, Math.PI * 2);');
    expect(plate).not.toMatch(/166,128,78|2\.3 \*|3\.1 \*|0\.62 \*/);
    // and the glass is the game's glass
    expect(read('../src/replay/led-plate.ts')).toContain("g.fillStyle = '#090c0b';");
    expect(plate).toContain("g.fillStyle = '#090c0b';");
  });
});

describe('5. a Bomb in a clip is painted by the game\'s strike painter', () => {
  it('calls the painter the game\'s replay videos use, and keeps no copy of it', () => {
    expect(painter).toContain("import { paintStrike } from '../replay/strike.js';");
    const board = painter.slice(painter.indexOf('const drawBoard = '), painter.indexOf('// ---- the hand'));
    expect(board).toContain("paintStrike(g, { hex: S * shots.unit * space.k, cells }, { target: s.target, area: s.area, cards: s.cards }, (t - s.at) / s.ms, art.cards.fruit ?? null, hexCorner);");
    // the burst's colours, the card's size and its shadow are the game's alone
    expect(painter).not.toMatch(/strikeLook|STRIKE_ART_ASPECT|255,236,196|255,168,82|222,58,40|255,120,72/);
    // the size it is given is the game's hex, in this picture's pixels
    expect(capture).toContain('unit: k,');
    expect(capture).toContain('const k = pxWidth / box.width;');
    expect(S).toBe(30);
  });
});

describe('6. the count over a cut', () => {
  it('is spaced and edged by the game\'s own rule for the number over a cut', () => {
    const look = cutNumberLook(CUT_NUMBER_CSS);
    // what the game's rule says today (ui/cut-number.ts); the Studio reads it, whatever it becomes
    expect(look.tracking).toBe(0.04);
    expect(look.edges).toEqual([{ dx: 0, dy: 1, blur: 0, ink: 'rgba(12, 13, 14, .72)' }, { dx: 0, dy: 0, blur: 6, ink: 'rgba(12, 13, 14, .55)' }]);
    const changed = cutNumberLook(CUT_NUMBER_CSS.replace('letter-spacing: .04em', 'letter-spacing: .1em').replace('0 0 6px rgba(12, 13, 14, .55)', '1px 2px 3px #000'));
    expect(changed.tracking).toBe(0.1);
    expect(changed.edges[1]).toEqual({ dx: 1, dy: 2, blur: 3, ink: '#000' });
    // a rule it cannot read is an error, never a silent default
    expect(() => cutNumberLook('#cut-float .float { color: red; }')).toThrow();
    expect(painter).toContain('const CUT_NUMBER = cutNumberLook(CUT_NUMBER_CSS);');
    const counts = painter.slice(painter.indexOf("  // THE COUNT, in the game's own form"), painter.indexOf('// ---- the hand'));
    expect(counts).toContain('letterSpacing = `${CUT_NUMBER.tracking}em`;');
    expect(counts).toContain('for (const edge of CUT_NUMBER.edges) {');
    // no edge of its own but the one crisp line its two inks need
    expect(counts.match(/shadowColor = /g)).toEqual(['shadowColor = ']);
    expect(counts).not.toMatch(/rgba\(12,13,14/);
  });
});

describe('7. the turn rim at rest', () => {
  it('is as quiet as the game\'s styles say, read from the photographed board', () => {
    expect(capture).toContain('rim = { glow, line, rest: rimRest(svg) };');
    expect(capture).toContain("const read = (): { line: number; glow: number } => ({ line: part('.planet-turn-rim') * part('.planet-turn-line'), glow: part('.planet-turn-glow') });");
    expect(capture).toContain('return node ? Number(getComputedStyle(node).opacity) : 1;');
    expect(painter).toContain('g.globalAlpha = alpha * lerp(shots.rim.rest.glow, 1, light);');
    expect(painter).toContain('g.globalAlpha = alpha * lerp(shots.rim.rest.line, 1, light);');
    // no copy of the numbers is left in the painter
    expect(painter).not.toMatch(/RIM_REST|0\.0286|\.0286/);
  });
});

describe('9. the Studio\'s keys', () => {
  it('are lit by the game\'s light kit, by name', () => {
    const kit = read('../src/ui/light-kit.css');
    const polish = read('../src/polish-075.css');
    for (const name of ['--lk-raise-1', '--lk-pressed']) expect(kit).toContain(`${name}:`);
    for (const name of ['--matte-key', '--matte-key-shadow', '--matte-key-line']) expect(polish).toContain(`${name}:`);
    expect(studioCss).toMatch(/--st-key: var\(--matte-key, /);
    expect(studioCss).toMatch(/--st-key-shadow: var\(--lk-raise-1, /);
    expect(studioCss).toContain('--st-key-shadow-full: var(--matte-key-shadow, var(--st-key-shadow));');
    expect(studioCss).toMatch(/--st-pressed: var\(--lk-pressed, /);
    expect(studioCss).toMatch(/--st-line: var\(--matte-key-line, /);
    // the key that makes something is the game's suggested key: a full key's seat, and the amber glow
    expect(tidy(polish)).toContain('box-shadow: var(--matte-key-shadow), 0 0 15px color-mix(in srgb, var(--turn-rim-ink,#f5d8a4) 24%, transparent) !important;');
    expect(studioCss).toContain('--st-glow: 0 0 15px color-mix(in srgb, var(--turn-rim-ink, #f5d8a4) 24%, transparent);');
    expect(studioCss).toContain('box-shadow: var(--st-key-shadow-full), var(--st-glow) !important;');
  });
});
