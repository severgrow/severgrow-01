// THE DOT'S FACE AND ITS VOICE (owner, 2026-12-31: "display should feel like opponent, referee and a fun spectator at once,
// ultra quick, helpful, fun and have personality of the dot we created").
import { describe, expect, it } from 'vitest';
import { FACE_FRAMES, faceDuration } from '../src/player/led-face.js';
import { ART_COLS } from '../src/player/led-art.js';
import { ART_MARK, ledLayout, ledMotifFrames, ledMotifOnce } from '../src/player/led-cells.js';
import { FLAVOUR_POOLS, FlavourDeck, RIVAL_POOLS, beatsOf, flavourGate } from '../src/player/led-flavour.js';

const pools = [...Object.entries(FLAVOUR_POOLS), ...Object.entries(RIVAL_POOLS)];

describe('the faces', () => {
  it('are short, play once and fill the glass\'s own grid', () => {
    for (const [name, frames] of Object.entries(FACE_FRAMES)) {
      expect(ledMotifFrames(name as 'grin')).toBe(frames);
      expect(ledMotifOnce(name as 'grin')).toBe(true);
      expect(faceDuration(name as 'grin'), name).toBeLessThanOrEqual(1700);
      expect(new Set(frames).size, `${name}: few pictures, kept once each`).toBeLessThanOrEqual(8);
      for (const f of frames) {
        const rows = f.slice(ART_MARK.length).split('/');
        expect(rows).toHaveLength(7);
        for (const row of rows) expect(row).toHaveLength(ART_COLS);
        expect(ledLayout(f).dots.length, `${name} never goes dark`).toBeGreaterThan(8);
      }
    }
  });
  it('two eyes the same, about the middle of the glass, when it looks straight at you', () => {
    const rows = FACE_FRAMES.grin.at(-1)!.slice(1).split('/');
    for (const row of rows) expect(row).toBe([...row].reverse().join(''));
  });
  it('the eyes are ivory: green and red stay the referee\'s numbers', () => {
    for (const frames of Object.values(FACE_FRAMES)) for (const f of frames) {
      const tones = new Set(ledLayout(f).dots.map((d) => d.tone));
      expect(tones.has('ivory')).toBe(true);
      expect(tones.has('green') || tones.has('red') || tones.has('amber')).toBe(false);
    }
  });
});

describe('the voice', () => {
  it('every beat of every line stands whole on the glass, three beats at most', () => {
    for (const [kind, pool] of pools) for (const line of pool.lines) {
      const beats = beatsOf(line);
      expect(beats.join(' '), 'nothing is lost').toBe(line);
      expect(beats.length, `${kind}: ${line}`).toBeLessThanOrEqual(3);
      for (const beat of beats) expect(beat.length, `${kind}: ${line}`).toBeLessThanOrEqual(8);
    }
  });
  it('a pause is a beat', () => {
    expect(beatsOf('GG. RESPECT.')).toEqual(['GG.', 'RESPECT.']);
    expect(beatsOf('NOTHING PERSONAL')).toEqual(['NOTHING', 'PERSONAL']);
    expect(beatsOf('MINE NOW')).toEqual(['MINE NOW']);
  });
  it('faces and lines take turns, and a reaction is one of the two', () => {
    const deck = new FlavourDeck(), got: string[] = [];
    for (let i = 0; got.length < 12 && i < 5000; i++) {
      const kind = i % 2 ? 'bloom' : 'cut-theirs', key = `t:${i}`;
      if (!flavourGate(key)) continue;
      const r = deck.draw(kind, FLAVOUR_POOLS[kind], key);
      if (r) got.push('face' in r ? 'face' : 'line');
    }
    for (let i = 1; i < got.length; i++) expect(got[i]).not.toBe(got[i - 1]);
  });
  it('speaks in its own ivory', () => {
    for (const [, pool] of pools) expect(pool.tone).toBe('ivory');
  });
});
