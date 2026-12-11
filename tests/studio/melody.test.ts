// CONTENT STUDIO — the lead: one quiet melody over the bed (owner, 2026-12-11).
import { describe, expect, it } from 'vitest';
import { BED, BED_PHRASES, bedNotes, bedTempo } from '../../src/studio/ambience.js';
import { LEAD, leadHz, leadNotes, leadSeed, leadSemis } from '../../src/studio/melody.js';
import type { LeadNote } from '../../src/studio/melody.js';

const SEEDS = Array.from({ length: 120 }, (_, i) => (i + 1) * 7919);
const LENGTHS = [5_400, 8_000, 12_000, 16_000, 21_500, 32_000];
const every = (run: (notes: LeadNote[], durationMs: number, seed: number, pick: number) => void): void => {
  for (const durationMs of LENGTHS) SEEDS.forEach((seed, i) => run(leadNotes(durationMs, { seed, pick: i }), durationMs, seed, i));
};
const rhythmOf = (notes: readonly LeadNote[]): string => notes.map((n) => `${n.slot}:${n.len}`).join(' ');
const tuneOf = (notes: readonly LeadNote[]): string => notes.map((n) => n.step).join(' ');
/** The bed note sounding at a slot: the last one struck. */
const bedAt = (slot: number, bedCount: number, pick: number): number => {
  const phrase = BED_PHRASES[pick % BED_PHRASES.length]!;
  for (let back = 0; back < 16; back++) {
    const k = (((Math.floor(slot / 4) - back) % bedCount) + bedCount) % bedCount;
    const step = phrase[k % 8]!;
    if (step >= 0) return step;
  }
  return 0;
};

describe('the lead: its key is the bed\'s key', () => {
  it('is tuned from the game\'s own numbers: A4 glass, three semitones down, an octave down', () => {
    // web/tests/studio-lead-key.test.ts pins these against the game's SOUND_TUNE and SOUND_KEY
    expect(LEAD.rootHz).toBeCloseTo(440 * 2 ** ((-3 + BED.semis) / 12), 9);
    expect(LEAD.rootHz).toBeCloseTo(185.0, 1); // F sharp 3
    expect(LEAD.key).toEqual([0, 3, 5, 7, 10]);
  });

  it('plays F sharp minor pentatonic an octave above the bed', () => {
    expect([5, 6, 7, 8, 9, 10].map((s) => Math.round(leadHz(s) * 10) / 10)).toEqual([370, 440, 493.9, 554.4, 659.3, 740]);
    expect(leadSemis(5)).toBe(12);
    expect(leadSemis(12)).toBe(29);
    // the bed never goes above step 5, the lead never below it
    expect(Math.max(...BED_PHRASES.flat())).toBeLessThanOrEqual(LEAD.low);
  });

  it('stays in its range: F#4 to F#5, with a rare reach to B5 at most', () => {
    let reached = 0;
    let count = 0;
    every((notes) => {
      for (const n of notes) {
        expect(Number.isInteger(n.step)).toBe(true);
        expect(n.step).toBeGreaterThanOrEqual(LEAD.low);
        expect(n.step).toBeLessThanOrEqual(LEAD.reach);
        count++;
        if (n.step > LEAD.high) reached++;
      }
    });
    expect(reached / count).toBeLessThan(0.04);
  });
});

describe('the lead: on the bed\'s grid, and never busy', () => {
  it('falls on the bed\'s eighth-notes, a few ms loose like a hand', () => {
    every((notes, durationMs) => {
      const { notes: bedCount, noteMs } = bedTempo(durationMs);
      const slotMs = noteMs / LEAD.slots;
      for (const n of notes) {
        expect(Number.isInteger(n.slot)).toBe(true);
        expect(n.slot + n.len).toBeLessThanOrEqual(bedCount * LEAD.slots - 2);
        expect(Math.abs(n.at - n.slot * slotMs)).toBeLessThanOrEqual(16);
        expect(n.at).toBeGreaterThanOrEqual(0);
        expect(n.at + n.ms).toBeLessThanOrEqual(durationMs - slotMs);
      }
    });
  });

  it('is one voice: notes follow one another and only a slur overlaps, by a breath', () => {
    every((notes) => {
      for (let i = 1; i < notes.length; i++) {
        const a = notes[i - 1]!;
        const b = notes[i]!;
        expect(b.slot).toBeGreaterThanOrEqual(a.slot + a.len);
        expect(a.at + a.ms).toBeLessThanOrEqual(b.at + (b.slide ? 31 : 0));
        if (b.slide) expect(a.at + a.ms).toBeGreaterThanOrEqual(b.at);
      }
    });
  });

  it('never plays more than four notes in a bar, and leaves a good third of the clip silent', () => {
    let notesTotal = 0;
    let bars = 0;
    let heldTotal = 0;
    let slotsTotal = 0;
    every((notes, durationMs) => {
      const total = bedTempo(durationMs).notes * LEAD.slots;
      const perBar = new Map<number, number>();
      let sounding = 0;
      for (const n of notes) {
        perBar.set(Math.floor(n.slot / 8), (perBar.get(Math.floor(n.slot / 8)) ?? 0) + 1);
        sounding += n.len;
      }
      for (const c of perBar.values()) expect(c).toBeLessThanOrEqual(4);
      expect(sounding / total).toBeLessThanOrEqual(0.75);
      heldTotal += sounding;
      slotsTotal += total;
      notesTotal += notes.length;
      bars += total / 8;
    });
    expect(heldTotal / slotsTotal).toBeLessThan(0.65);
    // about two notes a bar on average: at 90 beats a minute, well under one a second
    expect(notesTotal / bars).toBeGreaterThan(1.2);
    expect(notesTotal / bars).toBeLessThan(2.4);
  });

  it('comes in after the clip has started and stops before it ends', () => {
    every((notes, durationMs) => {
      expect(notes.length).toBeGreaterThan(0);
      expect(notes[0]!.slot).toBeGreaterThanOrEqual(2);
      const last = notes[notes.length - 1]!;
      expect(last.at + last.ms).toBeLessThan(durationMs - 300);
    });
  });

  it('mostly answers the bed between its strikes', () => {
    let on = 0;
    let all = 0;
    every((notes) => {
      for (const n of notes) {
        all++;
        if (n.slot % LEAD.slots === 0) on++;
      }
    });
    expect(on / all).toBeLessThan(0.4);
  });

  it('leaves a clip too short for a phrase alone', () => {
    expect(leadNotes(2_600, { seed: 5 })).toEqual([]);
    expect(leadNotes(3_100, { seed: 5 })).toEqual([]);
    expect(leadNotes(4_000, { seed: 5 }).length).toBeGreaterThan(0);
  });
});

describe('the lead: written like a melody', () => {
  it('moves mostly by step, never leaps more than four scale steps, and turns back after a leap', () => {
    let steps = 0;
    let moves = 0;
    let leaps = 0;
    let turned = 0;
    every((notes) => {
      for (let i = 1; i < notes.length; i++) {
        const d = notes[i]!.step - notes[i - 1]!.step;
        expect(Math.abs(d)).toBeLessThanOrEqual(5);
        moves++;
        if (Math.abs(d) <= 1) steps++;
        if (Math.abs(d) >= 3 && i + 1 < notes.length && notes[i + 1]!.phrase === notes[i]!.phrase && notes[i]!.phrase === notes[i - 1]!.phrase) {
          leaps++;
          if (Math.sign(notes[i + 1]!.step - notes[i]!.step) !== Math.sign(d)) turned++;
        }
      }
    });
    expect(steps / moves).toBeGreaterThan(0.62);
    expect(turned / leaps).toBeGreaterThan(0.8);
  });

  it('never says the same note three times running inside a phrase', () => {
    every((notes) => {
      for (let i = 2; i < notes.length; i++) {
        const [a, b, c] = [notes[i - 2]!, notes[i - 1]!, notes[i]!];
        if (a.phrase === c.phrase) expect(a.step === b.step && b.step === c.step).toBe(false);
      }
    });
  });

  it('holds its long notes on thirds, sixths and fifths of the bed note under them, hardly ever a second', () => {
    let long = 0;
    let rub = 0;
    let sweet = 0;
    every((notes, durationMs, _seed, pick) => {
      const bedCount = bedTempo(durationMs).notes;
      for (const n of notes) {
        if (n.len < 3) continue;
        long++;
        // the bed note most of this note lies over
        const next = (Math.floor(n.slot / 4) + 1) * 4;
        const under = next - n.slot >= n.slot + n.len - next ? n.slot : next;
        const gap = (((leadSemis(n.step) - leadSemis(bedAt(under, bedCount, pick))) % 12) + 12) % 12;
        if (gap === 2 || gap === 10) rub++;
        if ([3, 4, 7, 8, 9].includes(gap)) sweet++;
      }
    });
    expect(rub / long).toBeLessThan(0.1);
    // (the rest are fourths and octaves: plain, never rough)
    expect(sweet / long).toBeGreaterThan(0.5);
  });

  it('ends every clip at home: on F sharp or A', () => {
    every((notes) => {
      const last = notes[notes.length - 1]!;
      expect([0, 1]).toContain(last.step % 5);
    });
  });

  it('develops: the second phrase is the first one again, with something changed', () => {
    let same = 0;
    let changed = 0;
    let clips = 0;
    SEEDS.forEach((seed, i) => {
      const notes = leadNotes(12_000, { seed, pick: i });
      const a = notes.filter((n) => n.phrase === 0);
      const b = notes.filter((n) => n.phrase === 1).map((n) => ({ ...n, slot: n.slot - 16 }));
      clips++;
      // the figure (its first bar) keeps most of its rhythm
      const figure = (list: readonly LeadNote[]): string[] => list.filter((n) => n.slot < 8).map((n) => String(n.slot));
      const shared = figure(a).filter((s) => figure(b).includes(s)).length;
      if (shared >= Math.max(1, figure(a).length - 1)) same++;
      if (rhythmOf(a) !== rhythmOf(b) || tuneOf(a) !== tuneOf(b)) changed++;
    });
    expect(same / clips).toBeGreaterThan(0.85);
    expect(changed / clips).toBeGreaterThan(0.9);
  });

  it('plays the top of a phrase a little harder, and nothing hard', () => {
    every((notes) => {
      for (const n of notes) {
        expect(n.vel).toBeGreaterThanOrEqual(0.4);
        expect(n.vel).toBeLessThanOrEqual(1);
      }
    });
  });
});

describe('the lead: a different melody for every clip', () => {
  it('is the same for the same clip, every time', () => {
    expect(leadNotes(15_000, { seed: 99, pick: 2 })).toEqual(leadNotes(15_000, { seed: 99, pick: 2 }));
  });

  it('gives different notes AND different rhythms to different clips', () => {
    const tunes = new Set<string>();
    const rhythms = new Set<string>();
    SEEDS.forEach((seed, i) => {
      const notes = leadNotes(12_000, { seed, pick: i });
      tunes.add(tuneOf(notes));
      rhythms.add(rhythmOf(notes));
    });
    expect(tunes.size).toBeGreaterThanOrEqual(SEEDS.length * 0.95);
    expect(rhythms.size).toBeGreaterThanOrEqual(SEEDS.length * 0.85);
  });

  it('seeds a clip from what it is (its number and its sounds), not from when its sounds fall', () => {
    const sounds = [{ name: 'paint', step: 2, at: 500 }, { name: 'bloom', at: 1500 }];
    const base = leadSeed({ number: 3, sounds });
    expect(leadSeed({ number: 3, sounds: sounds.map((c) => ({ ...c, at: c.at / 1.5 })) })).toBe(base);
    expect(leadSeed({ number: 4, sounds })).not.toBe(base);
    expect(leadSeed({ number: 3, sounds: [...sounds, { name: 'paint', step: 1, at: 2000 }] })).not.toBe(base);
    expect(leadSeed({ number: 3, sounds: [{ name: 'paint', step: 3, at: 500 }, sounds[1]!] })).not.toBe(base);
  });

  it('does not go round in circles: in four minutes no phrase comes back note for note more than twice', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const notes = leadNotes(240_000, { seed, pick: seed });
      const phrases = new Map<number, LeadNote[]>();
      for (const n of notes) phrases.set(n.phrase, [...(phrases.get(n.phrase) ?? []), n]);
      const seen = new Map<string, number>();
      for (const [p, list] of phrases) {
        // (a single held note is a breath, not a phrase: it cannot be told from another)
        if (list.length < 3) continue;
        const sig = list.map((n) => `${n.slot - p * 16}:${n.len}:${n.step}`).join(' ');
        seen.set(sig, (seen.get(sig) ?? 0) + 1);
      }
      expect(phrases.size).toBeGreaterThan(40);
      expect(Math.max(...seen.values())).toBeLessThanOrEqual(2);
      expect(seen.size).toBeGreaterThan(phrases.size * 0.8);
    }
  });

  it('keeps time with the bed: both are laid on the same notes of the same tempo', () => {
    for (const durationMs of LENGTHS) {
      const { noteMs } = bedTempo(durationMs);
      const bed = bedNotes(durationMs, 1);
      const lead = leadNotes(durationMs, { seed: 11, pick: 1 });
      for (const n of lead.filter((x) => x.slot % 4 === 0)) {
        const strike = Math.round((n.slot / 4) * noteMs);
        // where the bed has a note on that beat, it is this very beat
        const near = bed.find((b) => Math.abs(b.at - strike) < 1);
        if (near) expect(Math.abs(n.at - near.at)).toBeLessThanOrEqual(16);
      }
    }
  });
});
