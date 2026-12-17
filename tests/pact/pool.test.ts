// PACT (docs/PACT.md): the shape of the pool. Plates say at most two words and a number; every pact
// has a tree, a kind and a value in the documented range; the kinds are balanced for the rotation.
import { describe, expect, it } from 'vitest';
import { PACTS, isPactId, pactById } from '../../src/pact/index.js';

describe('the pact pool', () => {
  it('has about two dozen pacts, at least four of each kind', () => {
    expect(PACTS.length).toBeGreaterThanOrEqual(24);
    for (const k of ['goal', 'end', 'vow'] as const) expect(PACTS.filter((p) => p.kind === k).length, k).toBeGreaterThanOrEqual(4);
  });

  it('every id, tree and name is used once', () => {
    for (const key of ['id', 'tree', 'name'] as const) expect(new Set(PACTS.map((p) => p[key])).size, key).toBe(PACTS.length);
    for (const p of PACTS) expect(pactById(p.id)).toBe(p);
    expect(isPactId('no-such-pact')).toBe(false);
    expect(() => pactById('no-such-pact')).toThrow();
  });

  it('plates: the goal is at most two words and a number; names at most two words', () => {
    for (const p of PACTS) {
      const words = p.goal.split(' ').filter((w) => !/^[0-9]+\+?$/.test(w));
      expect(words.length, `${p.id}: "${p.goal}"`).toBeLessThanOrEqual(2);
      expect(p.goal.split(' ').length, `${p.id}: "${p.goal}"`).toBeLessThanOrEqual(3);
      expect(p.name.split(' ').length, p.id).toBeLessThanOrEqual(2);
      expect(p.goal).toBe(p.goal.toUpperCase());
      expect(p.name).toBe(p.name.toUpperCase());
    }
  });

  it('values are 3 to 5 and every pact names what it wants', () => {
    for (const p of PACTS) {
      expect([3, 4, 5], p.id).toContain(p.value);
      expect(p.tags.length, p.id).toBeGreaterThan(0);
      if (p.kind === 'goal') expect(typeof p.met).toBe('function');
      if (p.kind === 'vow') expect(typeof p.broken).toBe('function');
      if (p.kind === 'end') expect(typeof p.held).toBe('function');
    }
  });
});
