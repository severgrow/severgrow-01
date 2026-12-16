// SETTINGS FOR A COMPUTER (Steam pass D4, 2026-12-16; docs/DESKTOP-STEAM.md). With a mouse and a
// keyboard the sheet showed two things a computer cannot use (Vibration, and the PHONE group's Hand
// side) and nothing a computer wants. Now: the phone-only rows hide there, and a DISPLAY group offers
// Full screen (the header key's own logic) and KEYS, a small sheet listing every key the game answers,
// in the same key caps as the pause menu's legend. A phone sees exactly what it saw before.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KEYS_SHEET, SETTINGS } from '../../src/strings';
import { PLAY_KEYS } from '../src/app/play-keys';
import { keyCapsHtml } from '../src/app/desk-settings';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const strip = (s: string) => s.replace(/\/\*[^]*?\*\//g, '');
const html = read('../index.html');
const css = strip(read('../src/app/desk-settings.css'));
const source = read('../src/app/desk-settings.ts');

describe('desk settings: words', () => {
  it('names the new group and its two rows', () => {
    expect(SETTINGS.displayHeading).toBe('Display');
    expect(SETTINGS.fullScreen).toBe('Full screen');
    expect(SETTINGS.keys).toBe('Keys');
    expect(SETTINGS.keysHint.length).toBeGreaterThan(3);
  });

  it('lists every key a match answers, and the keys that work everywhere', () => {
    const [match, everywhere] = KEYS_SHEET.groups;
    const caps = (g: { readonly keys: readonly { readonly caps: readonly string[] }[] } | undefined) => g!.keys.flatMap((k) => k.caps.map((c) => c.toUpperCase()));
    for (const { keys } of PLAY_KEYS) for (const key of keys) expect(caps(match)).toContain(key.toUpperCase());
    expect(match!.keys.find((k) => 'range' in k && k.range)?.caps).toEqual(['1', '9']);
    expect(caps(match)).toContain('ESC');
    expect(caps(match)).toContain('ENTER');
    expect(caps(everywhere)).toEqual(expect.arrayContaining(['ESC', 'F', 'ENTER', '↑', '↓']));
    // Every line says what the key does, in a few words.
    for (const g of KEYS_SHEET.groups) for (const k of g.keys) expect(k.does.length).toBeGreaterThan(2);
  });

  it('draws key caps: a range with a dash, alternatives side by side, the text escaped', () => {
    expect(keyCapsHtml({ caps: ['1', '9'], range: true })).toBe('<kbd>1</kbd>–<kbd>9</kbd>');
    expect(keyCapsHtml({ caps: ['U', 'Z'] })).toBe('<kbd>U</kbd><kbd>Z</kbd>');
    expect(keyCapsHtml({ caps: ['<'] })).toBe('<kbd>&lt;</kbd>');
  });
});

describe('desk settings: the sheet', () => {
  it('marks the phone-only rows: Vibration, and the PHONE group (player/thumb.ts)', () => {
    expect(html).toMatch(/<label class="row switch-row" id="vibration-row" data-phone-only>/);
    expect(read('../src/player/thumb.ts')).toMatch(/box\.setAttribute\('data-phone-only', ''\)/);
  });

  it('adds the DISPLAY group after Tutorial: a Full screen switch and a Keys row that opens its sheet', () => {
    const at = html.indexOf('id="settings-tutorial"');
    const display = html.indexOf('data-copy="displayHeading"');
    expect(at).toBeGreaterThan(0);
    expect(display).toBeGreaterThan(at);
    expect(html).toMatch(/<h3 data-copy="displayHeading" data-desk-only><\/h3>/);
    expect(html).toMatch(/<label class="row switch-row" id="fullscreen-row" data-desk-only hidden><span data-copy="fullScreen"><\/span><input type="checkbox" id="set-fullscreen" \/><\/label>/);
    expect(html).toMatch(/<button id="settings-keys" class="row settings-tutorial" type="button" aria-haspopup="dialog" data-desk-only>[^]*?data-copy="keys"[^]*?data-copy="keysHint"[^]*?›/);
    // Not a saved game setting: no data-setting, so the settings form never stores it.
    expect(html).not.toMatch(/id="set-fullscreen"[^>]*data-setting/);
  });

  it('gives the Keys sheet the Tutorial sheet\'s manners: Back closes it, a modal dialog, a title', () => {
    expect(html).toMatch(/<section id="sheet-keys" data-back-closes class="sheet" data-ix-surface role="dialog" aria-modal="true" aria-labelledby="keys-title" hidden>/);
    expect(html).toMatch(/<h2 id="keys-title"><\/h2>/);
    expect(html).toMatch(/id="keys-list"/);
  });

  it('shows each set of rows only to its own kind of device, with no :has()', () => {
    expect(css).toMatch(/@media \(hover: hover\) and \(pointer: fine\)\s*\{\s*#sheet-settings \[data-phone-only\]\s*\{\s*display: none;/);
    expect(css).toMatch(/@media \(hover: none\), \(pointer: coarse\), \(pointer: none\)\s*\{\s*#sheet-settings \[data-desk-only\]\s*\{\s*display: none;/);
    expect(css).not.toContain(':has(');
  });

  it('uses the denser settings glass and the pause legend\'s key caps', () => {
    expect(css).toMatch(/html\.futasaku-product #sheet-keys\s*\{[^}]*background: rgba\(8, 10, 10, 0?\.88\)/);
    expect(css).toMatch(/#sheet-keys kbd\s*\{/);
    expect(css).not.toMatch(/backdrop-filter/);
  });
});

describe('desk settings: wiring', () => {
  it('drives the switch from the real full-screen state and the header key\'s own logic', () => {
    expect(source).toMatch(/import \{ canFullscreen, toggleFullscreen \} from '\.\.\/logic\/app-window\.js'/);
    expect(source).toContain("'fullscreenchange'");
    expect(source).toContain('toggleFullscreen()');
    expect(source).toContain("hooks.sheet('sheet-keys')");
    expect(source).not.toMatch(/setInterval|MutationObserver/);
    expect(read('../src/main.ts')).toMatch(/mountDeskSettings\(\{/);
  });
});
