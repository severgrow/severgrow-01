// THE PACT KEY AND ITS WINDOW (owner, 2026-12-19, over a picture of the plates hanging over the
// board: "this doesn't look elegant, covers the board etc. Make the pacts menu be a dark glass window
// that opens at the bulb icon while being lit different colors for different statuses. Exchange bulb
// with pact logo too, etc etc no more icons in the game").
//
// So in a PACT match nothing of PACT sits on the board. The cockpit's bulb key becomes the PACT key:
// the word and one small lamp, lit by your own pact (look.ts `keyLight`). Pressed, it opens the
// game's dark glass reading window where Match Intel opens (player/reading-box.ts): your pact, the
// three theirs can be, and CALL. No pictures in it: words, the pacts' own nameplates and light.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '');
const css = strip(readFileSync(new URL('../src/pact-mode/pact-mode.css', import.meta.url), 'utf8'));
const glass = strip(readFileSync(new URL('../src/player/glass-surface.css', import.meta.url), 'utf8'));
const mode = readFileSync(new URL('../src/pact-mode/mode.ts', import.meta.url), 'utf8');
const rulesOf = (sheet: string) => [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
  selectors: m[1]!.split(/,(?![^(]*\))/).map((s) => s.trim().replace(/\s+/g, ' ')),
  body: m[2]!,
}));
const rules = rulesOf(css);
const decl = (selector: string, from = rules): string => from.filter((r) => r.selectors.includes(selector)).map((r) => r.body).join('\n');
const prop = (body: string, name: string): string | null => {
  const all = [...body.matchAll(new RegExp(`(?:^|[;\\s])${name.replace(/[-]/g, '\\-')}\\s*:\\s*([^;]+);`, 'g'))];
  return all.length ? all[all.length - 1]![1]!.trim() : null;
};
/** One spelling for a value: no space after a comma, a decimal without its leading zero. */
const norm = (v: string | null) => (v ?? '').replace(/\s*,\s*/g, ',').replace(/\s+/g, ' ').replace(/(^|[\s,(])0\./g, '$1.');

const LIGHTS = ['off', 'live', 'gold', 'kept', 'lost'] as const;
const KEY = '#futa04-help-button';

describe('the PACT window: the game\'s dark glass, where Match Intel opens', () => {
  const win = decl('#pact-window');
  const intel = rulesOf(glass).filter((r) => r.selectors.includes("#futasaku-glass[data-mode='intel']")).map((r) => r.body).join('\n');

  it('is the same glass as Match Intel: the same shade, blur, corner and shadow', () => {
    for (const p of ['background', 'backdrop-filter', 'box-shadow']) expect(norm(prop(win, p)), p).toBe(norm(prop(intel, p)));
    expect(prop(win, '-webkit-backdrop-filter')).toBe(prop(win, 'backdrop-filter'));
    expect(prop(win, 'border-radius')).toBe('15px');
  });

  it('is on the game\'s ONE GLASS list, so it takes the same blur Match Intel does on the phone', () => {
    // 2026-12-19: the window reached Chrome with no blur (the minifier kept only the prefixed line;
    // web/tests/css-blur-order.test.ts); the shared rule names every sheet that wears the one glass.
    const polish = strip(readFileSync(new URL('../src/polish-075.css', import.meta.url), 'utf8'));
    const one = rulesOf(polish).find((r) => r.selectors.some((s) => s.includes('#futasaku-glass')) && /backdrop-filter: var\(--dark-glass-blur\) !important/.test(r.body));
    expect(one?.selectors.join(' ')).toContain('#pact-window');
  });

  it('has no frame: no border and no line drawn round it ("not too many frames or contours")', () => {
    expect(prop(win, 'border')).toMatch(/^(0|none)$/);
    expect(prop(win, 'box-shadow')).not.toMatch(/inset/);
    expect(prop(win, 'outline')).toBeNull();
  });

  it('sits above the match like Match Intel, below the menus', () => {
    expect(prop(win, 'position')).toBe('fixed');
    expect(prop(win, 'z-index')).toBe('35');
  });

  it('is placed by the one rule Match Intel uses', () => {
    expect(mode).toMatch(/import \{ readingBox \} from '\.\.\/player\/reading-box\.js'/);
    expect(readFileSync(new URL('../src/player/glass-surface.ts', import.meta.url), 'utf8')).toMatch(/readingBox\(/);
  });

  it('its pacts are rows of words with no frame round them; a chosen row only takes a tone', () => {
    expect(prop(decl('#pact-window .pact-row'), 'box-shadow')).toBe('none');
    expect(prop(decl("#pact-window button.pact-row[aria-checked='true']"), 'box-shadow')).toBe('none');
    expect(prop(decl("#pact-window button.pact-row[aria-checked='true']"), 'background')).toMatch(/^rgba\(242, 237, 228, \.\d+\)$/);
  });
});

describe('the PACT key: the word and one lamp, lit by your pact', () => {
  it('hides the bulb and shows the word PACT under its lamp', () => {
    expect(mode).toMatch(/<i class="pf-lamp"><\/i><b class="pf-word">PACT<\/b>/);
    expect(readFileSync(new URL('../src/player/help.css', import.meta.url), 'utf8')).toMatch(/#futa04-help-button > \.i\[hidden\] \{ display: none !important; \}/);
  });

  it('has one colour per light, each its own, and the off lamp casts no glow', () => {
    const colours = LIGHTS.map((l) => prop(decl(`${KEY}[data-pact='${l}']`), '--pf-lamp'));
    for (const [i, c] of colours.entries()) expect(c, LIGHTS[i]).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set(colours).size).toBe(LIGHTS.length);
    expect(prop(decl(`${KEY}[data-pact='off']`), '--pf-glow')).toBe('transparent');
  });

  it('gold is the PLAY key\'s own gold dot; green and red are the game\'s up and down', () => {
    const playKey = readFileSync(new URL('../src/pact-mode/pact-key.css', import.meta.url), 'utf8');
    expect(playKey).toContain(prop(decl(`${KEY}[data-pact='gold']`), '--pf-lamp')!);
    expect(prop(decl(`${KEY}[data-pact='kept']`), '--pf-lamp')).toBe('#b9e88a');
  });

  it('the window\'s title carries the same lamp in the same light', () => {
    for (const l of LIGHTS) {
      const r = rules.find((x) => x.selectors.includes(`${KEY}[data-pact='${l}']`));
      expect(r?.selectors, l).toContain(`#pact-window[data-pact='${l}']`);
    }
  });
});

describe('PACT in a match: nothing on the board, nothing at rest', () => {
  it('has no rail of plates over the board any more', () => {
    expect(css).not.toMatch(/#pact-rail|\.pact-top|#pact-pop/);
    expect(mode).not.toMatch(/pact-rail|pact-pop|data-seat-clear/);
  });

  it('nothing loops: every PACT animation finishes', () => {
    expect(css).not.toMatch(/\binfinite\b/);
    expect(mode).not.toMatch(/iterations:\s*Infinity/);
  });

  it('draws no pictures in the window or on the key (owner: "no more icons in the game")', () => {
    // the in-match parts build no leaf and no seal: those stay with the pick and the reveal
    const inMatch = mode.slice(mode.indexOf('// ---------- THE KEY'), mode.indexOf('// ---------- the REVEAL'));
    expect(inMatch.length).toBeGreaterThan(1000);
    expect(inMatch).not.toMatch(/leafSvg\(|SEAL_SVG|<svg/);
  });
});
