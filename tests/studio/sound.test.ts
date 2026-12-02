// CONTENT STUDIO — loudness, the limiter, WAV and ZIP: the maths behind "ready to post".
import { crc32 as nodeCrc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { CEILING_DB, TARGET_LUFS, fadeEdges, integratedLufs, limit, master, peakDb, wavBytes } from '../../src/studio/loudness.js';
import { crc32, zipStore } from '../../src/studio/zip.js';
import { BED, BED_PHRASES, bedNotes, bedTempo, foldTail, underlay } from '../../src/studio/ambience.js';

const SR = 48_000;
const sine = (hz: number, dbfs: number, seconds: number): Float32Array => {
  const a = 10 ** (dbfs / 20);
  return Float32Array.from({ length: Math.round(seconds * SR) }, (_, i) => a * Math.sin((2 * Math.PI * hz * i) / SR));
};
/** Short loud hits with silence between them: what a clip's sound really looks like. */
const hits = (dbfs: number): Float32Array => {
  const out = new Float32Array(SR * 10);
  const a = 10 ** (dbfs / 20);
  for (let hit = 0; hit < 12; hit++) {
    const start = Math.round(hit * 0.8 * SR);
    for (let i = 0; i < SR * 0.25; i++) out[start + i] = a * Math.exp(-i / (SR * 0.05)) * Math.sin((2 * Math.PI * (220 + hit * 40) * i) / SR);
  }
  return out;
};

describe('loudness', () => {
  it('measures the reference tone: 997 Hz at -18 dBFS in both channels reads -18 LUFS', () => {
    const tone = sine(997, -18, 5);
    // BS.1770: a 997 Hz sine at -18 dBFS in one channel reads -21.0; in both, 3 dB more
    expect(integratedLufs([tone], SR)).toBeCloseTo(-21, 0);
    expect(integratedLufs([tone, tone], SR)).toBeCloseTo(-18, 0);
  });

  it('reads silence as silence', () => {
    expect(integratedLufs([new Float32Array(SR * 2)], SR)).toBe(-Infinity);
    expect(master([new Float32Array(SR * 2)], SR).gainDb).toBe(0);
  });

  it('brings a quiet mix and a hot mix to about -14 LUFS', () => {
    for (const level of [-34, -20, -3]) {
      const tone = sine(440, level, 6);
      const out = master([tone, tone], SR);
      expect(out.lufs, `from ${level} dBFS`).toBeGreaterThan(TARGET_LUFS - 0.6);
      expect(out.lufs, `from ${level} dBFS`).toBeLessThan(TARGET_LUFS + 0.6);
    }
  });

  it('never lets a sample past the ceiling, even on sharp hits', () => {
    const mix = hits(-9);
    const out = master([mix, mix], SR);
    expect(out.peakDb).toBeLessThanOrEqual(CEILING_DB + 0.01);
    expect(out.lufs).toBeGreaterThan(-17);
    expect(out.lufs).toBeLessThan(-13);
    for (const c of out.channels) for (let i = 0; i < c.length; i++) expect(Number.isFinite(c[i]!)).toBe(true);
  });

  it('limits without changing what is already under the ceiling', () => {
    const quiet = sine(300, -12, 1);
    const same = limit([quiet], SR)[0]!;
    for (let i = 0; i < quiet.length; i += 97) expect(same[i]).toBeCloseTo(quiet[i]!, 6);
    const loud = sine(300, 0, 1).map((v) => v * 2);
    expect(peakDb(limit([loud], SR))).toBeLessThanOrEqual(CEILING_DB + 0.01);
  });

  it('fades both ends to zero', () => {
    const tone = sine(440, -6, 0.5).map((v) => v + 0.2);
    fadeEdges([tone], SR);
    expect(tone[0]).toBe(0);
    expect(tone[tone.length - 1]).toBe(0);
  });

  it('writes a valid 16-bit WAV header', () => {
    const wav = wavBytes([sine(440, -6, 0.1), sine(440, -6, 0.1)], SR);
    const text = (at: number, n: number): string => String.fromCharCode(...wav.slice(at, at + n));
    const view = new DataView(wav.buffer);
    expect(text(0, 4) + text(8, 8) + text(36, 4)).toBe('RIFFWAVEfmt data');
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(SR);
    expect(view.getUint32(40, true)).toBe(4800 * 2 * 2);
    expect(wav.length).toBe(44 + 4800 * 4);
  });
});

describe('zip', () => {
  it('computes the standard CRC-32', () => {
    const data = new TextEncoder().encode('Small board. Big decisions.');
    expect(crc32(data)).toBe(nodeCrc32(data));
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it('stores every file whole, with a directory a reader can walk', () => {
    const files = [
      { name: 'p014.mp4', data: Uint8Array.from({ length: 5000 }, (_, i) => (i * 31) % 251) },
      { name: 'covers/p014.jpg', data: Uint8Array.from([1, 2, 3, 4]) },
      { name: 'captions.txt', data: new TextEncoder().encode('Puzzle #014 — did you see it?') },
    ];
    const zip = zipStore(files);
    const view = new DataView(zip.buffer);
    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(3);
    let at = view.getUint32(end + 16, true);
    for (const file of files) {
      expect(view.getUint32(at, true)).toBe(0x02014b50);
      const nameLength = view.getUint16(at + 28, true);
      const name = new TextDecoder().decode(zip.slice(at + 46, at + 46 + nameLength));
      const local = view.getUint32(at + 42, true);
      expect(name).toBe(file.name);
      expect(view.getUint32(at + 16, true)).toBe(nodeCrc32(file.data));
      expect(view.getUint32(local, true)).toBe(0x04034b50);
      const start = local + 30 + view.getUint16(local + 26, true);
      expect([...zip.slice(start, start + file.data.length)]).toEqual([...file.data]);
      at += 46 + nameLength;
    }
  });
});

describe('the bed: a few of the game\'s notes, low and far away', () => {
  it('keeps to about 90 beats a minute and fits a whole number of notes into every clip', () => {
    for (let ms = 8_000; ms <= 32_000; ms += 137) {
      const tempo = bedTempo(ms);
      expect(tempo.bpm, `${ms} ms`).toBeGreaterThanOrEqual(BED.bpm * 0.9);
      expect(tempo.bpm, `${ms} ms`).toBeLessThanOrEqual(BED.bpm * 1.1);
      expect(Number.isInteger(tempo.notes)).toBe(true);
      expect(tempo.notes * tempo.noteMs).toBeCloseTo(ms, 6);
    }
  });

  it('plays the game\'s key an octave down, one note every two beats, in a phrase that returns every four bars', () => {
    expect(BED.semis).toBe(-12);
    expect(BED.beatsPerNote * BED.notesPerPhrase).toBe(16); // four bars of four
    const notes = bedNotes(32_000, 0);
    const { noteMs } = bedTempo(32_000);
    for (const n of notes) {
      // only steps the game's nine-note glass set holds
      expect(n.step).toBeGreaterThanOrEqual(0);
      expect(n.step).toBeLessThanOrEqual(8);
      expect(n.at).toBeLessThan(32_000);
      expect(Math.abs(n.at / noteMs - Math.round(n.at / noteMs))).toBeLessThan(0.01);
    }
    // the phrase comes round: slot i and slot i + 8 hold the same note
    const at = (slot: number): number | undefined => notes.find((n) => Math.round(n.at / noteMs) === slot)?.step;
    for (let slot = 0; slot + 8 < bedTempo(32_000).notes; slot++) expect(at(slot + 8)).toBe(at(slot));
    for (const phrase of BED_PHRASES) {
      expect(phrase.length).toBe(BED.notesPerPhrase);
      // sparse and drifting: rests in every phrase, never the same note twice running
      expect(phrase.filter((s) => s < 0).length).toBeGreaterThanOrEqual(2);
      phrase.forEach((s, i) => expect(s < 0 || s !== phrase[(i + 1) % phrase.length]).toBe(true));
    }
  });

  it('is the same every time, and differs from clip to clip', () => {
    expect(bedNotes(15_000, 3)).toEqual(bedNotes(15_000, 3));
    expect(bedNotes(15_000, 1)).not.toEqual(bedNotes(15_000, 2));
  });

  it('folds the room\'s tail back onto the start, so a loop has no seam', () => {
    const long = Float32Array.from({ length: 25 }, (_, i) => i + 1);
    const [folded] = foldTail([long], 10);
    expect(folded!.length).toBe(10);
    expect(folded![0]).toBe(1 + 11 + 21);
    expect(folded![4]).toBe(5 + 15 + 25);
    expect(folded![5]).toBe(6 + 16);
    // nothing is lost: the sum is the same
    expect(folded!.reduce((a, b) => a + b, 0)).toBe(long.reduce((a, b) => a + b, 0));
  });

  it('sits far under the clip: the clip is still at the target and under the ceiling', () => {
    const tone = sine(440, -20, 8);
    const mix = master([tone, tone], SR);
    const wash = sine(110, -6, 8);
    const out = underlay(mix, [wash, wash], SR);
    // quiet: at least 12 dB under the clip, and not so far under that it cannot be heard at all
    expect(BED.lufs).toBeLessThanOrEqual(TARGET_LUFS - 12);
    expect(BED.lufs).toBeGreaterThanOrEqual(TARGET_LUFS - 20);
    expect(Math.abs(out.lufs - TARGET_LUFS)).toBeLessThan(0.4);
    expect(out.peakDb).toBeLessThanOrEqual(CEILING_DB + 0.05);
    // a silent bed changes nothing
    expect(underlay(mix, [new Float32Array(SR * 8)], SR)).toBe(mix);
  });

  it('keeps the bed quiet where the clip is silent, and brings the whole back to the target', () => {
    // what a clip really is: a few loud hits with silence between them
    const main = master([hits(-6), hits(-6)], SR);
    const wash = sine(110, -6, 10);
    const out = underlay(main, [wash, wash], SR);
    // a meter counts the bed's quiet stretches in, so the whole is brought to the target once more
    expect(Math.abs(out.lufs - TARGET_LUFS)).toBeLessThan(0.4);
    expect(out.peakDb).toBeLessThanOrEqual(CEILING_DB + 0.05);
    // between two hits (9.7 s on: nothing but the bed) the level is the bed's own, within 2 dB
    const quiet = out.channels.map((c) => c.slice(Math.round(9.6 * SR), Math.round(10 * SR)));
    const rms = Math.sqrt(quiet[0]!.reduce((n, v) => n + v * v, 0) / quiet[0]!.length);
    expect(20 * Math.log10(rms)).toBeLessThan(BED.lufs + 5);
    expect(20 * Math.log10(rms)).toBeGreaterThan(BED.lufs - 9);
  });
});
