// THE HOMES HAVE A CHARACTER (owner, 2026-12-22): each holds a pose that says how its side is doing and
// reacts once to what happens; between the two it is still (homes/character.ts plans, homes/mount.ts plays).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCENT_KINDS } from '../src/ui/skin-accent';
import { liesFlat, natureOfVoice, poseOf, poseTransform, pressure, proud, sigh, smoulder, spiritOf, startle } from '../src/homes/character';
import type { Beat, Nature } from '../src/homes/character';

const NATURES: Nature[] = ['plant', 'mountain', 'water', 'machine', 'storm', 'hole'];
const flat = (key: string) => { const [q, r] = key.split(',').map(Number) as [number, number]; return { x: 45 * q, y: 52 * (r + q / 2) }; };

describe('how a home feels', () => {
  it('is proud with a clear lead, low with a clear deficit, calm between', () => {
    expect(spiritOf(12, 8, 0, 3)).toBe('proud');
    expect(spiritOf(8, 12, 0, 3)).toBe('low');
    expect(spiritOf(10, 8, 0, 3)).toBe('calm');
  });
  it('is worried while it is hemmed in, whatever the score', () => {
    expect(spiritOf(30, 8, 2, 3)).toBe('low');
    expect(spiritOf(30, 8, 1, 3)).toBe('proud');
    expect(spiritOf(5, 5, 0, 0)).toBe('calm');
  });
  it('every voice, so every set, has a nature', () => {
    for (const v of ACCENT_KINDS) expect(NATURES, v).toContain(natureOfVoice(v));
  });
});

describe('the pose', () => {
  it('a tree leans toward the enemy land beside it, and stands straight without any', () => {
    const enemy = { owner: 1 as const }, mine = { owner: 0 as const };
    expect(pressure({ '0,0': mine, '1,0': mine, '-1,0': mine }, '0,0', 0, flat)).toBe(0);
    const right = pressure({ '0,0': mine, '1,0': enemy }, '0,0', 0, flat), left = pressure({ '0,0': mine, '-1,0': enemy }, '0,0', 0, flat);
    expect(right).toBeGreaterThan(0.3); expect(left).toBeCloseTo(-right);
    expect(pressure({ '0,0': mine, '2,0': enemy }, '0,0', 0, flat), 'further off, less').toBeLessThan(right);
    expect(pressure({ '0,0': mine, '3,0': enemy }, '0,0', 0, flat), 'far away, nothing').toBe(0);
    expect(poseOf('plant', 'calm', right).lean).toBeGreaterThan(2);
    // the page's y runs down: a skew of minus carries the crown to the right
    expect(poseTransform(poseOf('plant', 'calm', 1))).toMatch(/^skewX\(-6deg\)/);
    expect(poseOf('mountain', 'calm', 1).lean, 'a mountain does not lean').toBe(0);
  });
  it('stands taller in front, sinks behind, and never by more than a hair', () => {
    for (const n of NATURES) {
      const [up, mid, down] = (['proud', 'calm', 'low'] as const).map((s) => poseOf(n, s, 1).tall) as [number, number, number];
      expect(up).toBeGreaterThan(mid); expect(mid).toBe(1); expect(down).toBeLessThan(mid);
      expect(up).toBeLessThanOrEqual(1.05); expect(down).toBeGreaterThanOrEqual(0.95);
      expect(Math.abs(poseOf(n, 'calm', 1).lean)).toBeLessThanOrEqual(7);
    }
  });
});

describe('the reactions', () => {
  const still = /^translateX\(0px\) rotate\(0deg\) skewX\(0deg\) scale\(1, 1\)$/;
  it('start and end exactly as the home stood, and are over within a second and a half', () => {
    const all: Beat[] = NATURES.flatMap((n) => [startle(n, 1), startle(n, -1, 1.5), proud(n), sigh(n)]);
    for (const b of all) {
      expect(b.frames[0]!.transform).toMatch(still);
      expect(b.frames.at(-1)!.transform).toMatch(still);
      expect(b.ms).toBeLessThanOrEqual(1500);
      expect(b.frames.map((f) => f.offset)).toEqual([...b.frames.map((f) => f.offset as number)].sort((x, y) => x - y));
      for (const f of b.frames) expect(Object.keys(f).sort()).toEqual(['easing', 'offset', 'transform']);
    }
  });
  it('no two natures start the same way, and a start goes away from what struck', () => {
    expect(new Set(NATURES.map((n) => JSON.stringify(startle(n, 1)))).size).toBe(NATURES.length);
    expect(startle('plant', 1).frames[1]!.transform).toContain('skewX(-7deg)');
    expect(startle('plant', -1).frames[1]!.transform).toContain('skewX(7deg)');
    expect(liesFlat('hole') && liesFlat('water') && !liesFlat('plant')).toBe(true);
  });
  it('the volcano smoulders: a few puffs that rise, thin out and are gone', () => {
    const puffs = smoulder(1);
    expect(puffs.length).toBeLessThanOrEqual(4);
    for (const p of puffs) {
      expect(p.frames[0]!.opacity).toBe(0); expect(p.frames.at(-1)!.opacity).toBe(0);
      expect(p.delay + p.ms).toBeLessThan(2600);
    }
  });
  it('never loop and ask for no clock of their own', () => {
    for (const file of ['character.ts', 'mount.ts', 'homes.css']) {
      const text = readFileSync(new URL(`../src/homes/${file}`, import.meta.url), 'utf8');
      expect(text, file).not.toMatch(/infinite|iterations|Math\.random|Date\.now|requestAnimationFrame|setInterval|setTimeout|filter:/);
    }
  });
});
