// CONTENT STUDIO — the sound of a clip, mixed offline at exact event times.
//
// Only the game's own recorded sounds are used, and they are played by the game's own `RecordedFx`
// (its takes, its tuning, its room and hall). Here it is attached to an OfflineAudioContext instead
// of the speakers: the context is paused at each cue's time, the cue is played, and rendering
// continues, so every sound lands on its exact sample and the result is the same on every run.
// The finished mix is brought to about -14 LUFS with no sample over -1 dBFS (src/studio/loudness.ts).
import { PALETTE, RecordedFx } from '../ui/recorded.js';
import type { PaletteName } from '../ui/recorded.js';
import { MIX_SAMPLE_RATE, fadeEdges, master } from '../../../src/studio/loudness.js';
import type { Mastered } from '../../../src/studio/loudness.js';
import type { SoundCue } from '../../../src/studio/script.js';
import type { SoundScript } from '../../../src/studio/speed.js';
import { BED, bedNotes, foldTail, underlay } from '../../../src/studio/ambience.js';

export const isPaletteName = (name: string): name is PaletteName => Object.prototype.hasOwnProperty.call(PALETTE, name);

type Offline = OfflineAudioContext;

let warmed: Promise<void> | null = null;

/** Decode every take once into the game's shared cache (a second attach then finds them at once). */
export const warmSounds = (): Promise<void> => {
  warmed ??= (async () => {
    const ctx = new OfflineAudioContext(2, MIX_SAMPLE_RATE, MIX_SAMPLE_RATE);
    const fx = new RecordedFx();
    fx.attach(ctx as unknown as AudioContext, ctx.destination);
    const started = performance.now();
    let last = -1;
    let stableSince = started;
    // wait until every take has arrived, or the count has stopped moving (a missing take is quiet)
    while (fx.ready < fx.files.length) {
      await new Promise((r) => setTimeout(r, 60));
      const now = performance.now();
      if (fx.ready !== last) {
        last = fx.ready;
        stableSince = now;
      }
      if (now - stableSince > 2500 || now - started > 20_000) break;
    }
    if (fx.ready === 0) throw new Error('The game sounds did not load.');
  })();
  return warmed;
};

const QUANTUM = 128;

/** Render a script's cues. Returns stereo samples at 48 kHz, exactly as long as the clip. */
export const renderSound = async (script: SoundScript): Promise<Float32Array[]> => {
  await warmSounds();
  const length = Math.ceil((script.durationMs / 1000) * MIX_SAMPLE_RATE);
  const ctx: Offline = new OfflineAudioContext(2, length, MIX_SAMPLE_RATE);
  // the game's own master chain: its level, then its safety compressor
  const out = ctx.createGain();
  out.gain.value = 0.9;
  const guard = ctx.createDynamicsCompressor();
  guard.threshold.value = -6;
  guard.knee.value = 0;
  guard.ratio.value = 20;
  guard.attack.value = 0.003;
  guard.release.value = 0.25;
  out.connect(guard);
  guard.connect(ctx.destination);
  // two players: the game lets one sound ring per layer, and a clip layers two for the big moments
  const buses: Record<'a' | 'b', RecordedFx> = { a: new RecordedFx(), b: new RecordedFx() };
  for (const fx of Object.values(buses)) fx.attach(ctx as unknown as AudioContext, out);

  const play = (cue: SoundCue): void => {
    if (!isPaletteName(cue.name)) return;
    const opts: { delay: number; gain?: number; semis?: number; step?: number; theirs?: boolean } = { delay: Math.max(0, cue.at / 1000 - ctx.currentTime) };
    // the opponent's move: the game's own duller, softer version of the same take
    if (cue.theirs) opts.theirs = true;
    if (cue.gain !== undefined) opts.gain = cue.gain;
    if (cue.semis !== undefined) opts.semis = cue.semis;
    if (cue.step !== undefined) opts.step = cue.step;
    buses[cue.bus ?? 'a'].play(cue.name, opts);
  };
  // group the cues by the render block they start in, and stop the render there to play them
  const groups = new Map<number, SoundCue[]>();
  for (const cue of script.sounds) {
    const frame = Math.floor(((cue.at / 1000) * MIX_SAMPLE_RATE) / QUANTUM) * QUANTUM;
    groups.set(frame, [...(groups.get(frame) ?? []), cue]);
  }
  for (const [frame, cues] of groups) {
    if (frame < QUANTUM) {
      for (const cue of cues) play(cue);
      continue;
    }
    if (frame >= length) continue;
    void ctx.suspend(frame / MIX_SAMPLE_RATE).then(() => {
      for (const cue of cues) play(cue);
      void ctx.resume();
    });
  }
  const buffer = await ctx.startRendering();
  return [new Float32Array(buffer.getChannelData(0)), new Float32Array(buffer.getChannelData(1))];
};

/**
 * THE LONG DARK ROOM the bed is played into: six seconds of decaying noise, a different run for each
 * ear, from fixed seeds, so the same clip always gets the same room.
 */
const bedRoom = (ctx: Offline): AudioBuffer => {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * BED.roomSeconds);
  const ir = ctx.createBuffer(2, len, sr);
  const tau = len / 6.9; // -60 dB at the end
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let seed = ch === 0 ? 0x3d91c7 : 0x7a12e5;
    let energy = 0;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      // the wash swells in over a tenth of a second: a note is felt arriving, never heard struck
      const v = ((seed / 0xffffffff) * 2 - 1) * Math.exp(-i / tau) * Math.min(1, i / (sr * 0.1));
      data[i] = v;
      energy += v * v;
    }
    const norm = 1 / Math.sqrt(energy || 1);
    for (let i = 0; i < len; i++) data[i] = data[i]! * norm;
  }
  return ir;
};

/**
 * THE BED: the game's glass notes an octave down, at about 90 beats a minute, into the long room.
 * Rendered on its own (so its level is set on its own), with the room's tail folded back onto the
 * start: when the clip loops, the bed loops with it.
 */
export const renderBed = async (script: SoundScript): Promise<Float32Array[]> => {
  await warmSounds();
  const loop = Math.ceil((script.durationMs / 1000) * MIX_SAMPLE_RATE);
  const ctx: Offline = new OfflineAudioContext(2, loop + Math.ceil((BED.roomSeconds + 1.5) * MIX_SAMPLE_RATE), MIX_SAMPLE_RATE);
  const input = ctx.createGain();
  // dark and soft: the glass loses its edge before it reaches the room, and the room its rumble after
  const soften = ctx.createBiquadFilter();
  soften.type = 'lowpass';
  soften.frequency.value = 1500;
  soften.Q.value = 0.4;
  const room = ctx.createConvolver();
  room.normalize = false;
  room.buffer = bedRoom(ctx);
  const clear = ctx.createBiquadFilter();
  clear.type = 'highpass';
  clear.frequency.value = 110;
  const dry = ctx.createGain();
  dry.gain.value = 0.12;
  input.connect(soften);
  soften.connect(room).connect(clear).connect(ctx.destination);
  soften.connect(dry).connect(ctx.destination);
  const fx = new RecordedFx();
  fx.attach(ctx as unknown as AudioContext, input);
  for (const note of bedNotes(script.durationMs, script.number)) fx.play(BED.voice, { delay: note.at / 1000, step: note.step, semis: BED.semis, gain: note.gain });
  const buffer = await ctx.startRendering();
  return foldTail([new Float32Array(buffer.getChannelData(0)), new Float32Array(buffer.getChannelData(1))], loop);
};

export type MixOptions = { /** Leave the quiet background notes out. */ bed?: boolean };

/** The finished sound: mixed, brought to the social loudness target, the bed laid under it, edges faded. */
export const mixSound = async (script: SoundScript, o: MixOptions = {}): Promise<Mastered> => {
  const raw = await renderSound(script);
  let done = master(raw, MIX_SAMPLE_RATE);
  if (o.bed !== false) done = underlay(done, await renderBed(script), MIX_SAMPLE_RATE);
  fadeEdges(done.channels, MIX_SAMPLE_RATE, script.loop ? 20 : 10);
  return done;
};
