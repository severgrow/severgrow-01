// SOUND AND MUSIC ARE FADERS (owner, 2026-12-13: "Sound and music should be faders in settings in
// style of toggles, so people can adjust levels of music and sound fx").
//
// A fader is the Settings slide switch made long: the same dark slot, the same ridged cap, the same
// amber lamp, and the lamp's length is the level. All the way down is off. These checks pin the
// control (ui/fader.ts, ui/fader.css), what Sound does with it (logic/settings.ts and the wiring),
// and that it costs nothing while it rests. The Music fader's own checks are in music-mount.test.ts.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, ESSENTIAL_SETTINGS, SOUND_SINCE, chooseSoundLevel, parseSettings, soundLevel } from '../src/logic/settings.js';
import { FADER_STEP, faderLevel, mountFader, showFader } from '../src/ui/fader.js';
import { rowWith } from './helpers/fader-dom.js';
import { mainSource } from './helpers/main-source.js';
import { styleSource } from './helpers/style-source.js';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
/** The fader's rules without their comments (a comment may name what the rules avoid). */
const css = read('../src/ui/fader.css').replace(/\/\*[\s\S]*?\*\//g, '');
const style = styleSource();
const html = read('../index.html');
const main = mainSource();
/** One rule's declarations. */
const rule = (selector: string): string => {
  const from = `\n${css}`;
  const at = from.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return from.slice(at, from.indexOf('}', at));
};

const mount = (level = 60) => {
  const row = rowWith('Sound');
  const moved: number[] = [];
  const released: number[] = [];
  const fader = mountFader(row as unknown as HTMLElement, {
    id: 'sound-fader', label: 'Sound volume', level, moved: (v) => void moved.push(v), released: (v) => void released.push(v),
  });
  const slot = row.children[1]!;
  const input = slot.children[1]!;
  const drag = (value: string) => { input.value = value; input.fire('input'); };
  return { row, slot, input, fader, moved, released, drag };
};

describe('the fader control', () => {
  it('is a slot after the row\'s name, holding the lamp, the cap and the focus ring in that order', () => {
    const m = mount();
    expect(m.row.children).toHaveLength(2);
    expect(m.slot.className.split(' ')).toContain('fader');
    // (the lamp is under the cap, and the ring follows the input so plain CSS can light it)
    expect(m.slot.children.map((c) => c.className)).toEqual(['fader-lamp', '', 'fader-ring']);
    expect(m.slot.children[0]!.attrs['aria-hidden']).toBe('true');
    expect(m.slot.children[2]!.attrs['aria-hidden']).toBe('true');
  });

  it('the cap is a real range input: 0 to 100 in steps of 5, named for a screen reader', () => {
    const { input } = mount();
    expect(input).toMatchObject({ tag: 'input', type: 'range', id: 'sound-fader', min: '0', max: '100', step: String(FADER_STEP) });
    expect(input.attrs['aria-label']).toBe('Sound volume');
  });

  it('shows its level: the input, the lamp\'s length and what a screen reader says', () => {
    const m = mount(60);
    expect(m.input.value).toBe('60');
    expect(m.slot.vars['--fader']).toBe('0.6');
    expect(m.slot.classList.contains('is-off')).toBe(false);
    expect(m.input.attrs['aria-valuetext']).toBe('60%');
    m.fader.show(0);
    expect(m.input.value).toBe('0');
    expect(m.slot.vars['--fader']).toBe('0');
    expect(m.slot.classList.contains('is-off'), 'all the way down is off: the lamp goes dark').toBe(true);
    expect(m.input.attrs['aria-valuetext']).toBe('Off');
    // the page can show a level on a fader it only has the input of (Settings opening)
    showFader(m.input as unknown as HTMLInputElement, 100);
    expect(m.slot.vars['--fader']).toBe('1');
    expect(m.fader.level()).toBe(100);
  });

  it('tells the page every step of a drag, and once more when the player lets go', () => {
    const m = mount(60);
    m.drag('65');
    m.drag('70');
    expect(m.moved).toEqual([65, 70]);
    expect(m.released, 'nothing is saved mid-drag').toEqual([]);
    expect(m.slot.vars['--fader'], 'the lamp follows the cap').toBe('0.7');
    m.input.fire('change');
    expect(m.released).toEqual([70]);
  });

  it('a level is always 0 to 100 in steps of 5, and a quiet level never rounds down to off', () => {
    expect([0, 5, 60, 100].map(faderLevel)).toEqual([0, 5, 60, 100]);
    expect([62, 63, 98, 180, -4].map(faderLevel)).toEqual([60, 65, 100, 100, 0]);
    expect([1, 2].map(faderLevel), 'still on').toEqual([5, 5]);
    expect([Number.NaN, 'x', null, undefined].map(faderLevel)).toEqual([0, 0, 0, 0]);
    expect(faderLevel('35')).toBe(35);
  });

  it('adds its rules to the page once, however many faders there are', () => {
    const a = mount();
    const doc = a.row.ownerDocument;
    expect(doc.head.children.filter((c) => c.id === 'fader-css')).toHaveLength(1);
    const second = doc.createElement('label');
    mountFader(second as unknown as HTMLElement, { id: 'music-fader', label: 'Music volume', level: 0, moved: () => undefined });
    expect(doc.head.children.filter((c) => c.id === 'fader-css')).toHaveLength(1);
  });
});

describe('the fader is the slide switch made long', () => {
  it('the same slot: 28px high, the same corners, the same dark and the same inner shadows', () => {
    const slot = rule('.fader');
    expect(slot).toMatch(/height: 28px/);
    expect(slot).toMatch(/border-radius: 7px/);
    for (const part of ['background: color-mix(in srgb, var(--c-bg) 35%, #000)', 'inset 0 2px 4px rgba(0, 0, 0, 0.9)', 'inset 0 -1px 0 rgba(242, 237, 228, 0.06)']) {
      expect(slot, part).toContain(part);
      expect(style, `the switch has it too: ${part}`).toContain(part);
    }
  });

  it('the same cap in both engines: 24 x 22, squared, ridged', () => {
    for (const thumb of ['::-webkit-slider-thumb', '::-moz-range-thumb']) {
      const cap = rule(`.fader > input[type='range']${thumb}`);
      expect(cap, thumb).toMatch(/width: 24px/);
      expect(cap, thumb).toMatch(/height: 22px/);
      expect(cap, thumb).toMatch(/border-radius: 5px/);
      expect(cap, thumb).toContain('repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.28) 0 1px, transparent 1px 4px)');
      expect(cap, thumb).toContain('inset 0 1px 0 rgba(242, 237, 228, 0.6)');
    }
    expect(style, 'the switch\'s cap has the same ridges').toContain('repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.28) 0 1px, transparent 1px 4px)');
  });

  it('the same lamp: the resting amber with its fixed halo, as long as the level', () => {
    const lamp = rule('.fader-lamp');
    expect(lamp).toContain('background: #f5d8a4');
    expect(lamp).toContain('box-shadow: 0 0 8px rgba(255, 195, 104, 0.55)');
    expect(lamp).toMatch(/width: calc\([^;]*var\(--fader, 0\)\)/);
    expect(style).toContain('background: #f5d8a4');
    expect(rule('.fader.is-off .fader-lamp')).toMatch(/opacity: 0;/);
  });

  it('a thumb can hold it: 44px of touch, and a sideways drag is the fader\'s while up and down scrolls the sheet', () => {
    const input = rule(".fader > input[type='range']");
    expect(input).toMatch(/height: 44px/);
    expect(input).toMatch(/touch-action: pan-y/);
  });

  it('the keyboard\'s focus ring is drawn on the slot, by the page\'s own rule for it', () => {
    expect(css).toMatch(/\.fader > input\[type='range'\]:focus-visible ~ \.fader-ring \{[^}]*outline: 3px solid var\(--c-text\)/);
    expect(style).toMatch(/:focus-visible \{\s*outline: 3px solid var\(--c-text\)/);
  });

  it('costs nothing at rest: no animation, no blur or filter, no :has(), and only the lamp\'s opacity ever eases', () => {
    expect(css).not.toMatch(/@keyframes|animation/);
    expect(css).not.toMatch(/filter/);
    expect(css).not.toMatch(/:has\(/);
    const eased = [...css.matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1]!.trim());
    expect(eased.length).toBeGreaterThan(0);
    for (const t of eased) expect(t, t).toMatch(/^opacity \d+ms/);
  });

  it('holds its place on the row: the name wraps, the fader never drops under it', () => {
    expect(rule('.row.fader-row')).toMatch(/flex-wrap: nowrap/);
    expect(rule('.row.fader-row > span:first-child')).toMatch(/flex: 1 1 0/);
    expect(rule('.row > .fader')).toMatch(/margin: 0 3px 0 auto/);
  });

  it('ends on the same line as the switches under it, in every engine', () => {
    // (a checkbox keeps its browser's own margin, 3px in Chrome and 2px in Safari, unless it is named)
    const at = style.indexOf(".row input[type='checkbox'] {");
    expect(style.slice(at, style.indexOf('}', at))).toMatch(/margin-right: 3px;/);
  });
});

describe('Sound is a fader', () => {
  const sheet = html.slice(html.indexOf('<div id="sound-settings">'), html.indexOf('</div><!-- /sound-settings -->'));

  it('the Sound row holds a fader, not a switch, and the old effects slider is gone', () => {
    expect(sheet).toContain('<label class="row fader-row" id="sound-fader-row"><span data-copy="sound"></span></label>');
    expect(html).not.toContain('data-setting="sound"');
    expect(html).not.toContain('data-volume="sfxVolume"');
  });

  it('what the fader shows: the level while sound is on, the bottom while it is off', () => {
    expect(soundLevel({ ...DEFAULT_SETTINGS, sound: true, sfxVolume: 70 })).toBe(70);
    expect(soundLevel({ ...DEFAULT_SETTINGS, sound: false, sfxVolume: 70 })).toBe(0);
    expect(soundLevel(DEFAULT_SETTINGS), 'a new player: today\'s loudness').toBe(80);
  });

  it('moving it sets the level; all the way down switches sound off and remembers the level', () => {
    const on = { ...DEFAULT_SETTINGS, sound: true, sfxVolume: 80, soundChosenAt: 0 };
    const now = SOUND_SINCE + 5000;
    const quieter = chooseSoundLevel(on, 35, 80, now);
    expect(quieter).toMatchObject({ sound: true, sfxVolume: 35 });
    expect(quieter.soundChosenAt, 'a new level is not a new on/off choice').toBe(0);
    const off = chooseSoundLevel(quieter, 0, 35, now);
    expect(off).toMatchObject({ sound: false, sfxVolume: 35, soundChosenAt: now });
    expect(soundLevel(off)).toBe(0);
    // the menu's sound key turns it back on at the level it had
    expect(soundLevel({ ...off, sound: true })).toBe(35);
    const back = chooseSoundLevel(off, 50, 35, now + 1);
    expect(back).toMatchObject({ sound: true, sfxVolume: 50, soundChosenAt: now + 1 });
    expect(chooseSoundLevel(off, 0, 35, now + 2), 'off stays off: nothing to choose').toBe(off);
  });

  it('a cap dragged down to off keeps the level from BEFORE the drag, not the last quiet step it passed', () => {
    // (found in the built game, 2026-12-13: 55 dragged to the bottom was remembered as 10)
    const now = SOUND_SINCE + 5000;
    let s = { ...DEFAULT_SETTINGS, sound: true, sfxVolume: 55, soundChosenAt: 0 };
    const rest = s.sfxVolume;
    for (const step of [50, 40, 25, 10, 5]) {
      s = chooseSoundLevel(s, step, rest, now);
      expect(s, `passing ${step}`).toMatchObject({ sound: true, sfxVolume: step });
    }
    s = chooseSoundLevel(s, 0, rest, now);
    expect(s).toMatchObject({ sound: false, sfxVolume: 55 });
    // up from off and down again in one drag: still the level sound had
    let t = { ...s };
    for (const step of [10, 30, 10, 0]) t = chooseSoundLevel(t, step, 55, now + 1);
    expect(t).toMatchObject({ sound: false, sfxVolume: 55 });
  });

  it('the level is one of the essentials now: it is kept on the Futasaku channels', () => {
    expect(ESSENTIAL_SETTINGS).toContain('sfxVolume');
    expect(parseSettings(JSON.stringify({ sfxVolume: 35 }), false, true).sfxVolume).toBe(35);
    // a saved 0 could only come from the old slider: there the fader would read "off" with sound on
    expect(parseSettings(JSON.stringify({ sfxVolume: 0 }), false, true).sfxVolume).toBe(DEFAULT_SETTINGS.sfxVolume);
    expect(parseSettings(null, false, true).sfxVolume).toBe(80);
  });

  it('the page mounts it on the Sound row and shows the level whenever Settings opens', () => {
    expect(main).toMatch(/mountFader\(soundRow, \{\s*id: 'sound-fader', label: SETTINGS\.soundVolume, level: soundLevel\(app\.settings\),/);
    expect(main).toMatch(/showFader\(soundFader, soundLevel\(app\.settings\)\)/);
  });

  it('a move reaches the sound engine at once; the level is saved when the player lets go', () => {
    const wiring = main.slice(main.indexOf("id: 'sound-fader'"), main.indexOf("id: 'sound-fader'") + 1400);
    expect(wiring).toMatch(/rest \?\?= app\.settings\.sfxVolume;\s*app\.settings = chooseSoundLevel\(app\.settings, level, rest\);/);
    expect(wiring.slice(wiring.indexOf('released:')), 'letting go ends the hold').toMatch(/rest = null;/);
    expect(wiring).toMatch(/sound\.enabled = app\.settings\.sound;/);
    expect(wiring).toMatch(/sound\.setMix\(app\.settings\);/);
    // the menu's speaker follows an on/off change
    expect(wiring).toMatch(/app\.menuSoundKey\.refresh\(\);/);
    const released = wiring.slice(wiring.indexOf('released:'));
    expect(released).toMatch(/saveSettings\(\);/);
    expect(released, 'the player hears the level they chose').toMatch(/if \(app\.settings\.sound\) sound\.click\(\);/);
    expect(released, 'an iPhone starts sound only as a touch ends').toMatch(/if \(app\.settings\.sound\) sound\.unlock\(\);/);
    expect(wiring.slice(0, wiring.indexOf('released:')), 'no save on every step of a drag').not.toMatch(/saveSettings\(\)/);
  });
});
