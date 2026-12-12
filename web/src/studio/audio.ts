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
import { BED, bedNotes, bedTempo, foldTail, underlay, underscore } from '../../../src/studio/ambience.js';
import type { ScoreLayer } from '../../../src/studio/ambience.js';
import { LEAD, leadSeed } from '../../../src/studio/melody.js';
import { LEAD_TAIL, leadLayer } from '../../../src/studio/synth.js';
import type { LeadReply, LeadRequest } from './lead.worker.js';
import { roomImpulse } from '../../../src/studio/room.js';
import { SCORE_LUFS, clipScore } from '../../../src/music/render.js';
import type { ScoreReply, ScoreRequest } from './score.worker.js';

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
 * ear, from fixed seeds, so the same clip always gets the same room (src/studio/room.ts holds the
 * numbers: the melody is set in the very same room).
 */
const bedRoom = (ctx: Offline): AudioBuffer => {
  const [left, right] = roomImpulse(ctx.sampleRate, BED.roomSeconds);
  const ir = ctx.createBuffer(2, left.length, ctx.sampleRate);
  ir.getChannelData(0).set(left);
  ir.getChannelData(1).set(right);
  return ir;
};

/**
 * THE BED: the game's glass notes an octave down, at about 90 beats a minute, into the long room.
 * Rendered on its own (so its level is set on its own), with the room's tail folded back onto the
 * start: when the clip loops, the bed loops with it.
 */
export const renderBed = async (script: SoundScript, o: { breathe?: boolean } = {}): Promise<Float32Array[]> => {
  await warmSounds();
  const loop = Math.ceil((script.durationMs / 1000) * MIX_SAMPLE_RATE);
  const ctx: Offline = new OfflineAudioContext(2, loop + Math.ceil(MUSIC_TAIL * MIX_SAMPLE_RATE), MIX_SAMPLE_RATE);
  bedGraph(ctx, ctx.destination, script, o.breathe === true);
  const buffer = await ctx.startRendering();
  return foldTail([new Float32Array(buffer.getChannelData(0)), new Float32Array(buffer.getChannelData(1))], loop);
};

/** How long after the clip the music's render runs on: the room's six seconds and a little more (the lead's tail is the same). */
const MUSIC_TAIL = LEAD_TAIL;

/** The bed's own graph, playing into `out`. `breathe`: see `bedBreath`. */
const bedGraph = (ctx: Offline, out: AudioNode, script: SoundScript, breathe: boolean): void => {
  const input = ctx.createGain();
  // dark and soft: the glass loses its edge before it reaches the room, and the room its rumble after
  const soften = ctx.createBiquadFilter();
  soften.type = 'lowpass';
  soften.frequency.value = 1500;
  soften.Q.value = 0.4;
  // WITH THE MELODY ON the bed breathes: its filter opens and closes a third of an octave, slowly,
  // once every four bars or so, in whole turns of the clip (so a loop still has no seam)
  if (breathe) soften.frequency.setValueCurveAtTime(bedBreath(script.durationMs, ctx.length / MIX_SAMPLE_RATE), 0, ctx.length / MIX_SAMPLE_RATE);
  const room = ctx.createConvolver();
  room.normalize = false;
  room.buffer = bedRoom(ctx);
  const clear = ctx.createBiquadFilter();
  clear.type = 'highpass';
  clear.frequency.value = 110;
  const dry = ctx.createGain();
  dry.gain.value = 0.12;
  input.connect(soften);
  soften.connect(room).connect(clear).connect(out);
  soften.connect(dry).connect(out);
  const fx = new RecordedFx();
  fx.attach(ctx as unknown as AudioContext, input);
  for (const note of bedNotes(script.durationMs, script.number)) fx.play(BED.voice, { delay: note.at / 1000, step: note.step, semis: BED.semis, gain: note.gain });
};

/** The bed's filter cutoff over a whole render: a slow cosine around its resting 1500 Hz, darkest on the downbeat. */
const bedBreath = (durationMs: number, seconds: number): Float32Array => {
  const { notes } = bedTempo(durationMs);
  const turns = Math.max(1, Math.round(notes / BED.notesPerPhrase));
  const period = durationMs / 1000 / turns;
  const points = Math.max(2, Math.ceil(seconds * 20));
  return Float32Array.from({ length: points }, (_, i) => 1500 * 2 ** (-0.3 * Math.cos((2 * Math.PI * ((i / (points - 1)) * seconds)) / period)));
};

/**
 * THE LEAD (owner, 2026-12-11): one quiet melody over the bed, composed for this clip
 * (src/studio/melody.ts), played on the analog-style voice with its tape echo (src/studio/synth.ts)
 * and set in the SAME long room as the bed (src/studio/room.ts), so the two are heard in one space.
 * Null when the clip is too short to hold a phrase.
 *
 * All of it is plain maths, not a second browser render: two rooms rendering side by side do not
 * give the same samples twice on the iPhone's engine (measured in WebKit: the bed came out 6 dB
 * different), and one after the other they doubled the wait. This way the same clip gets the same
 * melody, sample for sample, in every browser. It is worked out off the page's thread
 * (lead.worker.ts), so the page stays free; where a worker cannot start, here on the page instead.
 */
export const renderLeadLayer = (script: SoundScript): Promise<Float32Array[] | null> => {
  const request: LeadRequest = { durationMs: script.durationMs, seed: leadSeed(script), pick: script.number, sampleRate: MIX_SAMPLE_RATE };
  const here = (): Float32Array[] | null => leadLayer(request.durationMs, { seed: request.seed, pick: request.pick }, request.sampleRate);
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./lead.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(here());
      return;
    }
    const end = (layer: Float32Array[] | null): void => {
      worker.terminate();
      resolve(layer);
    };
    worker.onmessage = (event: MessageEvent<LeadReply>): void => end(event.data.channels);
    worker.onerror = (): void => end(here());
    worker.postMessage(request);
  });
};

/**
 * THE FULL MUSIC (owner, 2026-12-12): the score of src/music for this clip: its own bed, the melody,
 * a pad and a pluck taking turns, a key change when the clip is long enough, and the record's
 * finish over all of it. Plain maths, worked out off the page's thread (score.worker.ts); where a
 * worker cannot start, here on the page instead. The same clip always gets the same music.
 */
export const renderScoreLayer = (script: SoundScript): Promise<Float32Array[]> => {
  const request: ScoreRequest = { durationMs: script.durationMs, seed: leadSeed(script), loop: script.loop !== false, sampleRate: MIX_SAMPLE_RATE };
  const here = (): Float32Array[] => clipScore(request.durationMs, request.seed, request.sampleRate, { loop: request.loop });
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./score.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(here());
      return;
    }
    const end = (layer: Float32Array[]): void => {
      worker.terminate();
      resolve(layer);
    };
    worker.onmessage = (event: MessageEvent<ScoreReply>): void => end(event.data.channels);
    worker.onerror = (): void => end(here());
    worker.postMessage(request);
  });
};

export type MixOptions = {
  /** Leave the quiet background notes out. */
  bed?: boolean;
  /** Add the melody over them (off unless asked for). */
  melody?: boolean;
  /** The full music instead of those two (off unless asked for). */
  score?: boolean;
};

/** The finished sound: mixed, brought to the social loudness target, the bed (and the melody, when asked for) laid under it, edges faded. */
export const mixSound = async (script: SoundScript, o: MixOptions = {}): Promise<Mastered> => {
  // THE SCORE (the melody is on): bed and lead as one, each at its own level, both stepping back
  // under the clip's sounds; the bed breathes. A clip too short for a phrase has no lead and is
  // mixed as always. ONE THING AFTER ANOTHER, never side by side: on the iPhone's engine the
  // browser's own render of a room changes when anything else is working at the same moment
  // (measured in WebKit: the same clip twice came out 18 dB apart with the melody's thread running
  // beside it, and identical to -130 dB in turn).
  // THE FULL MUSIC takes the place of both: one layer, already balanced and finished, laid under the
  // clip's sounds at its own level and stepping back under them like the score above.
  const score = o.score === true ? await renderScoreLayer(script) : null;
  const lead = !score && o.melody === true ? await renderLeadLayer(script) : null;
  const raw = await renderSound(script);
  let done = master(raw, MIX_SAMPLE_RATE);
  if (score) done = underscore(done, [{ channels: score, lufs: SCORE_LUFS }], MIX_SAMPLE_RATE, { loop: script.loop });
  else if (lead) {
    const layers: ScoreLayer[] = [];
    if (o.bed !== false) layers.push({ channels: await renderBed(script, { breathe: true }), lufs: BED.lufs });
    layers.push({ channels: lead, lufs: LEAD.lufs });
    done = underscore(done, layers, MIX_SAMPLE_RATE, { loop: script.loop });
  } else if (o.bed !== false) done = underlay(done, await renderBed(script), MIX_SAMPLE_RATE);
  fadeEdges(done.channels, MIX_SAMPLE_RATE, script.loop ? 20 : 10);
  return done;
};
