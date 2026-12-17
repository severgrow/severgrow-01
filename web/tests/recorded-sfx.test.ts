// THE RECORDED SOUNDS, NARROWED (owner, 2026-11-05): "narrow down all to nice click and taps ... It's
// okay if the sounds are a bit repetitive ... only short pleasant taps and rings and drops, never play
// 2 at once, add some effect on turn glass"; "don't rotate - group - and certain type of buttons
// should always make a similar sound"; velcro, zip and long takes out; synth stabs out for now; keep
// the coins at the end of a game. OWNER CHANGED THE RULE: this replaces the earlier tests that pinned
// rotating takes, pitch wobble, the 4-copy cap and the stacked stabs.
//
// THE SOUND REWORK, PHASE 2 (owner brief and answers, 2026-12-01). OWNER CHANGED THESE RULES, and the
// tests that pinned the old ones were rewritten here:
//   - "their tile lands" used its own take -> the opponent's moves are the SAME sound, duller, -3 dB;
//   - "only YOUR turn rings; theirs is silent" -> theirs rings too, duller ("make them have sound too");
//   - a Bloom's cards stepped two semitones -> they step along the key (A minor pentatonic);
//   - cascades, the opponent's draw (rustle), the overgrow knock (sparks) and the gold tap (chime) were
//     silent -> each has its one sound now. The generic tick, the lift, thud, rumble, grind and sad
//     stay silent;
//   - the page built its engines with SOUND_REMOVED -> with soundRemoved(), which the /test switch
//     (?sound=on) can lift for one tab.
//
// PHASE 3 (owner, 2026-12-01: "the growing still uses the awful velcro sound bro I hate it ... cards
// dealing should have sounds ... Beautiful sounds only"). OWNER CHANGED THESE RULES, tests rewritten:
//   - "every palette take is one of the owner's takes" -> every file is rendered by the sound foundry
//     into audio/fx/ (generated wood, glass and metal in key; his key, card and stone clicks cleaned);
//   - pitched sounds were one take sped up or slowed -> each note is its own recording in a note set,
//     so a pitch rule picks a NOTE and the playback speed never changes;
//   - every cut was the same take -> Small/Severe is the snap, Big/Huge the snap on a low body;
//   - the win was the coins -> the motif (win / draw / loss); the coins open the Seeds payout;
//   - the turn ring went through the engine's warm room -> it is a designed, dry sound.
//
// ROTATION AND SPECIALS (owner, 2026-12-01: "Expand the library if needed to make sure there's
// rotation of similar sounds for actions that are used often, there's some surprise ones for very
// special moments"). OWNER CHANGED THE RULE of 2026-11-05 ("don't rotate ... not variety"): the
// sounds heard all match long are now small families of near-twins played in turn. Tests that pinned
// "the very same take every time" now pin the rotation: in turn, never the same twice running, the
// same pitch, never random.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { HALL, NOTE_SLOT, PALETTE, RELEASE, RecordedFx, SAME_INSTANT, SOUND_TUNE, THEIRS, VARY, YIELD_FOR, clearSharedTakes, noteIndex, onsetOf, semitones } from '../src/ui/recorded.js';

/** The playback speed of a sound with no pitch of its own: the whole game's tuning (owner: "pitch every sound -1"). */
const TUNED = semitones(SOUND_TUNE);
import type { PaletteName } from '../src/ui/recorded.js';
import { SOUND_REMOVED, Sound } from '../src/ui/sound.js';
import { mainSource } from './helpers/main-source.js';

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const FOLDER = root('../public/audio/fx/');

type Played = { file: string; at: number; offset: number; rate: number; peak: number; warm: boolean; dull: boolean; /** dB of the brightness shelf this voice went through (0: none). */ tone: number; /** The voice's stereo place (null: no panner, the centre). */ pan: number | null; stoppedAt: number | null };
const played: Played[] = [];

class Param {
  value = 0;
  peak = 0;
  setValueAtTime(v: number) { this.value = v; }
  linearRampToValueAtTime(v: number) { this.value = v; this.peak = Math.max(this.peak, v); }
  setTargetAtTime(v: number) { this.value = v; }
  cancelScheduledValues() { /* fake */ }
  exponentialRampToValueAtTime(v: number) { this.value = v; }
}
/** Every low-pass the engine built, with the cut-off it was given (2200 the turn's room, 1800 theirs). */
const filters = new Map<object, Param>();
const cutoffOf = (node: unknown): number | null => (node && filters.has(node as object) ? filters.get(node as object)!.value : null);
/** Every filter's own gain (only a shelf uses it: the touch of brightness of `VARY`). */
const shelves = new Map<object, { type: string; gain: Param }>();
const toneOf = (node: unknown): number => { const f = node ? shelves.get(node as object) : undefined; return f && f.type === 'highshelf' ? f.gain.value : 0; };
class Node_ {
  to: unknown = null;
  connect<T>(d: T) { this.to = d; return d; }
}
/** Every stereo panner the engine built (AAA item 1), with its pan. */
const pans = new Map<object, Param>();
class Panner extends Node_ { pan = new Param(); constructor() { super(); pans.set(this, this.pan); } }
class Buf {
  data: Float32Array;
  // long enough to hold a nine-note set (9 x NOTE_SLOT)
  constructor(public file: string, len = 44100 * 4) { this.data = new Float32Array(len).fill(0.3); }
  get duration() { return this.data.length / 44100; }
  get sampleRate() { return 44100; }
  getChannelData() { return this.data; }
}
class Gain extends Node_ { gain = new Param(); }
class Source extends Node_ {
  buffer: Buf | null = null;
  playbackRate = new Param();
  rec: Played | null = null;
  gainNode: Gain | null = null;
  override connect<T>(d: T) { this.gainNode = d as unknown as Gain; return d; }
  start(at: number, offset = 0) {
    const g = this.gainNode!;
    // A placed sound goes through its panner first; the bus after it is what the voice sounds like.
    const panner = g.to && pans.has(g.to as object) ? (g.to as Panner) : null;
    const dry = panner ? panner.to : g.to;
    this.rec = { file: this.buffer!.file, at, offset, rate: this.playbackRate.value, peak: g.gain.peak, warm: cutoffOf(dry) === 2200, dull: cutoffOf(dry) === THEIRS.lowpass, tone: toneOf(dry), pan: panner ? panner.pan.value : null, stoppedAt: null };
    played.push(this.rec);
  }
  stop(t: number) { if (this.rec && (this.rec.stoppedAt === null || t < this.rec.stoppedAt)) this.rec.stoppedAt = t; }
}
class Ctx {
  currentTime = 0;
  sampleRate = 44100;
  state = 'running';
  destination = new Node_();
  createGain() { return new Gain(); }
  createBufferSource() { return new Source(); }
  createStereoPanner() { return new Panner(); }
  createBiquadFilter() { const n = new Node_() as Node_ & { type: string; frequency: Param; Q: Param; gain: Param }; n.frequency = new Param(); n.Q = new Param(); n.gain = new Param(); filters.set(n, n.frequency); shelves.set(n, n); return n; }
  createConvolver() { return new Node_(); }
  createDynamicsCompressor() { return Object.assign(new Node_(), { threshold: new Param(), knee: new Param(), ratio: new Param(), attack: new Param(), release: new Param() }); }
  createBuffer(_c: number, len: number) { return new Buf('ir', len); }
  async decodeAudioData(bytes: ArrayBuffer) { return new Buf(new TextDecoder().decode(bytes)); }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
}

const engine = async () => {
  clearSharedTakes();
  const fx = new RecordedFx(async (url) => new TextEncoder().encode(url.slice(url.lastIndexOf('/') + 1)).buffer as ArrayBuffer, () => 'x/');
  const ctx = new Ctx();
  const s = new Sound(false, fx);
  (globalThis as unknown as { window: unknown }).window = { AudioContext: class { constructor() { return ctx; } } };
  s.unlock();
  delete (globalThis as unknown as { window?: unknown }).window;
  for (let i = 0; i < 500 && fx.ready < fx.files.length; i++) await new Promise((r) => setTimeout(r, 0));
  played.length = 0;
  return { s, fx, ctx };
};
const last = () => played.at(-1)?.file;
/** Every recording of a voice: its first file and its near-twins. */
const family = (name: PaletteName): string[] => { const v = PALETTE[name] as { file: string; also?: readonly string[] }; return [v.file, ...(v.also ?? [])]; };

beforeEach(() => { played.length = 0; });

describe('the palette: short, fixed takes only', () => {
  it('every palette file is in the repo, rendered by the foundry into audio/fx/', () => {
    const manifest = JSON.parse(readFileSync(root('../src/ui/fx-manifest.json'), 'utf8')) as { sounds: Record<string, unknown> };
    for (const [name, v] of Object.entries(PALETTE)) {
      expect(existsSync(FOLDER + v.file), name).toBe(true);
      expect(v.file.replace('.mp3', '') in manifest.sounds, `${name}: ${v.file} is in the foundry's manifest`).toBe(true);
    }
  });

  it('no velcro, no zip, no gritty, no shaky, no long metal, no slides, no stabs', () => {
    for (const [name, v] of Object.entries(PALETTE)) {
      expect(v.file, name).not.toMatch(/^(velcro|zip|gritty|shaky|metal_big|metal_error|close_slide|chalk|stab_)/);
    }
  });

  it('only the palette\'s files are fetched (about 25), the first-tap keys first', async () => {
    const { fx } = await engine();
    // 64 since the ceremony's sounds (owner, 2026-12-02: "every small movement of it ... should have a sound")
    expect(fx.files.length).toBeLessThanOrEqual(64);
    expect(fx.files[0]).toBe(PALETTE.key.file);
    expect(fx.ready).toBe(fx.files.length);
  });

  it('a take starts where its sound starts, not on the MP3\'s silent lead-in', () => {
    const b = new Buf('x', 4410);
    b.data.fill(0, 0, 1000);
    expect(onsetOf(b as unknown as AudioBuffer)).toBeCloseTo((1000 - 8) / 44100, 5);
  });
});

// OWNER (2026-12-12: "Fix all 10"; finding 9 of the sound audit: the takes meant to vary hardly did, and
// "your turn" was one take played up to fifty times a match). The sounds heard all match long are
// played by a hand: each play sits a little under the sound's own level and is a touch brighter or
// softer, by the voice's own play count. Never the pitch, never a dice roll.
describe('a sound comes from where it happens (stereo, AAA item 1)', () => {
  it('a sound played from a spot on the board is placed there; everything else stays in the centre', async () => {
    const { s, ctx } = await engine();
    ctx.currentTime += 1; s.from(-0.3, () => s.place(4, 9, 0, true));
    ctx.currentTime += 1; s.place(4, 9, 0, true);
    ctx.currentTime += 1; s.press();
    expect(played.map((p) => p.pan)).toEqual([-0.3, null, null]);
  });

  it('the spot belongs to the one call: nested spots come back, and an error does not leave it set', async () => {
    const { s, ctx } = await engine();
    s.from(0.2, () => { ctx.currentTime += 1; s.from(-0.25, () => s.place(4, 9, 0, true)); ctx.currentTime += 1; s.throw(true); });
    expect(() => s.from(0.3, () => { throw new Error('boom'); })).toThrow('boom');
    ctx.currentTime += 1; s.throw(true);
    expect(played.map((p) => p.pan)).toEqual([-0.25, 0.2, null]);
  });

  it('the centre builds no panner, and a placed sound keeps its own colour (theirs stays dull)', async () => {
    const { s, ctx } = await engine();
    const before = pans.size;
    ctx.currentTime += 1; s.from(0, () => s.place(4, 9, 0, true));
    expect(pans.size).toBe(before);
    ctx.currentTime += 1; s.from(0.3, () => s.place(4, 9, 0, false));
    expect(played.at(-1)).toMatchObject({ pan: 0.3, dull: true });
  });

  it('an engine with no stereo (an old browser) still plays every sound, in the centre', async () => {
    const { s, ctx } = await engine();
    (ctx as unknown as { createStereoPanner?: unknown }).createStereoPanner = undefined;
    ctx.currentTime += 1; s.from(0.3, () => s.place(4, 9, 0, true));
    expect(played).toHaveLength(1);
    expect(played[0]!.pan).toBeNull();
  });
});

describe('a hand, not a machine', () => {
  const dB = (v: number) => 20 * Math.log10(v);

  it('the first play is the sound exactly as made; the next ones sit a little under it, each a little different', async () => {
    const { s, ctx } = await engine();
    for (let i = 0; i < 14; i++) { ctx.currentTime += 1; s.press(); }
    const peaks = played.map((p) => p.peak);
    expect(peaks[0]).toBeCloseTo(PALETTE.key.volume, 9);
    for (const [i, v] of peaks.entries()) {
      expect(dB(v / PALETTE.key.volume), `play ${i + 1}`).toBeLessThanOrEqual(1e-9);
      expect(dB(v / PALETTE.key.volume), `play ${i + 1}`).toBeGreaterThanOrEqual(-1.2 - 1e-9);
      expect(dB(v / PALETTE.key.volume)).toBeCloseTo(VARY.level[i % VARY.level.length]!, 6);
    }
    expect(new Set(peaks.slice(0, VARY.level.length).map((v) => v.toFixed(5))).size).toBeGreaterThanOrEqual(5);
    // never the pitch
    expect(new Set(played.map((p) => p.rate))).toEqual(new Set([TUNED]));
  });

  it('a touch brighter, a touch softer: one shared shelf each way, built once, never a filter per sound', async () => {
    const { s, ctx } = await engine();
    const before = shelves.size;
    for (let i = 0; i < 15; i++) { ctx.currentTime += 1; s.press(); }
    expect(played.map((p) => p.tone)).toEqual(Array.from({ length: 15 }, (_, i) => VARY.tone[i % VARY.tone.length]! * VARY.shelf.db));
    expect(played[0]!.tone).toBe(0);
    expect(shelves.size - before).toBe(2);
    for (const p of played) { expect(p.warm).toBe(false); expect(p.dull).toBe(false); }
  });

  it('the same take at the same level and brightness never comes back within forty plays; the pattern is 105 plays long', async () => {
    const { s, ctx } = await engine();
    const seen: string[] = [];
    for (let i = 0; i < 210; i++) { ctx.currentTime += 1; s.press(); const p = played.at(-1)!; seen.push(`${p.file}|${p.peak.toFixed(5)}|${p.tone}`); }
    const lastAt = new Map<string, number>();
    let nearest = Infinity;
    seen.forEach((k, i) => { if (lastAt.has(k)) nearest = Math.min(nearest, i - lastAt.get(k)!); lastAt.set(k, i); });
    expect(nearest).toBeGreaterThanOrEqual(40);
    expect(seen.slice(105)).toEqual(seen.slice(0, 105));
    for (let period = 1; period < 105; period++) expect(seen.slice(period, 105).join() === seen.slice(0, 105 - period).join(), `repeats every ${period}`).toBe(false);
  });

  it('a replay sounds exactly like the first play: a reset restarts the hand', async () => {
    const { s, ctx } = await engine();
    const run = () => { const out: string[] = []; for (let i = 0; i < 9; i++) { ctx.currentTime += 1; s.turnFor(true); const p = played.at(-1)!; out.push(`${p.file}|${p.peak.toFixed(6)}|${p.tone}`); } return out; };
    const first = run();
    expect(new Set(first).size).toBe(9);
    s.reset();
    expect(run()).toEqual(first);
  });

  it('theirs keeps its one filter (dull, never the shelf); the rare, designed sounds never vary', async () => {
    const { s, ctx } = await engine();
    for (let i = 0; i < 6; i++) { ctx.currentTime += 1; s.rustle(); }
    for (const p of played) { expect(p.dull).toBe(true); expect(p.tone).toBe(0); }
    played.length = 0;
    for (let i = 0; i < 4; i++) { ctx.currentTime += 3; s.win(); }
    expect(new Set(played.map((p) => p.peak)).size).toBe(1);
    expect(new Set(played.map((p) => p.tone))).toEqual(new Set([0]));
    played.length = 0;
    for (let i = 0; i < 4; i++) { ctx.currentTime += 3; s.megaBomb(); }
    expect(new Set(played.map((p) => p.peak)).size).toBe(1);
  });

  it('"your turn" is three strikes of the same bowl, in turn', async () => {
    const { s, ctx } = await engine();
    for (let i = 0; i < 6; i++) { ctx.currentTime += 2; s.turnFor(true); }
    expect(played.map((p) => p.file)).toEqual(['turn.mp3', 'turn-b.mp3', 'turn-c.mp3', 'turn.mp3', 'turn-b.mp3', 'turn-c.mp3']);
    expect(new Set(played.map((p) => p.rate))).toEqual(new Set([TUNED]));
  });
});

describe('one kind of button, one sound (no rotation, no wobble)', () => {
  it('a key plays its near-twins in turn: never the same recording twice running, always the same pitch', async () => {
    const { s, ctx } = await engine();
    for (let i = 0; i < 12; i++) { s.press(); ctx.currentTime += 1; }
    const files = played.map((p) => p.file);
    const twins = family('key');
    expect(twins.length).toBeGreaterThanOrEqual(2);
    expect(files).toEqual(Array.from({ length: 12 }, (_, i) => twins[i % twins.length]));
    for (let i = 1; i < files.length; i++) expect(files[i]).not.toBe(files[i - 1]);
    expect(new Set(played.map((p) => p.rate))).toEqual(new Set([TUNED]));
  });

  it('a rotation is a turn, not a dice roll: the same after a reset, and a twin still loading gives way', async () => {
    const { s, fx, ctx } = await engine();
    const run = () => { const out: string[] = []; for (let i = 0; i < 5; i++) { ctx.currentTime += 1; s.draw(false); out.push(last()!); } return out; };
    const first = run();
    s.reset();
    expect(run()).toEqual(first);
    expect(readFileSync(root('../src/ui/recorded.ts'), 'utf8')).not.toMatch(/Math\.random/);
    // a twin that has not arrived: its turn goes to one that has
    (fx as unknown as { buffers: Map<string, unknown> }).buffers.delete(family('draw')[1]!);
    s.reset();
    ctx.currentTime += 1; s.draw(false);
    ctx.currentTime += 1; s.draw(false);
    expect(played.at(-1)!.file).not.toBe(family('draw')[1]);
  });

  it('PLAY, Back and every other key are the same click; the lift is silent', async () => {
    const { s, ctx } = await engine();
    s.primary(); ctx.currentTime += 1; s.back(); ctx.currentTime += 1; s.press(); ctx.currentTime += 1; s.click();
    expect(played).toHaveLength(3);
    for (const p of played) expect(family('key')).toContain(p.file);
  });

  const CASES: [string, (s: Sound) => void, PaletteName][] = [
    ['a card picked', (s) => s.cardSelect(), 'card'],
    ['a hex picked', (s) => s.hexSelect(), 'hex'],
    ['draw from the deck', (s) => s.draw(false), 'draw'],
    ['take the Throw pile', (s) => s.draw(true), 'drawPile'],
    ['throw a card', (s) => s.throw(), 'throw'],
    ['your tile lands', (s) => s.place(3, 9, 0, true), 'land'],
    ['their tile lands (the same take as mine)', (s) => s.place(3, 9, 0, false), 'land'],
    ['the opponent draws', (s) => s.rustle(), 'draw'],
    ['an enemy tile taken', (s) => s.place(3, 9, 0, true, true), 'landTake'],
    ['saved / copied', (s) => s.done(), 'done'],
    ['a Bloom locks in', (s) => s.bloom(), 'bloom'],
    ['your cut', (s) => s.cutMedium(), 'cut'],
    ['your big cut', (s) => s.cutBig(), 'cutBig'],
    ['they cut yours', (s) => s.cutMe(), 'cutMe'],
    ['a Bomb', (s) => s.fruit(), 'bomb'],
    ['a Blast', (s) => s.megaBomb(), 'blast'],
    ['Strengthen', (s) => s.strengthen(), 'strengthen'],
    ['an illegal move', (s) => s.illegal(), 'illegal'],
    ['a switch on', (s) => s.toggle(true), 'toggleOn'],
    ['the deal', (s) => s.shuffle(), 'deal'],
    ['the win: the motif', (s) => s.win(), 'win'],
    ['a rare win: the motif in octaves', (s) => s.win(true), 'winGrand'],
    ['a Bloom of six: the grand ring', (s) => s.bloom(6, true), 'bloomGrand'],
    ['a top-rank tile lands', (s) => s.placeTop(9, 9, 0, true), 'landTop'],
    ['a draw: the motif left hanging', (s) => s.drawGame(), 'drawGame'],
    ['the Surround finish: the heavy cut', (s) => s.sigh(), 'cutBig'],
    ['the loss', (s) => s.lose(), 'lose'],
  ];
  for (const [what, fn, name] of CASES) {
    it(`${what}: ${PALETTE[name].file}`, async () => {
      const { s, ctx } = await engine();
      fn(s);
      ctx.currentTime += 2;
      fn(s);
      expect(played).toHaveLength(2);
      expect(played[0]!.file).toBe(PALETTE[name].file);
      expect(family(name)).toContain(played[1]!.file);
    });
  }

  it('a cut is the dry snap; a Big or Huge cut is the snap on a low body', async () => {
    const { s, ctx } = await engine();
    const files: string[] = [];
    for (const cut of [() => s.cutSmall(), () => s.cutMedium(), () => s.cutBig(), () => s.cutHuge()]) {
      ctx.currentTime += 1;
      cut();
      files.push(last()!);
    }
    expect(files).toEqual([PALETTE.cut.file, PALETTE.cut.file, PALETTE.cutBig.file, PALETTE.cutHuge.file]);
  });

  const noteOf = (p: Played): number => Math.round(p.offset / NOTE_SLOT);

  it('a Bloom\'s tiles: the next note of the key each (a count, not variety), never a faster tape', async () => {
    const { s, ctx } = await engine();
    for (let i = 0; i < 4; i++) { ctx.currentTime += 0.5; s.bloomTile(i, 4, true); }
    for (const p of played) expect(family('bloomCard')).toContain(p.file);
    expect(played.map(noteOf)).toEqual([0, 1, 2, 3]);
    expect(new Set(played.map((p) => p.rate))).toEqual(new Set([TUNED]));
  });

  it('a tile\'s note is its card value: nine notes, each its own recording, the same for both players', async () => {
    const { s, ctx } = await engine();
    for (let v = 1; v <= 9; v++) { ctx.currentTime += 1; s.place(v, 9, 0, true); }
    expect(played.map(noteOf)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(new Set(played.map((p) => p.rate))).toEqual(new Set([TUNED]));
    ctx.currentTime += 1;
    s.place(6, 9, 0, false);
    expect(noteOf(played.at(-1)!)).toBe(5);
    ctx.currentTime += 1;
    s.place(6, 9, 0, true, true);
    expect(family('landTake')).toContain(played.at(-1)!.file);
    expect(noteOf(played.at(-1)!)).toBe(5);
  });

  it('a note never runs into the next one in its file', async () => {
    const { s, ctx } = await engine();
    s.place(4, 9, 0, true);
    const p = played.at(-1)!;
    ctx.currentTime += 1;
    // (played a semitone low it lasts a hair longer, but it reads no further into the file)
    expect((p.stoppedAt! - p.at) * p.rate).toBeLessThanOrEqual(NOTE_SLOT + 0.011);
  });

  it('their tiles falling in my cut: one glass tap per ring, stepping DOWN from high', async () => {
    const { s, ctx } = await engine();
    for (let i = 0; i < 4; i++) { ctx.currentTime += 0.5; s.cascadePop(i); }
    expect(played.map((p) => p.file)).toEqual(Array(4).fill(PALETTE.cutTick.file));
    expect(played.map(noteOf)).toEqual([7, 6, 5, 4]);
  });

  it('a count past the set stays on its last note (it never wraps or squeaks)', () => {
    expect(noteIndex(PALETTE.seedTick, 20)).toBe(8);
    expect(noteIndex(PALETTE.cutTick, 20)).toBe(0);
    expect(noteIndex(PALETTE.gold, null)).toBe(8);
    expect(noteIndex(PALETTE.land, null)).toBe(0);
  });

  it('Seeds count: the coins first, then one glass tick per step, a semitone higher each', async () => {
    const { s, ctx } = await engine();
    for (let step = 0; step < 4; step++) { ctx.currentTime += 0.2; s.seedTick(step, step === 3); }
    expect(played[0]!.file).toBe(PALETTE.coins.file);
    expect(played.slice(1).map((p) => p.file)).toEqual(Array(3).fill(PALETTE.seedTick.file));
  });

  it('the noisy extras stay silent: the generic tick, the lift, thud, rumble, grind, sad, the old turn tone', async () => {
    const { s } = await engine();
    s.tick(); s.click(); s.thud(); s.rumble(); s.grind(); s.sad(); s.turn();
    expect(played).toHaveLength(0);
  });

  it('the same sound again inside its cooldown is skipped (the "no" sound never machine-guns)', async () => {
    const { s, ctx } = await engine();
    s.illegal();
    ctx.currentTime += 0.1;
    s.illegal();
    expect(played).toHaveLength(1);
    ctx.currentTime += 0.3;
    s.illegal();
    expect(played).toHaveLength(2);
  });
});

describe('the whole game is tuned by one number', () => {
  // OWNER (2026-12-01, after hearing the set): "Can you pitch every sound -1".
  // OWNER CHANGED THE RULE (2026-12-03): "take every sound in game, in replays, in studio, and pitch
  // everything down by -2 semitones". Two more: the whole set is now three semitones under the
  // foundry's pitch (it was one).
  it('every sound plays three semitones down: keys, cards, tiles, hits, the motif', async () => {
    expect(SOUND_TUNE).toBe(-3);
    const { s, ctx } = await engine();
    for (const cue of [() => s.press(), () => s.cardSelect(), () => s.draw(false), () => s.place(4, 9, 0, true), () => s.fruit(true), () => s.megaBomb(true), () => s.win(), () => s.turnFor(true)]) {
      ctx.currentTime += 2;
      cue();
      expect(played.at(-1)!.rate).toBeCloseTo(semitones(-3), 9);
    }
  });
  it('a voice with its own shift keeps it on top (the Throw-pile draw is still a third under the deck draw)', async () => {
    const { s, ctx } = await engine();
    s.draw(false);
    ctx.currentTime += 1;
    s.draw(true);
    expect(played[1]!.rate / played[0]!.rate).toBeCloseTo(semitones(-4), 9);
  });
});

describe('the opponent: the same sound, duller and 3 dB softer, never another pitch', () => {
  const PAIRS: [string, (s: Sound, mine: boolean) => void][] = [
    ['a tile lands', (s, mine) => s.place(5, 9, 0, mine)],
    ['a draw', (s, mine) => (mine ? s.draw(false) : s.rustle())],
    ['a throw', (s, mine) => s.throw(mine)],
    ['a Bloom tile', (s, mine) => s.bloomTile(2, 4, mine)],
    ['a Bomb', (s, mine) => s.fruit(mine)],
    ['a Blast', (s, mine) => s.megaBomb(mine)],
    ['Strengthen', (s, mine) => s.strengthen(7, mine)],
  ];
  const FAMILY: Record<string, PaletteName> = { 'a tile lands': 'land', 'a draw': 'draw', 'a throw': 'throw', 'a Bloom tile': 'bloomCard', 'a Bomb': 'bomb', 'a Blast': 'blast', Strengthen: 'strengthen' };
  for (const [what, fn] of PAIRS) {
    it(what, async () => {
      const { s, ctx } = await engine();
      fn(s, true);
      const mine = played.at(-1)!;
      ctx.currentTime += 2;
      // (2026-12-12: a frequent sound's level now varies a little from play to play, `VARY`; the
      // 3 dB is between the SAME play, mine and theirs, so the hand starts again before theirs)
      s.reset();
      fn(s, false);
      const theirs = played.at(-1)!;
      // the same sound: one of the same family of near-twins
      expect(family(FAMILY[what]!)).toContain(mine.file);
      expect(family(FAMILY[what]!)).toContain(theirs.file);
      expect(theirs.rate).toBeCloseTo(mine.rate, 6);
      expect(theirs.offset).toBeCloseTo(mine.offset, 6);
      expect(theirs.peak / mine.peak).toBeCloseTo(THEIRS.gain, 3);
      expect(mine.dull).toBe(false);
      expect(theirs.dull).toBe(true);
    });
  }
  it('3 dB softer is a gain of about 0.71', () => {
    expect(20 * Math.log10(THEIRS.gain)).toBeCloseTo(-3, 6);
  });
});

// OWNER (2026-12-02): "a bit chaotic ... make sure big sounds have a nice tail". The old rule (owner,
// 2026-11-05: "new one cuts the old", every new sound cut whatever was ringing in 8 ms) is replaced:
// one sound per LAYER, a release instead of a chop, and a big sound is never stopped by a small one.
// OWNER (2026-12-02): "make the bloom sounds more unpredictable ... find another 3 tricks how to make
// the whole sound system a bit more creative and fun". The rules these replace: a Bloom's tiles were
// always the next note of the key, a count was a ladder, a gold hex was one tap.
describe('playful sound', () => {
  const noteAt = (p: Played) => Math.round((p.offset - 0) / NOTE_SLOT);

  it('a Bloom tile plays the note its tune gives it; with no tune it is the next note of the key', async () => {
    const { s, ctx } = await engine();
    for (const [i, step] of [3, 1, 4, 6].entries()) { ctx.currentTime += 0.5; s.bloomTile(i, 4, true, step); }
    expect(played.map(noteAt)).toEqual([3, 1, 4, 6]);
    played.length = 0;
    for (let i = 0; i < 3; i++) { ctx.currentTime += 0.5; s.bloomTile(i, 3, true); }
    expect(played.map(noteAt)).toEqual([0, 1, 2]);
  });

  it('the sketch hums the same notes on glass', async () => {
    const { s, ctx } = await engine();
    for (const [i, step] of [3, 1, 4].entries()) { ctx.currentTime += 0.3; s.paint(i, step); }
    expect(played.map(noteAt)).toEqual([3, 1, 4]);
    for (const p of played) expect(p.file).toBe(PALETTE.paint.file);
  });

  it('Seeds are counted as a figure: two up, one back', async () => {
    const { s, ctx } = await engine();
    for (let step = 1; step <= 6; step++) { ctx.currentTime += 0.2; s.seedTick(step, false); }
    expect(played.map(noteAt)).toEqual([2, 1, 3, 2, 4, 3]);
  });

  it('a gold hex answers with one, two, then three rising notes, all ending on the top note, over the tile', async () => {
    const { s, ctx } = await engine();
    const counts: number[] = [];
    for (let turn = 0; turn < 3; turn++) {
      played.length = 0;
      ctx.currentTime += 5;
      s.place(4, 9, 0, true);
      s.chime(0.08);
      const gold = played.filter((p) => p.file === PALETTE.gold.file);
      counts.push(gold.length);
      expect(noteAt(gold.at(-1)!)).toBe(8);
      // the tile's own note is not taken over by its sparkle
      expect(played[0]!.stoppedAt!).toBeGreaterThan(ctx.currentTime + 0.3);
    }
    expect(counts).toEqual([1, 2, 3]);
  });
});

describe('who gives way to whom', () => {
  it('a big sound rings out: a key and a tile played under a win do not stop it', async () => {
    const { s, ctx } = await engine();
    s.win();
    ctx.currentTime += 0.1;
    s.press();
    ctx.currentTime += 0.1;
    s.place(3, 9, 0, true);
    expect(played).toHaveLength(3);
    // its own natural end (the fake take is 4 s long), not the moment the key arrived
    expect(played[0]!.stoppedAt!).toBeGreaterThan(1);
  });

  it('on the same layer the newer sound takes over, with a release and never a chop', async () => {
    const { s, ctx } = await engine();
    s.place(3, 9, 0, true);
    ctx.currentTime += 0.1;
    s.place(5, 9, 0, true);
    expect(played[0]!.stoppedAt!).toBeGreaterThanOrEqual(0.1 + RELEASE.soft);
    expect(played[0]!.stoppedAt!).toBeLessThan(0.1 + RELEASE.soft + 0.01);
    expect(RELEASE.soft).toBeGreaterThanOrEqual(0.05);
  });

  it('one big sound into the next: a slower hand-over', async () => {
    const { s, ctx } = await engine();
    s.bloom(3);
    ctx.currentTime += 0.5;
    s.win();
    expect(played[0]!.stoppedAt!).toBeGreaterThanOrEqual(0.5 + RELEASE.moment);
    expect(played[0]!.stoppedAt!).toBeLessThan(0.5 + RELEASE.moment + 0.01);
    expect(RELEASE.moment).toBeGreaterThan(RELEASE.soft);
  });

  it('a louder layer takes over from a quieter one (a cut over a ringing tile)', async () => {
    const { s, ctx } = await engine();
    s.place(3, 9, 0, true);
    ctx.currentTime += 0.1;
    s.cutBig();
    expect(played[0]!.stoppedAt!).toBeLessThan(0.1 + RELEASE.soft + 0.01);
  });

  it('two in the same instant: the more important one keeps it (a Bloom card over its tile)', async () => {
    const { s, ctx } = await engine();
    ctx.currentTime = 5;
    s.bloomTile(0, 3, true);
    s.place(3, 9, 0, true);
    expect(played).toHaveLength(1);
    expect(family('bloomCard')).toContain(played[0]!.file);
    // ...and a key in the same instant is dropped under a cut
    ctx.currentTime = 9;
    s.cutBig();
    s.press();
    expect(played.at(-1)!.file).toBe(PALETTE.cutBig.file);
    // after the instant the key plays, and the cut rings on under it
    ctx.currentTime += SAME_INSTANT + 0.01;
    s.press();
    expect(family('key')).toContain(played.at(-1)!.file);
    expect(played.at(-2)!.stoppedAt!).toBeGreaterThan(9 + 1);
  });

  it('a small extra never talks over a big sound that has only just begun (the lead chime after a Bloom)', async () => {
    const { s, ctx } = await engine();
    s.bloom(5);
    ctx.currentTime += 0.3;
    s.lead();
    expect(played).toHaveLength(1);
    ctx.currentTime += YIELD_FOR + 8;
    s.lead();
    expect(played.at(-1)!.file).toBe(PALETTE.lead.file);
  });

  it('the big sounds are sent to the long tail; keys and cards are not', () => {
    for (const name of ['bloom', 'bloomGrand', 'win', 'winGrand', 'lose', 'drawGame', 'start', 'bomb', 'blast', 'cutBig', 'cutHuge', 'lock', 'landTop', 'turn', 'matchFound'] as const) {
      expect((PALETTE[name] as { tail?: number }).tail ?? 0, name).toBeGreaterThanOrEqual(0.2);
    }
    for (const name of ['key', 'card', 'hex', 'draw', 'throw', 'dealCard', 'land', 'paint'] as const) expect((PALETTE[name] as { tail?: number }).tail ?? 0, name).toBe(0);
    expect(HALL.seconds).toBeGreaterThanOrEqual(1);
    expect(HALL.seconds).toBeLessThanOrEqual(1.8);
    expect(HALL.lowpass).toBeLessThanOrEqual(3200);
  });
});

describe('the turn ring', () => {
  it('both turns ring: mine warm, theirs the same ring duller and softer', async () => {
    const { s, ctx } = await engine();
    s.turnFor(false);
    const theirs = played.at(-1)!;
    ctx.currentTime += 3;
    s.turnFor(true);
    const mine = played.at(-1)!;
    // (2026-12-12: the ring is three strikes of the same bowl, played in turn)
    expect(family('turn')).toContain(theirs.file);
    expect(family('turn')).toContain(mine.file);
    expect(theirs.rate).toBeCloseTo(mine.rate, 6);
    expect(theirs.dull).toBe(true);
    expect(theirs.peak).toBeLessThan(mine.peak);
  });

  it('the ring is a designed sound: dry, at its own pitch, and nothing else is filtered when it is mine', async () => {
    const { s, ctx } = await engine();
    s.turnFor(true);
    const ring = played.at(-1)!;
    ctx.currentTime += 3;
    expect(ring.warm).toBe(false);
    expect(ring.dull).toBe(false);
    expect(ring.rate).toBe(TUNED);
  });
});

describe('the page', () => {
  // OWNER RULE CHANGE (2026-11-18: "hide the sound button for now -- and sound is disabled in total
  // for now -- needs a rework"): the one gate is set; the engines are still built with the recordings,
  // so turning it back on is that one constant.
  // OWNER (2026-12-02): "Sound on for players": the one constant is flipped back.
  it('sound is on, and every engine is built with the recordings through the one gate', () => {
    expect(SOUND_REMOVED).toBe(false);
    for (const file of ['../src/main.ts', '../src/online/live/mount.ts']) {
      expect(file === '../src/main.ts' ? mainSource() : readFileSync(root(file), 'utf8'), file).toMatch(/new Sound\(soundRemoved\(\), (new RecordedFx\(\)|recorded)\)/);
    }
  });

  it('every key is the same click, the planet\'s and every sheet\'s included (not cards or tiles)', () => {
    const main = mainSource();
    expect(main).toContain(`const anyKey = (el: Element): boolean => !!el.closest(BUTTON_SELECTOR)`);
    // (2026-12-12: a Close key answers with the close sound in place of the click; every other key is the click)
    expect(main).toMatch(/if \(anyKey\(el\)\) \{ if \(isCloseKey\(el\)\) sound\.close\(\); else sound\.press\(\); \}/);
  });

  it('muted: nothing plays', async () => {
    const { s } = await engine();
    s.enabled = false;
    s.press(); s.place(); s.win(); s.turnFor(true);
    expect(played).toHaveLength(0);
  });

  const html = readFileSync(root('../index.html'), 'utf8');
  const hiddenBlock = (marker: string) => {
    const before = html.slice(0, html.indexOf(marker));
    const opened = Math.max(before.lastIndexOf('<div id="music-removed" hidden'), before.lastIndexOf('<div id="music-volume-removed" hidden'));
    const closed = Math.max(before.lastIndexOf('</div><!-- /music-removed -->'), before.lastIndexOf('</div><!-- /music-volume-removed -->'));
    return opened > closed;
  };
  // OWNER CHANGED THE CONTROL (2026-12-13): the sound switch and the effects volume slider are one
  // Sound fader now (web/tests/fader.test.ts).
  it('Settings shows the Sound fader and Test sound; music stays hidden', () => {
    for (const m of ['id="sound-fader-row"', 'id="test-sound"']) { expect(html, m).toContain(m); expect(hiddenBlock(m), m).toBe(false); }
    for (const m of ['data-setting="music"', 'data-volume="musicVolume"']) expect(hiddenBlock(m), m).toBe(true);
  });
});

// DEBUG PASS (2026-11-18), P3: with sound off for now (SOUND_REMOVED), a player whose own setting was
// still "on" kept downloading and decoding the warm-up recordings at every boot, because the page's
// warm-up read the player's switch instead of the engine's gate. The engine owns the gate.
describe('the warm-up follows the engine gate', () => {
  it('a removed engine never warms its recordings, whatever the player switch says', () => {
    let warmed = 0;
    const rec = { warm: () => { warmed++; } } as unknown as ConstructorParameters<typeof Sound>[1];
    const off = new Sound(true, rec);
    off.enabled = true;            // the player's own switch, still "on" from before
    off.warm();
    expect(warmed).toBe(0);
    const on = new Sound(false, rec);
    on.enabled = true;
    on.warm();
    expect(warmed).toBe(1);
  });
  it('the page warms through the engine, not around it', () => {
    const main = mainSource();
    expect(main).not.toMatch(/recorded\.warm\(\)/);
    // and only after the first reveal, so the warm-up never competes with the planet's first paint
    expect(main).toMatch(/if \(document\.documentElement\.dataset\.startup === 'waiting'\) window\.addEventListener\('futasaku:startup-visible', later, \{ once: true \}\);/);
  });
});

describe('the deal sounds like the hand it deals', () => {
  it('one card per card, on the audio clock, swelling to a firmer last card', async () => {
    for (const n of [4, 7]) {
      const { s } = await engine();
      for (let i = 0; i < n; i++) s.dealCard(i, n, 0.3 + i * 0.08);
      expect(played).toHaveLength(n);
      played.forEach((p, i) => expect(p.at).toBeCloseTo(0.3 + i * 0.08, 6));
      for (let i = 1; i < n; i++) {
        expect(played[i]!.file).not.toBe(played[i - 1]!.file);
        expect(played[i]!.peak).toBeGreaterThan(played[i - 1]!.peak);
      }
      for (const p of played) expect(family('dealCard')).toContain(p.file);
    }
  });

  it('the page plays it card by card in dealIn, and the one-cue deal only when nothing animates', () => {
    const main = mainSource();
    expect(main).toMatch(/sound\.dealCard\(i, dealt\.length, /);
    // (`handSettled` and `settings` are main.ts's live state; code moved to web/src/app/ reads and
    // writes them as `app.handSettled` / `app.settings`)
    expect(main).toMatch(/handSettled = true; if \((?:app\.)?settings\.sound\) sound\.shuffle\(\); afterScheduled\?\.\(0\.3\); return;/);
  });
});

describe('special sounds are rare by construction', () => {
  it('a Bloom under five tiles keeps the ordinary ring; a 9 that captures keeps the capture', async () => {
    const { s, ctx } = await engine();
    s.bloom(4, true);
    expect(last()).toBe(PALETTE.bloom.file);
    ctx.currentTime += 2;
    s.placeTop(9, 9, 0, true, true);
    expect(family('landTake')).toContain(last());
    ctx.currentTime += 2;
    s.placeTop(8, 9, 0, true);
    expect(family('land')).toContain(last());
  });

  it('taking the lead cannot ring twice within eight seconds', async () => {
    const { s, ctx } = await engine();
    s.lead();
    ctx.currentTime += 3;
    s.lead();
    expect(played).toHaveLength(1);
    ctx.currentTime += 6;
    s.lead();
    expect(played).toHaveLength(2);
  });
});

// OWNER (2026-12-02): the ceremony has a sound for every movement, started by its own beats; painting
// a Bloom is a light rising tap (measured in the real game: it replayed the tile's landing note on
// every hex); and the first turn's ring waits for the deal.
describe('the ceremony, the paint tap and the first turn', () => {
  const one = (name: PaletteName) => PALETTE[name].file;

  it('six sounds, each placed inside its movement on the audio clock; the small movements are quiet', async () => {
    const { s, ctx } = await engine();
    const run = (beat: Parameters<Sound['ritual']>[0], seconds: number, mine = true) => { played.length = 0; ctx.currentTime += 5; s.ritual(beat, seconds, mine); return played.map((p) => ({ file: p.file, late: +(p.at - ctx.currentTime).toFixed(3), dull: p.dull })); };
    expect(run('arrive', 0.32)).toEqual([{ file: one('deckDown'), late: 0.147, dull: false }]);
    expect(run('cut', 0.14)).toEqual([{ file: one('shuffle'), late: 0, dull: false }]);
    const deal = run('deal', 0.37);
    expect(deal).toHaveLength(2);
    expect(family('draw')).toContain(deal[0]!.file);
    expect(deal.map((d) => d.dull)).toEqual([false, true]);
    expect(deal[1]!.late - deal[0]!.late).toBeCloseTo(0.07, 3);
    expect(run('flip', 0.37)).toEqual([{ file: one('flip'), late: 0.111, dull: false }]);
    expect(run('rise', 0.59)).toEqual([{ file: one('rise'), late: 0, dull: false }]);
    // simplified (owner, 2026-12-02: "on ritual there is a lot going on, simplify a bit")
    for (const quiet of ['riffle', 'square', 'gather', 'stream'] as const) expect(run(quiet, 0.3), quiet).toEqual([]);
  });

  it('the shuffle is one sound that runs at the ceremony\'s own speed', async () => {
    const { s, ctx } = await engine();
    s.ritual('cut', 0.14); ctx.currentTime += 3;
    s.ritual('cut', 0.14 * 1.16); ctx.currentTime += 3;
    s.ritual('cut', 0.14 * 0.82);
    const [normal, slow, fast] = played.map((p) => p.rate);
    expect(normal).toBeCloseTo(TUNED, 6);
    expect(slow! / normal!).toBeCloseTo(1 / 1.16, 3);
    expect(fast! / normal!).toBeCloseTo(1 / 0.82, 3);
  });

  it('who starts is the same two notes: clear when it is me, duller when it is them', async () => {
    const { s, ctx } = await engine();
    s.ritual('winner', 0.28, true); ctx.currentTime += 3; s.ritual('winner', 0.28, false);
    expect(played.map((p) => [p.file, p.dull])).toEqual([[one('start'), false], [one('start'), true]]);
  });

  it('the lock and the deck landing on the pile', async () => {
    const { s, ctx } = await engine();
    s.ritualLock(); ctx.currentTime += 3; s.ritualFiled();
    expect(played.map((p) => p.file)).toEqual([one('lock'), one('deckDown')]);
  });

  it('painting: one light tap per hex, each a note higher, never a landing note', async () => {
    const { s, ctx } = await engine();
    for (let i = 0; i < 6; i++) { s.paint(i); ctx.currentTime += 0.2; }
    expect(played).toHaveLength(6);
    for (const p of played) expect(p.file).toBe(one('paint'));
    for (const p of played) expect(family('land')).not.toContain(p.file);
    for (let i = 1; i < 6; i++) expect(played[i]!.offset).toBeGreaterThan(played[i - 1]!.offset);
    expect(played[0]!.peak).toBeLessThan(PALETTE.land.volume);
  });

  it('the first turn\'s ring can be scheduled after the deal', async () => {
    const { s, ctx } = await engine();
    ctx.currentTime = 10;
    s.turnFor(true, 0.9);
    expect(played).toHaveLength(1);
    expect(played[0]!.file).toBe(one('turn'));
    expect(played[0]!.at).toBeCloseTo(10.9, 6);
  });

  it('my own throw is heard: the pat when the pile catches it (no extra flick: owner, "simplify")', async () => {
    const { s } = await engine();
    s.throw(true);
    expect(family('throw')).toContain(played[0]!.file);
    const main = mainSource();
    // (`settings` is main.ts's live state; code moved to web/src/app/ reads it as `app.settings`)
    // (heard from the Throw pile since the stereo pass, AAA item 1: `sound.from(throwPan, ...)`)
    expect(main).toMatch(/thudPile\(pileEl, f, motionOn\(\), INTERFACE_MOTION\.easeOpen\);\n[^\n]*\n\s*if \((?:app\.)?settings\.sound\) sound\.from\(throwPan, \(\) => sound\.throw\(true\)\);/);
    expect(main).not.toMatch(/sound\.throwStart/);
  });

  it('the lead chime is for taking the lead from them, never for the first tile of a match', () => {
    const main = mainSource();
    expect(main).toMatch(/if \(lead === 'taken' && (?:app\.)?settings\.sound && start\[1\] > 0\) sound\.lead\(\);/);
  });

  it('a voice with a room keeps its dry path: mine straight out, theirs through the dull bus', async () => {
    const { s, ctx } = await engine();
    s.place(3, 9, 0, true); ctx.currentTime += 2; s.place(3, 9, 0, false);
    expect(played.map((p) => p.dull)).toEqual([false, true]);
    expect(played.every((p) => !p.warm)).toBe(true);
  });
});
