// THE GAME'S MUSIC, written off the page's thread: one 32-second section of the endless score at a
// time (src/music/render.ts does the work: composing, the voices, their echoes, the room, the
// record's finish). A section is a second or two of plain maths, several on a phone; the page never
// waits for it.
//
// The game gets the score's in-game mode (style 'game'; owner, 2026-12-12): keys the game's taps
// belong to, sparser, the tune further back, so the game's own sounds have the room; and a new key
// area and mood every chapter of four sections (owner, 2026-12-13).
import { streamSection } from '../../../src/music/render.js';

/** `run` is handed back unchanged: the player throws away answers to a run it has left. */
export type SectionRequest = { run: number; seed: number; index: number; sampleRate: number };
export type SectionReply = { run: number; index: number; seconds: number; channels: [Float32Array, Float32Array] };

self.onmessage = (event: MessageEvent<SectionRequest>): void => {
  const { run, seed, index, sampleRate } = event.data;
  const { channels, seconds } = streamSection(seed, index, sampleRate, { style: 'game' });
  const reply: SectionReply = { run, index, seconds, channels };
  // (the samples are handed over, not copied)
  (self as unknown as { postMessage: (m: SectionReply, transfer: Transferable[]) => void }).postMessage(reply, channels.map((c) => c.buffer));
};
