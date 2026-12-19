// PACT (docs/PACT.md): the shape of the pool. Plates say it in plain player words (owner,
// 2026-12-17: "NO 1s OR 2s", not "MIN CARD 3"); every pact has a tree, a kind and a value in the
// documented range; there are enough of each kind for the weekly rotation.
import { describe, expect, it } from 'vitest';
import { PACTS, isPactId, pactById } from '../../src/pact/index.js';

/** A goal or end pact that points at the other player: they can see it coming and deny it. */
const facing = (p: (typeof PACTS)[number]): boolean => p.kind !== 'vow' && (p.tags.includes('attack') || p.tags.includes('centre'));
/** A pact won by walling up your own home. */
const homeWall = (p: (typeof PACTS)[number]): boolean => p.tags.includes('home') && p.tags.includes('defence');

describe('the pact pool', () => {
  // owner, 2026-12-17: cut the pacts where trying barely helps; "a pool of 18 is fine". Owner,
  // 2026-12-18: keep only 4-5 vows (there were 8), so the pool is 15 (docs/PACT.md section 7).
  it('has at least 15 pacts, at least four of each kind (so every kind can rest one a week)', () => {
    expect(PACTS.length).toBeGreaterThanOrEqual(15);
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

  // owner, 2026-12-19: "16 points can change the game too obviously" - values 3-6 (were 6-10, from
  // the owner's 2026-12-17 "pacts should decide more endings")
  it('values are 3 to 6 and every pact names what it wants', () => {
    for (const p of PACTS) {
      expect([3, 4, 5, 6], p.id).toContain(p.value);
      expect(p.tags.length, p.id).toBeGreaterThan(0);
      if (p.kind === 'goal') expect(typeof p.met).toBe('function');
      if (p.kind === 'vow') expect(typeof p.broken).toBe('function');
      if (p.kind === 'end') expect(typeof p.held).toBe('function');
    }
  });

  // owner, 2026-12-18: "at least half the GOAL/END pacts must point at the opponent and be
  // blockable ... Being denied by a player who has read you is a feature, not a reason to cut. Keep
  // 4-5 vows, the most tempting ones. Fewer 'wall up your own home' pacts."
  it('at least half the goal and end pacts point at the other player', () => {
    const scored = PACTS.filter((p) => p.kind !== 'vow');
    expect(scored.filter(facing).length * 2).toBeGreaterThanOrEqual(scored.length);
    for (const k of ['goal', 'end'] as const) expect(PACTS.filter((p) => p.kind === k && facing(p)).length, k).toBeGreaterThanOrEqual(2);
  });

  it('four or five vows; at most two pacts that wall up your own home', () => {
    const vows = PACTS.filter((p) => p.kind === 'vow').length;
    expect(vows).toBeGreaterThanOrEqual(4);
    expect(vows).toBeLessThanOrEqual(5);
    expect(PACTS.filter(homeWall).map((p) => p.id).length).toBeLessThanOrEqual(2);
  });
});
