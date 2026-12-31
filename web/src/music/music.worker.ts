// THE GAME'S MUSIC, written off the page's thread: one 32-second section of the endless score at a
// time (src/music/render.ts does the work: composing, the voices, their echoes, the room, the
// record's finish). A section is a second or two of plain maths, several on a phone; the page never
// waits for it.
//
// The game gets the score's in-game mode (style 'game'; owner, 2026-12-12): keys the game's taps
// belong to, sparser, the tune further back, so the game's own sounds have the room; and a new key
// area and mood every chapter of four sections (owner, 2026-12-13).
//
// With the band (switches.ts BAND_LIVE) the page also says how every section so far was cued (src/music/place.ts:
// where the player is decides it), and gets two short answers with each section: what the music says to a good
// moment and to a bad one, in the key of the moment.
import { streamAnswers, streamSection } from '../../../src/music/render.js';
import type { Cue } from '../../../src/music/place.js';

/** `run` is handed back unchanged: the player throws away answers to a run it has left. */
export type SectionRequest = { run: number; seed: number; index: number; sampleRate: number; /** With the band: the cue of every section so far, this one last. */ line?: readonly Cue[] };
export type SectionReply = {
  run: number; index: number; seconds: number; channels: [Float32Array, Float32Array];
  /** When the melody's notes begin, ms into the section: the page's lights keep time with them. */
  notes?: number[];
  /** One beat, in seconds. */
  beat?: number;
  /** The lift, then the fall, one channel, each half of it (render.ts streamAnswers). */
  answers?: Float32Array;
};

self.onmessage = (event: MessageEvent<SectionRequest>): void => {
  const { run, seed, index, sampleRate, line } = event.data;
  const { channels, seconds, notes, beat } = streamSection(seed, index, sampleRate, { style: 'game', ...(line ? { line } : {}) });
  const answers = line ? streamAnswers(seed, line, sampleRate) : null;
  const reply: SectionReply = { run, index, seconds, channels, notes, beat, ...(answers ? { answers } : {}) };
  // (the samples are handed over, not copied)
  (self as unknown as { postMessage: (m: SectionReply, transfer: Transferable[]) => void }).postMessage(reply, [...channels, ...(answers ? [answers] : [])].map((c) => c.buffer));
};
