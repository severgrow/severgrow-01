// Voices over the Planet (owner, 2026-12-22): the same person twice in a row says the name once.
import { describe, expect, it } from 'vitest';
import { sameVoice } from '../src/online/territory-chat.js';

describe('the Planet chat', () => {
  it('names a voice once while the same person keeps talking', () => {
    const a = { name: 'CoralWren', tag: '1a2b' };
    expect(sameVoice(undefined, a)).toBe(false);
    expect(sameVoice(a, { ...a })).toBe(true);
    expect(sameVoice(a, { name: 'CedarStone', tag: '1a2b' })).toBe(false);
  });
  it('two players with one name are still two voices', () => {
    expect(sameVoice({ name: 'CoralWren', tag: '1a2b' }, { name: 'CoralWren', tag: '9f00' })).toBe(false);
  });
});
