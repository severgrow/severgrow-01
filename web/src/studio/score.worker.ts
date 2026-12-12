// CONTENT STUDIO — a clip's full music, worked out off the page's thread (src/music/render.ts does
// the work: composing, the voices, their echoes, the room, the record's finish). A long clip is a
// couple of seconds of plain maths, several on a phone; here the page stays free meanwhile.
import { clipScore } from '../../../src/music/render.js';

export type ScoreRequest = { durationMs: number; seed: number; loop: boolean; sampleRate: number };
export type ScoreReply = { channels: Float32Array[] };

self.onmessage = (event: MessageEvent<ScoreRequest>): void => {
  const { durationMs, seed, loop, sampleRate } = event.data;
  const channels = clipScore(durationMs, seed, sampleRate, { loop });
  const reply: ScoreReply = { channels };
  // (the samples are handed over, not copied)
  (self as unknown as { postMessage: (m: ScoreReply, transfer: Transferable[]) => void }).postMessage(reply, channels.map((c) => c.buffer));
};
