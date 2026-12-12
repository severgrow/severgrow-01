// CONTENT STUDIO — the exporter: a script in, a post-ready MP4 out, in the browser.
//
// Nothing here runs in real time. A virtual clock steps through the clip one frame at a time
// (frame i is painted at i / fps seconds, whatever the computer's speed), each painted frame goes
// to the browser's own H.264 encoder (WebCodecs), the sound is mixed offline, and a small muxer
// (mp4-muxer, loaded only on this page) writes the file. The same code runs in desktop Chrome and
// in the headless Chromium the command-line exporter drives.
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { drawCover, drawFrame, loadArt } from './render.js';
import type { StudioArt } from './render.js';
import { matchReplayFilm } from '../replay/film-calibration.js';
import { mixSound } from './audio.js';
import { MIX_SAMPLE_RATE, wavBytes } from '../../../src/studio/loudness.js';
import { FRAME } from '../../../src/studio/script.js';
import { GRID_WINDOW } from '../../../src/studio/cover.js';
import type { ClipScript } from '../../../src/studio/script.js';
import { cleanSpeed, frameCount, frameTime, soundAtSpeed } from '../../../src/studio/speed.js';
import { aacSpecificConfig } from '../../../src/studio/share.js';

export type ExportOptions = {
  fps?: 30 | 60;
  /** No sound track at all (to add a trending sound in the app). */
  silent?: boolean;
  /** Leave out the quiet background notes (the game's own notes, low, in a long room). */
  bed?: boolean;
  /** Add the quiet melody over the background notes (owner, 2026-12-11). */
  melody?: boolean;
  /** The full music instead of those two (owner, 2026-12-12: src/music). */
  score?: boolean;
  /** How fast the clip plays (src/studio/speed.ts): 1 is the usual speed. */
  speed?: number;
  onProgress?: (fraction: number, label: string) => void;
  /** Art that is already loaded at export size (the batch reuses nothing; this is for tests). */
  art?: StudioArt;
};

export type ExportResult = {
  mp4: Uint8Array;
  /** The cover picture, as a JPEG: 1080 x 1920, made for the profile grid (src/studio/cover.ts). */
  cover: Uint8Array;
  /** The middle 3:4 of it (1080 x 1440), exactly what a profile grid keeps, for an upload box that asks for 3:4. */
  coverGrid: Uint8Array;
  frames: number;
  fps: number;
  /** 'aac' when the sound is in the file; 'none' for a silent export; 'wav' when this browser
   *  cannot encode AAC and the sound is returned beside the video instead. */
  sound: 'aac' | 'none' | 'wav';
  wav: Uint8Array | null;
  lufs: number | null;
  peakDb: number | null;
};

export type ExportSupport = { video: boolean; aac: boolean; reason: string };

const videoConfig = (fps: number): VideoEncoderConfig => ({
  // High profile; level 4.0 carries 1080 x 1920 at 30 fps, level 4.2 at 60
  codec: fps > 30 ? 'avc1.64002a' : 'avc1.640028',
  width: FRAME.w,
  height: FRAME.h,
  bitrate: fps > 30 ? 14_000_000 : 10_000_000,
  framerate: fps,
  latencyMode: 'quality',
  avc: { format: 'avc' },
});

const audioConfig: AudioEncoderConfig = { codec: 'mp4a.40.2', sampleRate: MIX_SAMPLE_RATE, numberOfChannels: 2, bitrate: 192_000 };

/** Can this browser make the file? Desktop Chrome can; where it cannot, the page says so plainly. */
export const exportSupport = async (): Promise<ExportSupport> => {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return { video: false, aac: false, reason: 'This browser cannot encode video. Export on a computer, in Chrome.' };
  let video = false;
  let aac = false;
  try {
    video = (await VideoEncoder.isConfigSupported(videoConfig(30))).supported === true;
  } catch {
    video = false;
  }
  try {
    aac = typeof AudioEncoder !== 'undefined' && (await AudioEncoder.isConfigSupported(audioConfig)).supported === true;
  } catch {
    aac = false;
  }
  return { video, aac, reason: video ? (aac ? '' : 'This browser cannot write AAC sound, so the sound is saved beside the video as a WAV file.') : 'This browser cannot encode H.264 video. Export on a computer, in Chrome.' };
};

const jpeg = (canvas: HTMLCanvasElement): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('could not make the cover picture'));
      else void blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)));
    }, 'image/jpeg', 0.92);
  });

/** Paint the cover at full size (the game's own grain strength: a still picture meets no video encoder). */
const paintCover = (script: ClipScript, art: StudioArt): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = FRAME.w;
  canvas.height = FRAME.h;
  const g = canvas.getContext('2d', { alpha: false })!;
  drawCover(g, script, art);
  return canvas;
};
/** The rows of a cover a profile grid keeps, as a picture of their own. */
const gridCut = (cover: HTMLCanvasElement): HTMLCanvasElement => {
  const win = GRID_WINDOW.threeFour;
  const canvas = document.createElement('canvas');
  canvas.width = FRAME.w;
  canvas.height = win.bottom - win.top;
  canvas.getContext('2d', { alpha: false })!.drawImage(cover, 0, -win.top);
  return canvas;
};

/** The cover picture: the clip's own parts, laid out for the profile grid (not its first frame). */
export const coverOf = async (script: ClipScript, art: StudioArt): Promise<Uint8Array> => jpeg(paintCover(script, art));

/** Make the MP4. Throws with a plain message when this browser cannot. */
export const exportClip = async (script: ClipScript, o: ExportOptions = {}): Promise<ExportResult> => {
  const fps = o.fps ?? 30;
  const speed = cleanSpeed(o.speed);
  const progress = o.onProgress ?? (() => undefined);
  const support = await exportSupport();
  if (!support.video) throw new Error(support.reason);

  progress(0, 'Drawing the board');
  const art = o.art ?? (await loadArt(script, 1800));
  const canvas = document.createElement('canvas');
  canvas.width = FRAME.w;
  canvas.height = FRAME.h;
  const g = canvas.getContext('2d', { alpha: false })!;
  const coverCanvas = paintCover(script, art);
  const cover = await jpeg(coverCanvas);
  const coverGrid = await jpeg(gridCut(coverCanvas));

  progress(0.02, o.silent ? 'Encoding' : 'Mixing the sound');
  const mixed = o.silent ? null : await mixSound(soundAtSpeed(script, speed), { bed: o.bed !== false, melody: o.melody === true, score: o.score === true });
  const withAac = !!mixed && support.aac;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: FRAME.w, height: FRAME.h, frameRate: fps },
    ...(withAac ? { audio: { codec: 'aac' as const, sampleRate: MIX_SAMPLE_RATE, numberOfChannels: 2 } } : {}),
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let failed: Error | null = null;
  const video = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      failed = e;
    },
  });
  video.configure(videoConfig(fps));

  // A codec can smooth away a grain this fine. The game's replay videos measure, once per encoder,
  // how much the grain must be lifted on key frames and on the frames between them so the finished
  // file shows it as the game does; a clip uses the same measurement (and the plain grain if the
  // browser cannot make it).
  const film = await matchReplayFilm(canvas, videoConfig(fps), (gain) => drawFrame(g, script, art, 0, { film: gain })).catch(() => ({ key: 1, frame: 1 }));

  // the same script, played at the chosen speed: fewer or more frames of it, and the last one is the first
  const frames = frameCount(script, speed, fps);
  const micros = 1_000_000 / fps;
  for (let i = 0; i < frames; i++) {
    if (failed) throw failed;
    const keyFrame = i % (fps * 2) === 0;
    // THE VIRTUAL CLOCK: frame i is the clip at exactly i / fps seconds
    drawFrame(g, script, art, frameTime(script, speed, fps, i), { film: keyFrame ? film.key : film.frame });
    const frame = new VideoFrame(canvas, { timestamp: Math.round(i * micros), duration: Math.round(micros) });
    video.encode(frame, { keyFrame });
    frame.close();
    if (video.encodeQueueSize > 6) await new Promise<void>((r) => video.addEventListener('dequeue', () => r(), { once: true }));
    if (i % 5 === 0) {
      progress(0.05 + 0.85 * (i / frames), `Encoding frame ${i + 1} of ${frames}`);
      await new Promise<void>((r) => setTimeout(r, 0));
    }
  }
  await video.flush();
  video.close();
  if (failed) throw failed;

  if (mixed && withAac) {
    progress(0.92, 'Adding the sound');
    // The track's description is written here, not taken from the encoder: WebKit's AudioEncoder has
    // been reported to describe its own AAC wrongly (src/studio/share.ts), and the bytes are fixed by
    // the format asked for (AAC-LC, the mix rate, two channels). Chrome's are the same two bytes.
    const description = aacSpecificConfig(MIX_SAMPLE_RATE, 2);
    const audio = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta?.decoderConfig ? { ...meta, decoderConfig: { ...meta.decoderConfig, description } } : meta),
      error: (e) => {
        failed = e;
      },
    });
    audio.configure(audioConfig);
    const [left, right] = mixed.channels as [Float32Array, Float32Array];
    const step = 4800;
    for (let at = 0; at < left.length; at += step) {
      const n = Math.min(step, left.length - at);
      const planar = new Float32Array(n * 2);
      planar.set(left.subarray(at, at + n), 0);
      planar.set(right.subarray(at, at + n), n);
      const data = new AudioData({ format: 'f32-planar', sampleRate: MIX_SAMPLE_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((at / MIX_SAMPLE_RATE) * 1_000_000), data: planar });
      audio.encode(data);
      data.close();
    }
    await audio.flush();
    audio.close();
    if (failed) throw failed;
  }
  muxer.finalize();
  progress(1, 'Done');
  return {
    mp4: new Uint8Array(target.buffer),
    cover,
    coverGrid,
    frames,
    fps,
    sound: !mixed ? 'none' : withAac ? 'aac' : 'wav',
    wav: mixed && !withAac ? wavBytes(mixed.channels, MIX_SAMPLE_RATE) : null,
    lufs: mixed ? Math.round(mixed.lufs * 10) / 10 : null,
    peakDb: mixed ? Math.round(mixed.peakDb * 10) / 10 : null,
  };
};
