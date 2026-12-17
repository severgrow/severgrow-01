// PACT (docs/PACT.md): the shape of the pool. Plates say it in plain player words (owner,
// 2026-12-17: "NO 1s OR 2s", not "MIN CARD 3"); every pact has a tree, a kind and a value in the
// documented range; there are enough of each kind for the weekly rotation.
import { describe, expect, it } from 'vitest';
import { PACTS, isPactId, pactById } from '../../src/pact/index.js';

describe('the pact pool', () => {
  // owner, 2026-12-17: cut the pacts where trying barely helps; "a pool of 18 is fine". The same rule
  // later cut CROWN and OUTPOST (docs/PACT.md section 11), leaving 16.
  it('has at least 16 pacts, at least four of each kind (so every kind can rest one a week)', () => {
    expect(PACTS.length).toBeGreaterThanOrEqual(16);
    for (const k of ['goal', 'end', 'vow'] as const) expect(PACTS.filter((p) => p.kind === k).length, k).toBeGreaterThanOrEqual(4);
  });

  it('every id, tree and name is used once', () => {
    for (const key of ['id', 'tree', 'name'] as const) expect(new Set(PACTS.map((p) => p[key])).size, key).toBe(PACTS.length);
    for (const p of PACTS) expect(pactById(p.id)).toBe(p);
    expect(isPactId('no-such-pact')).toBe(false);
    expect(() => pactById('no-such-pact')).toThrow();
  });

  it('plates: plain player words that fit one plate, no shorthand; names at most two words', () => {
    for (const p of PACTS) {
      expect(p.goal.length, `${p.id}: "${p.goal}"`).toBeLessThanOrEqual(24);
      expect(p.goal, p.id).not.toMatch(/\b(MIN|MAX|STREAK|RING|GUARDS?)\b|\+/);
      expect(p.name.split(' ').length, p.id).toBeLessThanOrEqual(2);
      // capitals, apart from the plural after a number, as the owner wrote it: "NO 1s OR 2s"
      expect(p.goal.replace(/([0-9])s\b/g, '$1S')).toBe(p.goal.toUpperCase());
      expect(p.name).toBe(p.name.toUpperCase());
    }
  });

  it('values are 6 to 10 (owner, 2026-12-17: pacts should decide more endings) and every pact names what it wants', () => {
    for (const p of PACTS) {
      expect([6, 7, 8, 9, 10], p.id).toContain(p.value);
      expect(p.tags.length, p.id).toBeGreaterThan(0);
      if (p.kind === 'goal') expect(typeof p.met).toBe('function');
      if (p.kind === 'vow') expect(typeof p.broken).toBe('function');
      if (p.kind === 'end') expect(typeof p.held).toBe('function');
    }
  });
});
