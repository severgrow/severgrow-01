// CONTENT STUDIO — a clip's melody, worked out off the page's thread (src/studio/synth.ts does the
// work: composing, the voice, its echo, the room). A long clip is a second or more of plain maths,
// several on a phone; here the page stays free meanwhile.
import { leadLayer } from '../../../src/studio/synth.js';

export type LeadRequest = { durationMs: number; seed: number; pick: number; sampleRate: number };
export type LeadReply = { channels: Float32Array[] | null };

self.onmessage = (event: MessageEvent<LeadRequest>): void => {
  const { durationMs, seed, pick, sampleRate } = event.data;
  const channels = leadLayer(durationMs, { seed, pick }, sampleRate);
  const reply: LeadReply = { channels };
  // (the samples are handed over, not copied)
  (self as unknown as { postMessage: (m: LeadReply, transfer: Transferable[]) => void }).postMessage(reply, channels ? channels.map((c) => c.buffer) : []);
};
