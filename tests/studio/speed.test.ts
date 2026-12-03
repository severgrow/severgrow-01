// CONTENT STUDIO — the speed of a clip.
//
// Owner, 2026-12-03: "add an option in studio ... to be able to control the speed if that isn't too
// complicated", and: "it's okay if some clips are 30-40s too".
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Moment } from '../../src/studio/moments.js';
import { momentsFor } from '../../src/studio/planner.js';
import { buildScript, lengthLimits } from '../../src/studio/script.js';
import { LONGEST_MS, SPEEDS, cleanSpeed, frameCount, frameTime, lengthAtSpeed, playedMs, scriptTime, soundAtSpeed } from '../../src/studio/speed.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[] };
const script = buildScript('spot', momentsFor('spot', library.moments, new Set(), 0)!, { number: 1 });
const story = buildScript('story', momentsFor('story', library.moments, new Set(), 0)!, { number: 1 });

describe('the speed of a clip', () => {
  it('offers a few plain choices around the usual speed', () => {
    expect(SPEEDS.map((s) => s.value)).toEqual([0.75, 1, 1.25, 1.5]);
    expect(SPEEDS.filter((s) => s.value === 1).map((s) => s.name)).toEqual(['Normal speed']);
    for (const s of SPEEDS) expect(s.name).toMatch(/^[A-Z][a-z]+( [a-z]+)?( \([\d.]+×\))?$/);
    // anything that is not one of them is the usual speed
    expect(cleanSpeed(1.25)).toBe(1.25);
    expect(cleanSpeed('1.5')).toBe(1.5);
    for (const odd of [undefined, null, '', 'fast', 0, -1, 3, Number.NaN]) expect(cleanSpeed(odd)).toBe(1);
  });

  it('changes how long the clip plays, and nothing in the clip itself', () => {
    const before = JSON.stringify(script);
    expect(playedMs(script, 1)).toBe(script.durationMs);
    expect(playedMs(script, 1.25)).toBe(Math.round(script.durationMs / 1.25));
    expect(playedMs(script, 0.75)).toBe(Math.round(script.durationMs / 0.75));
    // a moment of the played clip is a moment of the script, never past its end
    expect(scriptTime(script, 1.5, 1000)).toBe(1500);
    expect(scriptTime(script, 0.75, 1000)).toBe(750);
    expect(scriptTime(script, 1.5, 10 * script.durationMs)).toBe(script.durationMs);
    expect(JSON.stringify(script)).toBe(before);
  });

  it('at the usual speed draws exactly the frames it always drew', () => {
    for (const fps of [30, 60] as const) {
      const frames = frameCount(script, 1, fps);
      expect(frames).toBe(Math.round((script.durationMs / 1000) * fps));
      for (let i = 0; i < frames; i++) expect(frameTime(script, 1, fps, i)).toBeCloseTo((i * 1000) / fps, 9);
    }
  });

  it('draws the same clip in fewer or more frames, in order, and still ends on the frame it began on', () => {
    for (const { value } of SPEEDS) {
      for (const fps of [30, 60] as const) {
        const frames = frameCount(script, value, fps);
        expect(frames).toBe(Math.round((playedMs(script, value) / 1000) * fps));
        let last = -1;
        for (let i = 0; i < frames; i++) {
          const t = frameTime(script, value, fps, i);
          expect(t).toBeGreaterThan(last);
          expect(t).toBeLessThanOrEqual(script.durationMs);
          last = t;
        }
        expect(frameTime(script, value, fps, 0)).toBe(0);
        // THE LOOP: the end card has lifted 40 ms before the script ends, so a last frame drawn
        // inside those 40 ms is the first frame again. A faster clip steps more than 40 ms a frame,
        // so its last frame is held inside them.
        expect(script.durationMs - last, `${value}× at ${fps} fps`).toBeLessThan(40);
        expect(script.durationMs - last).toBeGreaterThan(0);
      }
    }
  });

  it('moves every sound to its place in the played clip, at its own pitch and length', () => {
    const fast = soundAtSpeed(script, 1.25);
    expect(fast.durationMs).toBe(playedMs(script, 1.25));
    expect(fast.sounds).toHaveLength(script.sounds.length);
    fast.sounds.forEach((cue, i) => {
      const { at, ...rest } = cue;
      const { at: was, ...same } = script.sounds[i]!;
      expect(at).toBeCloseTo(was / 1.25, 9);
      // the same take, level and note: a sound is moved, never stretched or re-pitched
      expect(rest).toEqual(same);
    });
    expect(fast.number).toBe(script.number);
    expect(fast.loop).toBe(script.loop);
    // the usual speed is the script's own sound
    expect(soundAtSpeed(script, 1).sounds).toEqual(script.sounds);
  });

  it('lets a slowed clip run long (30 to 40 seconds is fine), but never past 42', () => {
    expect(LONGEST_MS).toBe(42_000);
    for (const s of [script, story]) {
      expect(lengthAtSpeed(s, 1)).toEqual(lengthLimits(s.format));
      const slow = lengthAtSpeed(s, 0.75);
      expect(slow.max).toBe(Math.min(LONGEST_MS, Math.round(lengthLimits(s.format).max / 0.75)));
      expect(slow.min).toBe(Math.round(lengthLimits(s.format).min / 0.75));
      const fast = lengthAtSpeed(s, 1.5);
      expect(fast.max).toBe(Math.round(lengthLimits(s.format).max / 1.5));
      // (a quick clip may be short, but not a blink)
      expect(fast.min).toBe(Math.max(6_000, Math.round(lengthLimits(s.format).min / 1.5)));
      // a clip that fits at the usual speed fits at every speed offered
      for (const { value } of SPEEDS) {
        const played = playedMs(s, value);
        const limits = lengthAtSpeed(s, value);
        if (played <= LONGEST_MS) expect(played, `${s.id} at ${value}×`).toBeLessThanOrEqual(limits.max);
      }
    }
  });
});
