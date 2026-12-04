import { describe, expect, it } from 'vitest';
import { decodeSave, encodeSave } from '../src/logic/persist.js';
import { newGame } from '../../src/engine/index.js';

// The old level-picker screen (its names and icons) was removed in 0.9: nothing showed it.
describe('a saved game and its bot level', () => {
  it("a saved game keeps its bot level (a save without a valid one plays level 7)", () => {
    const s = newGame(1);
    const raw = JSON.parse(encodeSave({ seed: s.seed, actions: [], coach: null, level: 4 }));
    expect(decodeSave(JSON.stringify(raw))!.level).toBe(4);
    expect(decodeSave(JSON.stringify({ ...raw, level: undefined }))!.level).toBe(7);
    // 13: one past the last bot (12 is a rival since 2026-11-12, and a save against it keeps it).
    expect(decodeSave(JSON.stringify({ ...raw, level: 13 }))!.level).toBe(7);
    expect(decodeSave(JSON.stringify({ ...raw, level: 12 }))!.level).toBe(12);
  });
});
