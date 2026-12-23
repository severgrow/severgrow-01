// THE PACT KEY AND THE STRIP. Owner, 2026-12-19, over a picture of the plates hanging over the board:
// "this doesn't look elegant, covers the board etc. Make the pacts menu be a dark glass window that
// opens at the bulb icon while being lit different colors for different statuses. Exchange bulb with
// pact logo too". Owner, 2026-12-23 (the fresher PACT): the pick moved into the match, "each with a
// picture and a few words".
//
// So nothing of PACT sits on the board. The cockpit's bulb key is the PACT key, lit by your own pact
// (look.ts `keyLight`; your power, since pact-2.0), and the strip stands in the game's dark glass between the board and the hand.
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

const LIGHTS = ['off', 'live', 'ready', 'spent', 'lost'] as const;
const KEY = '#futa04-help-button';

describe('the PACT strip: the game\'s dark glass', () => {
  const win = decl('#pact-window');
  const intel = rulesOf(glass).filter((r) => r.selectors.includes("#futasaku-glass[data-mode='intel']")).map((r) => r.body).join('\n');

  it('wears Match Intel\'s blur and corner', () => {
    expect(norm(prop(win, 'backdrop-filter'))).toBe(norm(prop(intel, 'backdrop-filter')));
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

  it('is placed by its own rule, clear of the board and the cards (web/tests/pact-strip.test.ts)', () => {
    expect(mode).toMatch(/import \{ stripBox \} from '\.\/strip-box\.js'/);
  });

  it('keeps the hand lit while it asks: the hand is what you decide from', () => {
    const lit = decl('html[data-pact-ask] #hand.hand.waiting .card');
    expect(prop(lit, 'opacity')).toBe('1 !important');
    expect(prop(lit, 'filter')).toBe('none !important');
  });

  it('has no card under 44 px to press, and its focus is a light, not a frame at rest', () => {
    expect(prop(decl('.ps-key.btn'), 'min-height')).toBe('44px');
    expect(prop(decl('.ps-close'), 'height')).toBe('44px');
    expect(prop(decl('button.ps-card:focus-visible'), 'box-shadow')).toMatch(/var\(--c-focus/);
  });
});

describe('the PACT key: the word and one lamp, lit by your power', () => {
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

  it('ready is the game\'s own green, and a spent power casts no light', () => {
    expect(prop(decl(`${KEY}[data-pact='ready']`), '--pf-lamp')).toBe('#b9e88a');
    expect(prop(decl(`${KEY}[data-pact='spent']`), '--pf-glow')).toBe('transparent');
  });

  it('the strip\'s line carries the same lamp in the same light', () => {
    for (const l of LIGHTS) {
      const r = rules.find((x) => x.selectors.includes(`${KEY}[data-pact='${l}']`));
      expect(r?.selectors, l).toContain(`.pact-strip[data-pact='${l}']`);
    }
  });
});

describe('PACT in a match: nothing on the board, nothing at rest', () => {
  it('has no rail of plates over the board any more', () => {
    expect(css).not.toMatch(/#pact-rail|\.pact-top|#pact-pop/);
    expect(mode).not.toMatch(/pact-rail|pact-pop|data-seat-clear/);
  });

  it('the tiles a power may go on are lit, never framed, and the light stands still', () => {
    const aim = rules.filter((r) => r.selectors.some((x) => x.startsWith('.pact-aim')));
    expect(aim.length).toBeGreaterThan(1);
    for (const r of aim) {
      expect(prop(r.body, 'stroke') ?? 'none').toBe('none');
      expect(r.body).not.toMatch(/animation|transition|filter/);
    }
  });

  it('nothing loops: every PACT animation finishes', () => {
    expect(css).not.toMatch(/\binfinite\b/);
    expect(mode).not.toMatch(/iterations:\s*Infinity/);
  });
});
