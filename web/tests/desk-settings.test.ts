// SETTINGS FOR A COMPUTER (Steam pass D4, 2026-12-16; docs/look/DESKTOP-STEAM.md). With a mouse and a
// keyboard the sheet showed two things a computer cannot use (Vibration, and the PHONE group's Hand
// side) and nothing a computer wants. Now: the phone-only rows hide there, and a DISPLAY group offers
// Full screen (the header key's own logic) and KEYS, a small sheet listing every key the game answers,
// in the same key caps as the pause menu's legend. A phone sees exactly what it saw before.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEYS_SHEET, SETTINGS } from '../../src/strings';
import { PLAY_KEYS } from '../src/app/play-keys';
import { keyCapsHtml, mountDeskSettings } from '../src/app/desk-settings';
import { listenerBag, makeEl, type FakeEl } from './helpers/fake-dom';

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
  // The Settings sheet's parts the module touches, and a page that can (or cannot) go full screen.
  const sheet = (o: { canFull?: boolean; full?: boolean; bulb?: boolean } = {}) => {
    const part = (tag: string, id: string) => { const el = makeEl(tag); el.id = id; return el; };
    const row = part('label', 'fullscreen-row'); row.hidden = true;
    const input = part('input', 'set-fullscreen') as FakeEl & { checked: boolean };
    input.checked = false;
    const parts = [row, input, part('h2', 'keys-title'), part('p', 'keys-hint'), part('div', 'keys-list'), part('button', 'settings-keys')];
    const asked: string[] = [];
    const doc = listenerBag();
    const page = {
      ...doc,
      fullscreenElement: (o.full ? {} : null) as object | null,
      getElementById: (id: string) => parts.find((p) => p.id === id) ?? null,
      documentElement: (o.canFull ?? true)
        ? { requestFullscreen: (options: unknown) => { asked.push(`enter ${JSON.stringify(options)}`); return Promise.resolve(); } }
        : {},
      exitFullscreen: () => { asked.push('exit'); return Promise.resolve(); },
    };
    vi.stubGlobal('document', page);
    const opened: string[] = [];
    mountDeskSettings({ sheet: (id) => { opened.push(id); }, bulb: o.bulb ?? false });
    const by = (id: string) => parts.find((p) => p.id === id)! as FakeEl & { innerHTML: string };
    return { page, doc, row, input, asked, opened, by };
  };
  afterEach(() => { vi.unstubAllGlobals(); });

  it('drives the switch from the real full-screen state and the header key\'s own logic', () => {
    // it starts where the window really is (each sheet() is a fresh page; the last one is current)
    expect(sheet({ full: true }).input.checked).toBe(true);
    const s = sheet();
    // shown where the page can go full screen
    expect(s.row.hidden).toBe(false);
    expect(s.input.checked).toBe(false);
    // the switch asks the window (the header key's own request); it does not set itself
    s.input.fire('change');
    expect(s.asked).toEqual(['enter {"navigationUI":"hide"}']);
    expect(s.input.checked).toBe(false);
    // …it follows the window: F, the header key and the browser's own Esc all arrive this way
    s.page.fullscreenElement = {};
    s.doc.fire('fullscreenchange');
    expect(s.input.checked).toBe(true);
    s.input.fire('change');
    expect(s.asked).toEqual(['enter {"navigationUI":"hide"}', 'exit']);
    s.page.fullscreenElement = null;
    s.doc.fire('fullscreenchange');
    expect(s.input.checked).toBe(false);
    // a refused request leaves the switch where the window really is, not where it was flipped
    s.input.checked = true;
    s.doc.fire('fullscreenerror');
    expect(s.input.checked).toBe(false);
    // two listeners on the document, one on the switch, nothing else
    expect(s.doc.heard.map((h) => h.name).sort()).toEqual(['fullscreenchange', 'fullscreenerror']);
    expect(s.input.heard.map((h) => h.name)).toEqual(['change']);
    expect(source).not.toMatch(/setInterval|MutationObserver/);
    expect(read('../src/main.ts')).toMatch(/mountDeskSettings\(\{/);
  });

  it('a page that cannot go full screen keeps the switch hidden and leaves F out of the keys', () => {
    const none = sheet({ canFull: false });
    expect(none.row.hidden).toBe(true);
    expect(none.doc.heard).toEqual([]);
    expect(none.input.heard).toEqual([]);
    const withF = sheet().by('keys-list').innerHTML, withoutF = none.by('keys-list').innerHTML;
    expect(withF).toContain('<kbd>F</kbd>');
    expect(withoutF).not.toContain('<kbd>F</kbd>');
    expect(withoutF.length).toBeLessThan(withF.length);
  });

  it('the Keys row opens its sheet over Settings, and the sheet lists every group', () => {
    const s = sheet();
    expect(s.opened).toEqual([]);
    s.by('settings-keys').fire('click');
    expect(s.opened).toEqual(['sheet-keys']);
    expect(s.by('keys-title').textContent).toBe(KEYS_SHEET.title);
    expect(s.by('keys-hint').textContent).toBe(KEYS_SHEET.hint);
    const list = s.by('keys-list').innerHTML;
    for (const g of KEYS_SHEET.groups) {
      expect(list).toContain(`<h3>${g.heading}</h3>`);
      for (const k of g.keys) expect(list, k.does).toContain(`<dt>${keyCapsHtml(k)}</dt>`);
    }
  });

  it('names only the keys the cockpit really has: no Match intel beside the bulb, and Sort in both', () => {
    const classic = sheet().by('keys-list').innerHTML, bulb = sheet({ bulb: true }).by('keys-list').innerHTML;
    expect(classic).toContain('Sort your hand');
    expect(classic).toContain('Match intel');
    expect(classic).not.toContain('Show me a move');
    expect(bulb).toContain('Sort your hand'); // (owner, 2027-01-01: the sorting key is back)
    expect(bulb).not.toMatch(/Match intel/);
    expect(bulb.match(/<kbd>I<\/kbd>/g)).toHaveLength(1);
    expect(bulb).toContain('Show me a move');
    // the pause menu's one-line list says the same
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/<p class="gm-keys"[^]*?<\/p>/)![0];
    expect(html).toMatch(/<span><kbd>S<\/kbd>sort/);
    expect(html).toMatch(/<span data-keys="bulb"><kbd>I<\/kbd>show me/);
  });
});
