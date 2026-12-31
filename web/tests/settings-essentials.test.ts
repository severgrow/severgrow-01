// SETTINGS ARE ESSENTIALS ON THE FUTASAKU CHANNELS (owner, 2026-10-23: "settings is just
// essentials ... I want it to be minimal"). There the sheet is Sound (a fader since 2026-12-13),
// Vibration (only where the phone can vibrate), Reduce motion, Large text, Hand side and the Account
// group; every other option is a
// FIXED default, so a value saved before this change can never leave a player stuck on an option they
// can no longer reach. The classic line, which shares this page, keeps its own full Settings.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, ESSENTIAL_SETTINGS, SOUND_SINCE, parseSettings } from '../src/logic/settings.js';
import { mainSource } from './helpers/main-source.js';
import { styleSource } from './helpers/style-source.js';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const html = read('../index.html');
const sheet = html.slice(html.indexOf('<section id="sheet-settings"'), html.indexOf('</section>', html.indexOf('<section id="sheet-settings"')));
const style = styleSource();
const main = mainSource();

/** The sheet as the Futasaku channels show it: every top-level node marked data-only="classic" removed. */
const essentialSheet = (() => {
  const doc = sheet.split('\n');
  const out: string[] = [];
  let skipping: string | null = null;
  for (const line of doc) {
    if (skipping) { if (line.includes(skipping)) skipping = null; continue; }
    const open = /^\s*<(details|div|h3|p|label)\b[^>]*data-only="classic"/.exec(line);
    if (open) {
      const tag = open[1]!;
      // A node that opens and closes on its own line goes; a multi-line one goes to its closing line.
      if (!line.includes(`</${tag}>`)) skipping = `</${tag}>`;
      if (tag === 'div' && /online-link-block/.test(line)) skipping = '        </div>';
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
})();

describe('the Futasaku Settings sheet holds the essentials only', () => {
  // OWNER CHANGED THE RULE (2026-11-11): the guide is the "?" in the context key, for everyone, so
  // its Settings switch is gone.
  // OWNER CHANGED THE CONTROL (2026-12-13: "Sound and music should be faders in settings in style of
  // toggles"): Sound was the first of four switches here; it is a fader now, above the three left.
  it('it holds the Sound fader, and its own switches are Vibration, Reduce motion and Large text', () => {
    const keys = [...essentialSheet.matchAll(/data-setting="([a-zA-Z]+)"/g)].map((m) => m[1]);
    expect(keys).toEqual(['vibration', 'reduceMotion', 'largeText']);
    expect(essentialSheet).toContain('id="sound-fader-row"');
    expect(essentialSheet.indexOf('id="sound-fader-row"')).toBeLessThan(essentialSheet.indexOf('data-setting="vibration"'));
  });

  it('colours, music, the playing options, the folded groups, the link code and the Lab are classic-only', () => {
    for (const gone of ['palette-seg', 'data-setting="music"', 'confirm-seg', 'data-setting="autoSkip"', '<details',
      'settings-lab', 'online-link-make', 'online-storage-note', 'test-sound', 'restart-tutorial', 'data-volume']) {
      expect(essentialSheet, gone).not.toContain(gone);
    }
    // ...and the classic line still has every one of them.
    for (const kept of ['palette-seg', 'confirm-seg', 'settings-look', 'settings-help', 'settings-lab', 'online-link-block']) {
      expect(sheet, kept).toContain(kept);
    }
  });

  it('the product channels hide the classic nodes and the report key, and say so in one class', () => {
    expect(main).toMatch(/if \(IS_FUTA04\) document\.documentElement\.classList\.add\('settings-essentials'/);
    expect(style).toMatch(/html\.settings-essentials #sheet-settings \[data-only="classic"\],\s*html\.settings-essentials #settings-report \{\s*display: none !important;/);
  });

  it('the injected rows: Hand side only (no Thumb layout), no challenges switch, guidance always Full', () => {
    const thumb = read('../src/player/thumb.ts');
    expect(thumb).toMatch(/if \(IS_FUTA04\) \{[\s\S]{0,260}box\.append\(h3, handSide\)/);
    expect(thumb).toMatch(/thumb: IS_FUTA04 \|\| x\.thumb !== false/);
    expect(read('../src/player/guide.ts')).toMatch(/if \(IS_FUTA04\) return 'full';/);
    expect(read('../src/online/live/mount.ts')).not.toMatch(/mountSettingsSwitch\(/);
  });

  it('Vibration is hidden, not disabled, on a phone that cannot vibrate', () => {
    expect(sheet).toContain('id="vibration-row"');
    expect(main).toMatch(/\$\('vibration-row'\)\.hidden = IS_FUTA04 && vib\.disabled;/);
  });

  it('the account keeps its own group in Settings (sign-in, sign-out, delete, privacy)', () => {
    expect(read('../src/accounts/mount.ts')).toMatch(/el\('h3', '', ACCOUNT\.settingsTitle\)/);
  });
});

describe('every retired option is a fixed default on the Futasaku channels', () => {
  const saved = JSON.stringify({
    palette: 'ink', music: true, confirmPolicy: 'always', autoSkip: false, speed: 'fast', effects: 'high',
    materialDetail: 'low', topGlow: 'off', eyeCandy: false, placementList: true, weakSpots: true, weakPulse: false,
    sfxVolume: 10, musicVolume: 0, bloomHints: false,
    // ...and the ones a player still sets:
    sound: false, vibration: false, reduceMotion: true, largeText: true, handSort: 'suit', level: 4,
  });

  it('a value saved before the change falls back to the default', () => {
    const s = parseSettings(saved, false, true);
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof typeof DEFAULT_SETTINGS)[]) {
      if ((ESSENTIAL_SETTINGS as readonly string[]).includes(k)) continue;
      expect(s[k], k).toEqual(DEFAULT_SETTINGS[k]);
    }
  });

  it('the essentials and the level are kept', () => {
    // (the hand order is not one of them any more: owner, 2026-12-31, always by number)
    // OWNER (2026-12-02): "Sound on for players". The bare `sound: false` saved above is from before
    // the rework (the default of its day), so it is not kept; a choice made since is.
    // (the Sound fader's level is one of them since 2026-12-13: the saved 10 is kept)
    expect(parseSettings(saved, false, true)).toMatchObject({
      sound: true, sfxVolume: 10, vibration: false, reduceMotion: true, largeText: true, handSort: 'number', level: 4,
    });
    const since = JSON.stringify({ ...JSON.parse(saved), soundOn: false, soundChosenAt: SOUND_SINCE + 1 });
    expect(parseSettings(since, false, true).sound).toBe(false);
    expect(parseSettings(null, true, true).reduceMotion, 'nothing saved: the device decides').toBe(true);
  });

  it('the classic line keeps every saved option', () => {
    expect(parseSettings(saved)).toMatchObject({ palette: 'ink', confirmPolicy: 'always', autoSkip: false, speed: 'fast' });
  });

  it('the main page parses with essentialsOnly on the Futasaku channels', () => {
    expect(main).toMatch(/parseSettings\(store\.get\(SETTINGS_KEY\), systemReduce\(\), IS_FUTA04\)/);
  });

  it('the defaults are the ones the owner named', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      palette: 'soil', music: false, confirmPolicy: 'smart', autoSkip: true, speed: 'normal', effects: 'normal',
    });
  });
});

// OWNER (2026-11-15): "remove the Speed control instead — don't show a setting that doesn't stick."
// `speed` is not an essential, so the product channels throw the choice away on every reload
// (parseSettings above). The sheet must therefore offer no Speed row there — not the label, not the
// control, and no empty row where they were — while the classic line, where the choice IS saved,
// keeps it. This is the regression tripwire: it fails if the row is ever shown again on the product
// sheet while `speed` is still discarded.
describe('Speed is offered only where the choice is kept', () => {
  /** The row that holds both the label and the segmented control: they must leave together. */
  const speedRow = sheet.split('\n').find((line) => line.includes('id="speed-seg"')) ?? '';
  /** True the day `speed` becomes an essential: then showing the row is honest again. */
  const keptOnProduct = (ESSENTIAL_SETTINGS as readonly string[]).includes('speed');

  it('the product sheet shows no Speed row while the choice would be thrown away', () => {
    if (keptOnProduct) return; // it is saved now: this rule has done its job, revisit deliberately
    // The fact the rule rests on, asserted rather than assumed: a saved Fast does not survive.
    expect(parseSettings(JSON.stringify({ speed: 'fast' }), false, true).speed).toBe(DEFAULT_SETTINGS.speed);
    expect(essentialSheet, 'no Speed label may reach the product sheet').not.toContain('data-copy="speed"');
    expect(essentialSheet, 'no Speed control may reach the product sheet').not.toContain('id="speed-seg"');
    expect(speedRow, 'the Speed row itself carries the classic-only switch').toMatch(/data-only="classic"/);
  });

  it('the classic line keeps the control, because there the choice is saved', () => {
    expect(sheet, 'the classic sheet still has the control').toContain('id="speed-seg"');
    expect(sheet, 'and its label').toContain('data-copy="speed"');
    expect(parseSettings(JSON.stringify({ speed: 'fast' })).speed).toBe('fast');
  });
});
