// THE SOUND TABLE (sound rework, Phase 2, owner brief 2026-12-01): every moment in the game has an
// entry or a decided silence; every file exists; the download budget holds; the key lives in one
// place; the opponent is the same sound, duller; and the feature stays off for players.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { PALETTE, RecordedFx, SOUND_KEY, THEIRS, scaleSemis } from '../src/ui/recorded.js';
import type { PaletteName, Voice } from '../src/ui/recorded.js';
import { SOUND_MOMENTS } from '../src/ui/sound-moments.js';
import { SOUND_REMOVED, setHapticsGate, soundTestMode, vibrate } from '../src/ui/sound.js';
import { debugLine } from '../src/ui/sound-debug.js';
import { mainSource } from './helpers/main-source.js';
import { lobbyUiSource } from './helpers/lobby-source.js';

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const FOLDER = root('../public/audio/fx/');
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
  // every recording a voice may play: its first file and its near-twins
  const files = [...new Set(voices.flatMap(([, v]) => [v.file, ...(v.also ?? [])]))];
  const kb = (file: string) => statSync(FOLDER + file).size / 1024;

  it('every file exists', () => {
    for (const [name, v] of voices) for (const f of [v.file, ...(v.also ?? [])]) expect(existsSync(FOLDER + f), `${name}: ${f}`).toBe(true);
  });

  // OWNER (2026-12-01): "Expand the library if needed" for rotation and special moments. The budget
  // moved from 36 files / 300 kB to 56 files / 420 kB; nothing is fetched while sound is off.
  // OWNER (2026-12-02): "the ritual still have to have sound of shuffling etc. every small movement
  // of it and other things should have a sound making it feel real". The ceremony's nine sounds move
  // the budget to 64 files / 440 kB (they are 2 to 10 kB each).
  it('at most 64 files and 440 kB may ever be fetched', () => {
    expect(files.length).toBeLessThanOrEqual(64);
    expect(files.reduce((n, f) => n + kb(f), 0)).toBeLessThanOrEqual(440);
  });

  it('the first tap can only need Touch files: at most 6, under 25 kB', () => {
    // What the engine really fetches when the idle menu warms it (before any tap, so on an offline
    // decoder), on a base no other test has used: its own list, not a copy of it.
    const base = 'https://warm.test/audio/fx/';
    const fetched: string[] = [];
    vi.stubGlobal('OfflineAudioContext', class { decodeAudioData() { return Promise.reject(new Error('nothing decodes in a unit test')); } });
    new RecordedFx(async (url) => { fetched.push(url); return new ArrayBuffer(0); }, () => base).warm();
    vi.unstubAllGlobals();
    const warm = fetched.map((url) => { expect(url.startsWith(base), url).toBe(true); return url.slice(base.length); });
    expect(warm.length).toBeGreaterThan(0);
    expect(warm.length).toBeLessThanOrEqual(6);
    expect(new Set(warm).size, 'no file is fetched twice').toBe(warm.length);
    // each one is the first take of a Touch voice (a key, a card pick, a tile pick, a switch)
    for (const file of warm) expect(voices.filter(([, v]) => v.file === file && v.layer === 'touch').length, file).toBeGreaterThan(0);
    expect(warm.reduce((n, f) => n + kb(f), 0)).toBeLessThanOrEqual(25);
    // and the first press itself, a key, is among them
    expect(warm).toContain(PALETTE.key.file);
  });

  it('none of the takes the owner ruled out: velcro, zips, gritty, slides, rubbing, shaky, chalk, the shuffle, long metal, stabs', () => {
    for (const [name] of voices) for (const f of files) expect(f, name).not.toMatch(/^(velcro|zip|gritty|shaky|close_slide|rock_rub|chalk|card_shuffle|metal_big|metal_error|stab_)/);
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
    for (const name of ['land', 'landTake', 'strengthen', 'bloomCard', 'seedTick', 'cutTick', 'closing'] as const) expect(PALETTE[name].pitch, name).toBeDefined();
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

// OWNER (2026-12-02): "Sound on for players". The gate is lifted; the /test switch remains for the
// live list and the lab.
describe('sound is on for players; the /test switch is for the debug list and the lab', () => {
  const kept = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  const at = (pathname: string, search = '', hostname = 'www.futasaku.com') => ({ pathname, search, hostname });

  it('the gate is lifted, and haptics follow sound for everyone', () => {
    expect(SOUND_REMOVED).toBe(false);
    expect(mainSource()).toContain('if (!soundRemoved()) setHapticsGate(() => settings.sound);');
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
      const src = file === '../src/main.ts' ? mainSource() : readFileSync(root(file), 'utf8');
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

// PHASE 3 (owner, 2026-12-01: "Beautiful sounds only"): the files come from the sound foundry.
describe('the foundry\'s files', () => {
  type Row = { layer: string; seconds: number; audible: number; loud_db: number; peak_db: number; kb: number; notes_hz?: number[]; measured_hz?: number[]; phone_loss_db: number; phone_loss_notes?: number[] };
  const manifest = JSON.parse(readFileSync(root('../src/ui/fx-manifest.json'), 'utf8')) as { key: string; slot_seconds: number; sounds: Record<string, Row> };
  const rows = Object.entries(manifest.sounds);

  it('the key and the note length are the engine\'s own', async () => {
    const { NOTE_SLOT } = await import('../src/ui/recorded.js');
    expect(manifest.key).toBe(SOUND_KEY.name);
    expect(manifest.slot_seconds).toBe(NOTE_SLOT);
  });

  it('every rendered file is played by some voice, and every voice\'s file was rendered', () => {
    const played = new Set(voices.flatMap(([, v]) => [v.file, ...(v.also ?? [])]).map((f) => f.replace('.mp3', '')));
    for (const [name] of rows) expect(played.has(name), name).toBe(true);
    for (const file of played) expect(file in manifest.sounds, file).toBe(true);
  });

  it('every note is in tune: within 5 cents of its place in the key', () => {
    const sets = Object.keys(manifest.sounds).filter((n) => /^(wood|take)-[a-z]$|^glass$/.test(n));
    expect(sets.length).toBe(6);
    for (const set of sets) {
      const row = manifest.sounds[set]!;
      expect(row.notes_hz).toHaveLength(9);
      row.notes_hz!.forEach((want, i) => expect(Math.abs(1200 * Math.log2(row.measured_hz![i]! / want)), `${set} note ${i + 1}`).toBeLessThanOrEqual(5));
    }
  });

  it('the notes are the key: A C D E G, rising', () => {
    const wood = manifest.sounds['wood-a']!.notes_hz!;
    const semis = wood.map((f) => Math.round(12 * Math.log2(f / wood[0]!)));
    expect(semis).toEqual([0, 3, 5, 7, 10, 12, 15, 17, 19]);
    expect(manifest.sounds.glass!.notes_hz![0]! / wood[0]!).toBeCloseTo(2, 3);
  });

  it('loudness follows the layer: Touch quietest, Moments loudest', () => {
    const mean = (layer: string) => { const v = rows.filter(([, r]) => r.layer === layer).map(([, r]) => r.loud_db); return v.reduce((a, b) => a + b, 0) / v.length; };
    expect(mean('touch')).toBeLessThan(mean('growth'));
    expect(mean('growth')).toBeLessThan(mean('moment'));
    // OWNER (2026-12-02): "all the synth sounds ... have to be quieter": the generated sounds came down
    // 5 dB, so the big moments now sit about 5 dB over the keys (they were about 12).
    expect(mean('moment') - mean('touch')).toBeGreaterThanOrEqual(4);
    expect(mean('moment') - mean('touch')).toBeLessThanOrEqual(14);
  });

  it('nothing clips, and nothing is long: Touch under 0.2 s, single Growth sounds under 0.75 s, Moments under 1.5 s', () => {
    for (const [name, r] of rows) {
      expect(r.peak_db, name).toBeLessThanOrEqual(-1.4);
      if (r.notes_hz) continue; // a note set is nine notes in a row
      const cap = r.layer === 'touch' ? 0.2 : r.layer === 'growth' ? 0.75 : 1.5;
      expect(r.seconds, name).toBeLessThanOrEqual(cap);
    }
  });

  // PHONES FIRST (2026-12-02, measured in the real game: on a phone the low tile notes, the pile pat,
  // the Bomb and the cut on me lost 8 to 17 dB and what was left was the scratch of their attack).
  // Every sound is measured through a small-speaker model (nothing much below 420 Hz) and must keep
  // most of its loudness there.
  it('every sound is still itself on a phone speaker: at most 6 dB lost, 5 dB for any single note', () => {
    for (const [name, r] of rows) {
      expect(r.phone_loss_db, name).toBeLessThanOrEqual(6);
      for (const [i, loss] of (r.phone_loss_notes ?? []).entries()) expect(loss, `${name} note ${i + 1}`).toBeLessThanOrEqual(5);
    }
  });

  it('the generated sounds sit under the real ones: 5 dB down, the owner\'s recordings untouched', () => {
    const src = readFileSync(root('../../scripts/sound-foundry/foundry.py'), 'utf8');
    expect(src).toMatch(/SYNTH_TRIM = -5\.0/);
    // the real card and the wood note it used to sit 2 dB under
    expect(manifest.sounds['draw-a']!.loud_db).toBeGreaterThan(manifest.sounds['wood-a']!.loud_db);
    expect(manifest.sounds['key-a']!.loud_db).toBeCloseTo(-27, 0);
  });

  it('the foundry is a dev tool: deterministic, and its masters stay out of the repo', () => {
    const src = readFileSync(root('../../scripts/sound-foundry/foundry.py'), 'utf8');
    expect(src).not.toMatch(/np\.random\.(rand|randn|random|seed)\(/);
    expect(src).toContain("--masters must be outside the repo");
  });
});

// OWNER (2026-12-12, after the audit of the game's sounds): "Fix all 10. Find the best solutions."
// Each finding of docs/look/MUSIC-ENGINE.md ("The game's sound effects: ten improvements") is held here by
// what the foundry measured (web/src/ui/fx-manifest.json) and by the palette.
describe('the ten sound fixes (owner, 2026-12-12)', () => {
  type Row = { layer: string; seconds: number; loud_db: number; peak_db: number; phone_loss_db: number; phone_loss_played_db: number; phone_loss_played_notes?: number[]; twin_diff_db?: number; ring_hz?: number[]; low_hz?: number; centroid_hz: number };
  const manifest = JSON.parse(readFileSync(root('../src/ui/fx-manifest.json'), 'utf8')) as { played_tune: number; root_hz: number; sounds: Record<string, Row> };
  const m = manifest.sounds;
  const foundry = readFileSync(root('../../scripts/sound-foundry/foundry.py'), 'utf8');
  /** How far `hz` is from the nearest note of the key, in cents. */
  const offKey = (hz: number): number => {
    const semis = 12 * Math.log2(hz / manifest.root_hz);
    return Math.min(...[-48, -36, -24, -12, 0, 12, 24, 36, 48].flatMap((o) => SOUND_KEY.steps.map((st) => Math.abs(semis - (st + o))))) * 100;
  };

  it('the phone is measured AS PLAYED: the foundry knows the game slows every file three semitones', async () => {
    const { SOUND_TUNE } = await import('../src/ui/recorded.js');
    expect(manifest.played_tune).toBe(SOUND_TUNE);
    expect(foundry).toContain(`PLAYED_TUNE = ${SOUND_TUNE}`);
  });

  it('4. every sound is still itself on a phone as played: at most 6 dB lost; the big hits and the "no" at most 4.5', () => {
    for (const [name, r] of Object.entries(m)) {
      expect(r.phone_loss_played_db, name).toBeLessThanOrEqual(6);
      for (const [i, loss] of (r.phone_loss_played_notes ?? []).entries()) expect(loss, `${name} note ${i + 1}`).toBeLessThanOrEqual(6);
    }
    // they lost 6.2 to 7.9 dB (a Blast on a phone was no louder than a drawn card)
    for (const name of ['bomb', 'blast', 'cut-big', 'cut-huge', 'cut-me', 'no']) expect(m[name]!.phone_loss_played_db, name).toBeLessThanOrEqual(4.5);
  });

  it('3. "not allowed" is as loud as a key, and never quieter in the palette', () => {
    expect(Math.abs(m.no!.loud_db - m['key-a']!.loud_db)).toBeLessThanOrEqual(0.5);
    expect(PALETTE.illegal.volume).toBeGreaterThanOrEqual(PALETTE.key.volume);
    expect(m.no!.seconds).toBeLessThanOrEqual(0.2);
  });

  it('5. a draw sits between a win and a loss (its name had kept it 5 dB above every other result)', () => {
    expect(m['draw-game']!.loud_db).toBeLessThanOrEqual(m.win!.loud_db - 2);
    expect(m['draw-game']!.loud_db).toBeLessThanOrEqual(m['win-grand']!.loud_db - 2);
    expect(m['draw-game']!.loud_db).toBeGreaterThanOrEqual(m.lose!.loud_db);
    // the generated sounds are named one by one, never by a prefix they share with a recording
    expect(foundry).toMatch(/def is_real\(name\):[\s\S]{0,400}name != 'draw-game'/);
    expect(foundry).not.toMatch(/if name\.split\('-'\)\[0\] not in REAL_TAKES/);
  });

  it('6. the coins no longer hold the hottest peak in the game: under the keys, near the card draws', () => {
    expect(m.coins!.peak_db).toBeLessThanOrEqual(-9);
    expect(m.coins!.peak_db).toBeLessThan(Math.min(m['key-a']!.peak_db, m['key-b']!.peak_db, m['key-c']!.peak_db));
    expect(m.coins!.loud_db).toBeLessThanOrEqual(m['draw-a']!.loud_db);
  });

  it('7. the Bomb, the Blast and the cuts ring on notes of the key, and land on one', () => {
    for (const name of ['bomb', 'blast', 'cut-huge', 'cut']) {
      expect(m[name]!.ring_hz!.length, name).toBeGreaterThanOrEqual(1);
      for (const hz of m[name]!.ring_hz!) expect(offKey(hz), `${name} rings at ${hz} Hz`).toBeLessThanOrEqual(10);
    }
    for (const name of ['bomb', 'blast', 'cut-big', 'cut-huge', 'cut-me']) expect(offKey(m[name]!.low_hz!), `${name} lands at ${m[name]!.low_hz} Hz`).toBeLessThanOrEqual(10);
    // the plate's modes are notes of the key, by construction
    const semis = /PLATE_SEMIS = \(([^)]+)\)/.exec(foundry)![1]!.split(',').map((x) => Number(x.trim()));
    expect(semis.length).toBe(7);
    for (const n of semis) expect(SOUND_KEY.steps, `plate mode +${n}`).toContain(((n % 12) + 12) % 12);
    expect(foundry).not.toMatch(/\(1\.59, 0\.7\)|\(2\.14, 0\.55\)/);
    expect(foundry).not.toMatch(/modal\(640,/);
  });

  it('8. the Blitz clock and "your turn" are louder: the clock at 0.8, the ring 2.5 dB up', () => {
    expect(PALETTE.timer.volume).toBeGreaterThanOrEqual(0.8);
    expect(m.turn!.loud_db).toBeGreaterThanOrEqual(-24.5);
    expect(m.turn!.loud_db).toBeLessThanOrEqual(m.win!.loud_db - 3);
  });

  it('9. the takes that take turns really differ: a different strike, the same note and loudness', () => {
    // made by the foundry: the wood bar, the capture, the turn ring (they were 0.1 dB apart: one sound)
    for (const name of ['wood-b', 'wood-c', 'take-b', 'turn-b', 'turn-c']) expect(m[name]!.twin_diff_db, name).toBeGreaterThanOrEqual(2);
    for (const name of ['wood-b', 'wood-c', 'take-b', 'turn-b', 'turn-c']) expect(m[name]!.twin_diff_db, name).toBeLessThanOrEqual(5);
    expect((PALETTE.turn as Voice).also).toEqual(['turn-b.mp3', 'turn-c.mp3']);
    for (const name of ['turn-b', 'turn-c']) expect(Math.abs(m[name]!.loud_db - m.turn!.loud_db), name).toBeLessThanOrEqual(0.5);
  });

  it('9. the sounds heard all match long are played by a hand: level and brightness vary a little, never pitch', async () => {
    const { VARY, varyOf } = await import('../src/ui/recorded.js');
    for (const name of ['key', 'card', 'hex', 'draw', 'drawPile', 'throw', 'land', 'landTake', 'turn'] as const) expect((PALETTE[name] as Voice).vary, name).toBe(true);
    // rare and designed sounds are never varied
    for (const name of ['win', 'bomb', 'blast', 'bloom', 'illegal', 'coins', 'timer'] as const) expect((PALETTE[name] as Voice).vary, name).toBeUndefined();
    expect(varyOf(0)).toEqual({ gain: 1, tone: 0 });
    for (const db of VARY.level) { expect(db).toBeLessThanOrEqual(0); expect(db).toBeGreaterThanOrEqual(-1.2); }
    expect(new Set(VARY.level).size).toBeGreaterThanOrEqual(5);
    expect(new Set(VARY.tone)).toEqual(new Set([-1, 0, 1]));
    expect(VARY.shelf.db).toBeLessThanOrEqual(2);
    // the pattern lengths share no factor with a family of two, three or four takes: the same take at the
    // same level and brightness comes round only after a hundred plays
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    expect(gcd(VARY.level.length, VARY.tone.length)).toBe(1);
    for (const n of [2, 3, 4]) { expect(gcd(VARY.level.length, n)).toBe(1); expect(gcd(VARY.tone.length, n)).toBe(1); }
    expect(readFileSync(root('../src/ui/recorded.ts'), 'utf8')).not.toMatch(/Math\.random/);
  });

  it('10. the three finished sounds that never played are wired: closing a sheet, "copied", an online action that failed', () => {
    for (const id of ['sheet.close', 'done', 'online.error']) {
      const row = SOUND_MOMENTS.find((r) => r.id === id);
      expect(row, id).toBeDefined();
      expect(row!.wired, id).not.toBe(false);
    }
    const src = (p: string) => readFileSync(root(`../src/${p}`), 'utf8');
    // a Close key speaks with the close sound IN PLACE of the key click (one sound per key, never two)
    expect(src('app/menu-keys.ts')).toMatch(/if \(anyKey\(el\)\) \{ if \(isCloseKey\(el\)\) sound\.close\(\); else sound\.press\(\); \}/);
    // the ways out that press no key (the dimmed backdrop, Escape, the phone's Back) close with the same sound
    expect(src('app/menu-keys.ts')).toMatch(/bind\('scrim', \(\) => closeSheetAloud\(\)\);/);
    expect(src('app/match-keys.ts')).toMatch(/else if \(app\.openSheet\) closeSheetAloud\(\);/);
    expect(lobbyUiSource().match(/hooks\.cue\?\.\('done'\)/g)?.length).toBeGreaterThanOrEqual(3);
    expect(src('online/live/mount.ts')).toMatch(/onActionError: \(\) => \{ sound\.onlineError\(\); note\(LIVE\.failed\); \}/);
  });

  it('10. a Close key is any key that says so: data-close or the label "Close"', async () => {
    const { CLOSE_KEY_SELECTOR, isCloseKey } = await import('../src/logic/close-key.js');
    const el = (hit: boolean) => ({ closest: (sel: string) => (sel === CLOSE_KEY_SELECTOR && hit ? {} : null) });
    expect(isCloseKey(el(true))).toBe(true);
    expect(isCloseKey(el(false))).toBe(false);
    expect(CLOSE_KEY_SELECTOR).toContain('[data-close]');
    expect(CLOSE_KEY_SELECTOR).toContain('[aria-label="Close"]');
    // every Close key in the page carries one of the two
    const page = readFileSync(root('../index.html'), 'utf8');
    const closers = page.match(/<button[^>]*data-icon="close"[^>]*>|<button[^>]*>\s*<span class="i" data-icon="close">/g) ?? [];
    expect(closers.length).toBeGreaterThanOrEqual(10);
    for (const tag of closers) expect(/data-close|aria-label="Close"/.test(tag), tag).toBe(true);
  });

  it('extras: the mark\'s swell starts where it is first heard', () => {
    expect(foundry).toMatch(/\(\(t \+ 0\.045\) \/ 0\.545\) \*\* 1\.6/);
  });
});

describe('the sound lab (test copy only)', () => {
  it('?sound=lab opens it on /test and never at the live address', () => {
    const kept = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
    expect(soundTestMode({ pathname: '/test/', search: '?sound=lab', hostname: 'www.futasaku.com' }, kept())).toBe('lab');
    expect(soundTestMode({ pathname: '/', search: '?sound=lab', hostname: 'www.futasaku.com' }, kept())).toBe('off');
  });

  it('is loaded only when asked for, never as part of the page', () => {
    const main = mainSource();
    expect(main).toMatch(/if \(soundTestMode\(\) === 'lab'\) void import\('\.\/ui\/sound-audition\.js'\)/);
    expect(main).not.toMatch(/^import .*sound-audition/m);
  });

  it('its fake match is a real bot game: every sound is in the palette, in order, ending on the result', async () => {
    const { fakeMatch, OLD_TAKE } = await import('../src/ui/sound-audition.js');
    const m = fakeMatch(14);
    expect(m.cues.length).toBeGreaterThan(40);
    expect(m.cues.slice(0, 7).map((c) => c.name)).toEqual(Array(7).fill('dealCard'));
    expect(['win', 'lose', 'drawGame']).toContain(m.cues.at(-1)!.name);
    for (let i = 1; i < m.cues.length; i++) expect(m.cues[i]!.at).toBeGreaterThanOrEqual(m.cues[i - 1]!.at);
    for (const c of m.cues) expect(c.name in PALETTE, c.name).toBe(true);
    expect(fakeMatch(14)).toEqual(m);
    for (const [name, take] of Object.entries(OLD_TAKE)) {
      expect(name in PALETTE, name).toBe(true);
      expect(existsSync(root(`../public/audio/sfx/${take}.mp3`)), take).toBe(true);
    }
  });
});

// OWNER (2026-12-01): rotation for the sounds heard all match long; special sounds for rare moments.
describe('rotation and specials', () => {
  it('the frequent sounds are families of near-twins: the same layer, loudness within 1 dB, similar brightness', () => {
    type Row = { layer: string; loud_db: number; centroid_hz: number };
    const m = (JSON.parse(readFileSync(root('../src/ui/fx-manifest.json'), 'utf8')) as { sounds: Record<string, Row> }).sounds;
    for (const name of ['key', 'card', 'hex', 'draw', 'throw', 'dealCard', 'land', 'landTake', 'turn'] as const) {
      const v = PALETTE[name] as Voice;
      expect(v.also?.length ?? 0, name).toBeGreaterThanOrEqual(1);
      const rows = [v.file, ...v.also!].map((f) => m[f.replace('.mp3', '')]!);
      const loud = rows.map((r) => r.loud_db);
      const bright = rows.map((r) => r.centroid_hz);
      expect(Math.max(...loud) - Math.min(...loud), `${name} loudness`).toBeLessThanOrEqual(1);
      expect(Math.max(...bright) / Math.min(...bright), `${name} brightness`).toBeLessThanOrEqual(1.45);
      expect(new Set(rows.map((r) => r.layer)).size, name).toBe(1);
    }
  });

  it('the rare moments have their own sounds: a top-rank tile, a grand Bloom, a Huge cut, a rare win, the lead', () => {
    for (const name of ['landTop', 'bloomGrand', 'cutHuge', 'winGrand', 'lead'] as const) {
      expect(name in PALETTE, name).toBe(true);
      expect('also' in PALETTE[name], `${name} is one recording`).toBe(false);
    }
    expect(PALETTE.lead.cooldown).toBeGreaterThanOrEqual(5000);
  });
});

// OWNER (2026-12-02): "the ritual still have to have sound of shuffling etc. every small movement of
// it ... should have a sound making it feel real ... close alignment with movements on screen".
describe('the ceremony before a match: every movement has its sound', () => {
  const ritual = readFileSync(root('../src/player/starter-ritual.ts'), 'utf8');
  const main = mainSource();
  const BEATS = ['arrive', 'cut', 'riffle', 'square', 'deal', 'flip', 'winner', 'gather', 'rise', 'stream'] as const;

  it('the ceremony announces each movement as it starts, with that movement\'s own length', () => {
    for (const beat of BEATS) expect(ritual, beat).toMatch(new RegExp(`this\\.beat\\('${beat}', `));
    expect(ritual).toContain('readonly onBeat?: (beat: StarterRitualBeat, ms: number) => void;');
  });

  // OWNER (2026-12-02, after hearing a sound on every movement): "on ritual there is a lot going on,
  // simplify a bit". Six sounds; the small in-between movements are decided silences.
  it('six movements sound; the small in-between ones are decided silences', () => {
    for (const id of ['ritual.arrive', 'ritual.cut', 'ritual.deal', 'ritual.flip', 'ritual.winner', 'ritual.rise', 'ritual.lock', 'ritual.filed']) {
      const m = SOUND_MOMENTS.find((row) => row.id === id);
      expect(m, id).toBeDefined();
      expect(m!.voice, id).not.toBeNull();
      expect(m!.wired, id).not.toBe(false);
    }
    for (const id of ['ritual.riffle', 'ritual.square', 'ritual.gather', 'ritual.stream']) {
      const m = SOUND_MOMENTS.find((row) => row.id === id);
      expect(m, id).toBeDefined();
      expect(m!.voice, id).toBeNull();
    }
  });

  it('the page hands every beat to the engine, which schedules it on the audio clock', () => {
    // (`settings` is main.ts's live state, read as `app.settings` from code moved to web/src/app/)
    expect(main).toMatch(/onBeat: \(beat, ms\) => \{ if \((?:app\.)?settings\.sound\) sound\.ritual\(beat, ms \/ 1000, /);
    expect(main).toMatch(/onUnlock: \(\) => \{[^}]*sound\.ritualLock\(\)/);
    expect(main).toMatch(/onFiled: \(\) => \{[^}]*sound\.ritualFiled\(\)/);
  });

  // OWNER (2026-12-02): "shuffling should sound more like shuffling, cards more like cards". The
  // shuffle is now a short piece of his own shuffle recording with its rumble taken out (the whole
  // two-second take stays unused, as he asked on 2026-12-01), and every card sound is one of his
  // real card flicks at its natural length.
  it('the shuffle is the real one, short; the cards are real cards', () => {
    const foundry = readFileSync(root('../../scripts/sound-foundry/foundry.py'), 'utf8');
    expect(foundry).toContain("raw_take('card_shuffle_01.mp3')");
    expect(foundry).toMatch(/S\['shuffle'\] = \(loud\(room\(real_shuffle\(\)/);
    for (const set of ['card-', 'draw-', 'deal-', 'throw-']) expect(foundry, set).toMatch(new RegExp(`S\\['${set}' \\+ tag\\] = \\(loud\\((mix\\(\\()?card\\(n, `));
    const rows = (JSON.parse(readFileSync(root('../src/ui/fx-manifest.json'), 'utf8')) as { sounds: Record<string, { seconds: number }> }).sounds;
    expect(rows.shuffle!.seconds).toBeLessThanOrEqual(0.75);
    expect(rows.shuffle!.seconds).toBeGreaterThanOrEqual(0.6);
    // a real card takes 60 to 100 ms to speak
    for (const name of ['draw-a', 'draw-b', 'draw-c']) expect(rows[name]!.seconds, name).toBeGreaterThanOrEqual(0.08);
    for (const name of ['deal-a', 'deal-b', 'deal-c', 'deal-d']) expect(rows[name]!.seconds, name).toBeGreaterThanOrEqual(0.055);
  });
});

describe('painting a Bloom is a sketch, not a landing', () => {
  it('each hex painted is a light rising tap, never the tile\'s own landing note', () => {
    const main = mainSource();
    // stereo (AAA item 1) wraps the tap in sound.from(pan, ...): still the paint tap, heard from its hex
    expect(main).toMatch(/function drawTick\(i: number, key\?: string\) \{\n[^}]*if \(settings\.sound\) sound\.from\([^\n]*\(\) => sound\.paint\(i, /);
    expect(main).not.toMatch(/sound\.grow\(\[pitchLadder/);
    const landing = new Set([PALETTE.land.file, ...(PALETTE.land.also ?? [])]);
    expect(landing.has(PALETTE.paint.file)).toBe(false);
    expect(PALETTE.paint.pitch).toBe('count');
    expect(PALETTE.paint.volume).toBeLessThan(PALETTE.land.volume);
  });
});

describe('the room: tiles and cards share one small space', () => {
  it('the notes of growing and blooming have a short room; keys stay dry', () => {
    for (const name of ['land', 'landTop', 'landTake', 'bloomCard', 'bloom', 'bloomGrand', 'strengthen'] as const) expect((PALETTE[name] as Voice).room ?? 0, name).toBeGreaterThanOrEqual(0.2);
    for (const name of ['key', 'card', 'hex', 'toggleOn', 'toggleOff', 'close', 'undo', 'illegal'] as const) expect((PALETTE[name] as Voice).room ?? 0, name).toBe(0);
  });

  it('it is short: under half a second, and darker than the sound itself', async () => {
    const { ROOM } = await import('../src/ui/recorded.js');
    expect(ROOM.seconds).toBeGreaterThanOrEqual(0.25);
    expect(ROOM.seconds).toBeLessThanOrEqual(0.5);
    expect(ROOM.lowpass).toBeLessThanOrEqual(4500);
  });
});

describe('the first turn waits for the deal', () => {
  it('the turn ring is scheduled after the last card of the deal, never on top of it', () => {
    const main = mainSource();
    expect(main).toMatch(/dealIn\(\(dealSeconds\) => announceTurn\(state\.turnPlayer, undefined, dealSeconds\)\);/);
    // when they start, the ceremony has already said so: their first turn has no ring
    expect(main).toMatch(/if \(tone && settings\.sound && !\(soundDelay > 0 && player !== HUMAN\)\) sound\.turnFor\(player === HUMAN, soundDelay\);/);
  });
});
