// THE SOUND TABLE (sound rework, Phase 2, owner brief 2026-12-01): every moment in the game has an
// entry or a decided silence; every file exists; the download budget holds; the key lives in one
// place; the opponent is the same sound, duller; and the feature stays off for players.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PALETTE, SOUND_KEY, THEIRS, scaleSemis } from '../src/ui/recorded.js';
import type { PaletteName, Voice } from '../src/ui/recorded.js';
import { SOUND_MOMENTS } from '../src/ui/sound-moments.js';
import { SOUND_REMOVED, setHapticsGate, soundTestMode, vibrate } from '../src/ui/sound.js';
import { debugLine } from '../src/ui/sound-debug.js';

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const FOLDER = root('../public/audio/sfx/');
const voices = Object.entries(PALETTE) as [PaletteName, Voice][];

describe('every moment has a sound or a decided silence', () => {
  it('each moment names a palette voice, or is silent', () => {
    const ids = new Set<string>();
    for (const m of SOUND_MOMENTS) {
      expect(ids.has(m.id), m.id).toBe(false);
      ids.add(m.id);
      if (m.voice !== null) expect(m.voice in PALETTE, `${m.id} -> ${m.voice}`).toBe(true);
      expect(m.where.length, m.id).toBeGreaterThan(0);
    }
    expect(SOUND_MOMENTS.length).toBeGreaterThanOrEqual(50);
  });

  it('every voice in the palette is some moment\'s sound, except the pairs the engine picks itself', () => {
    const used = new Set(SOUND_MOMENTS.map((m) => m.voice).filter(Boolean));
    const engineOnly = new Set<PaletteName>(['toggleOff']);
    for (const [name] of voices) expect(used.has(name) || engineOnly.has(name), name).toBe(true);
  });

  it('most moments are Touch or silent, as the brief asks', () => {
    const quiet = SOUND_MOMENTS.filter((m) => m.voice === null || PALETTE[m.voice].layer === 'touch').length;
    const moments = SOUND_MOMENTS.filter((m) => m.voice !== null && PALETTE[m.voice].layer === 'moment').length;
    expect(quiet).toBeGreaterThan(moments);
  });
});

describe('the files and the budget', () => {
  const files = [...new Set(voices.map(([, v]) => v.file))];
  const kb = (file: string) => statSync(FOLDER + file).size / 1024;

  it('every file exists', () => {
    for (const [name, v] of voices) expect(existsSync(FOLDER + v.file), `${name}: ${v.file}`).toBe(true);
  });

  it('at most 36 files and 300 kB may ever be fetched', () => {
    expect(files.length).toBeLessThanOrEqual(36);
    expect(files.reduce((n, f) => n + kb(f), 0)).toBeLessThanOrEqual(300);
  });

  it('the first tap can only need Touch files: at most 6, under 25 kB', () => {
    const src = readFileSync(root('../src/ui/recorded.ts'), 'utf8');
    const warm = /const WARM: readonly PaletteName\[\] = \[([^\]]+)\]/.exec(src)![1]!.split(',').map((s) => s.trim().replace(/'/g, '')) as PaletteName[];
    expect(warm.length).toBeLessThanOrEqual(6);
    for (const name of warm) expect(PALETTE[name].layer, name).toBe('touch');
    expect([...new Set(warm.map((n) => PALETTE[n].file))].reduce((n, f) => n + kb(f), 0)).toBeLessThanOrEqual(25);
  });

  it('none of the takes the owner ruled out: velcro, zips, gritty, slides, rubbing, shaky, chalk, the shuffle, long metal, stabs', () => {
    for (const [name, v] of voices) expect(v.file, name).not.toMatch(/^(velcro|zip|gritty|shaky|close_slide|rock_rub|chalk|card_shuffle|metal_big|metal_error|stab_)/);
  });
});

describe('layers', () => {
  it('every voice has a layer, and keys and picks are Touch', () => {
    for (const [name, v] of voices) expect(['touch', 'growth', 'moment'], name).toContain(v.layer);
    for (const name of ['key', 'card', 'hex', 'toggleOn', 'toggleOff', 'close', 'undo'] as const) expect(PALETTE[name].layer).toBe('touch');
  });

  it('priority follows the layer, so a Moment is never cut by a key in the same instant', () => {
    for (const [name, v] of voices) expect(v.priority, name).toBe(v.layer === 'touch' ? 1 : v.layer === 'growth' ? 2 : 3);
  });
});

describe('the key lives in one place', () => {
  it('A minor pentatonic: five notes to the octave, then the next octave', () => {
    expect(SOUND_KEY.steps).toEqual([0, 3, 5, 7, 10]);
    expect([0, 1, 2, 3, 4, 5, 6, 8].map(scaleSemis)).toEqual([0, 3, 5, 7, 10, 12, 15, 19]);
    expect(scaleSemis(-1)).toBe(-2);
  });

  it('nine card values are nine different rising notes', () => {
    const notes = Array.from({ length: 9 }, (_, i) => scaleSemis(i));
    expect(new Set(notes).size).toBe(9);
    for (let i = 1; i < 9; i++) expect(notes[i]!).toBeGreaterThan(notes[i - 1]!);
  });

  it('only voices with a pitch rule move, and no voice wobbles', () => {
    const src = readFileSync(root('../src/ui/recorded.ts'), 'utf8');
    expect(src).not.toMatch(/Math\.random/);
    for (const name of ['land', 'strengthen', 'bloomCard', 'seedTick', 'cutTick', 'closing'] as const) expect(PALETTE[name].pitch, name).toBeDefined();
    for (const name of ['key', 'card', 'hex', 'throw', 'draw'] as const) expect('pitch' in PALETTE[name], name).toBe(false);
  });
});

describe('the opponent', () => {
  it('is 3 dB softer through one low-pass', () => {
    expect(20 * Math.log10(THEIRS.gain)).toBeCloseTo(-3, 6);
    expect(THEIRS.lowpass).toBeGreaterThan(1000);
    expect(THEIRS.lowpass).toBeLessThan(3000);
  });
});

describe('sound stays off for players; the /test switch is for testing', () => {
  const kept = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  const at = (pathname: string, search = '', hostname = 'www.futasaku.com') => ({ pathname, search, hostname });

  it('the gate is still set', () => {
    expect(SOUND_REMOVED).toBe(true);
  });

  it('?sound=on does nothing at the live address', () => {
    expect(soundTestMode(at('/', '?sound=on'), kept())).toBe('off');
    expect(soundTestMode(at('/testing/', '?sound=on'), kept())).toBe('off');
  });

  it('on /test it turns sound on, or on with the live list', () => {
    expect(soundTestMode(at('/test/'), kept())).toBe('off');
    expect(soundTestMode(at('/test/', '?sound=on'), kept())).toBe('on');
    expect(soundTestMode(at('/test/', '?sound=debug'), kept())).toBe('debug');
    expect(soundTestMode(at('/', '?sound=on', 'localhost'), kept())).toBe('on');
  });

  it('the choice is kept for the tab, and ?sound=off ends it', () => {
    const store = kept();
    expect(soundTestMode(at('/test/', '?sound=on'), store)).toBe('on');
    expect(soundTestMode(at('/test/'), store)).toBe('on');
    expect(soundTestMode(at('/test/', '?sound=off'), store)).toBe('off');
    expect(soundTestMode(at('/test/'), store)).toBe('off');
  });

  it('every surface reads the one gate', () => {
    for (const file of ['../src/main.ts', '../src/online/live/mount.ts', '../src/player/menu-sound-key.ts']) {
      const src = readFileSync(root(file), 'utf8');
      expect(src, file).toContain('soundRemoved()');
      expect(src, file).not.toMatch(/import \{[^}]*\bSOUND_REMOVED\b/);
    }
  });
});

describe('haptics: only with sound on, once sound is part of the page', () => {
  it('with no gate set, a buzz goes out as it always did; with the gate, only while sound is on', () => {
    const sent: unknown[] = [];
    Object.defineProperty(globalThis, 'navigator', { value: { vibrate: (p: unknown) => { sent.push(p); return true; } }, configurable: true });
    setHapticsGate(null);
    vibrate(true, 8);
    let on = false;
    setHapticsGate(() => on);
    vibrate(true, 9);
    on = true;
    vibrate(true, 10);
    setHapticsGate(null);
    expect(sent).toEqual([8, 10]);
  });
});

describe('the debug list names what played', () => {
  it('shows the voice, whose it was, its layer and its file', () => {
    expect(debugLine({ cue: 'place', name: 'land', theirs: true, gain: 1 })).toBe(`land (theirs) · growth · ${PALETTE.land.file}`);
    expect(debugLine({ cue: 'press', name: 'key', gain: 1 })).toBe(`key · touch · ${PALETTE.key.file}`);
  });
});
