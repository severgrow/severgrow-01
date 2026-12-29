// JUICE PASS 15: SEEDS LAND WHERE YOU CAN SEE THEM (owner, 2026-12-15; docs/look/JUICE-PLUS.md). Juice pass 2
// flies one seed to the finish card's wallet as the count lands, but only when the card shows a
// wallet; otherwise the seed had nowhere to go and nothing happened. On /test the Seeds line itself
// catches it: one seed drops into the emblem and the line pops once. Live keeps today's behaviour.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SEED_CATCH, catchDropFrames, catchPopFrames, walletVisible } from '../src/juice-plus/seed-catch.js';

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const rect = (left: number, top: number, width = 20, height = 20) => ({ left, top, width, height, right: left + width, bottom: top + height });

describe('is the wallet where you can see it', () => {
  it('on screen: yes', () => expect(walletVisible(rect(100, 100), 390, 844)).toBe(true));
  it('hidden (no size), or scrolled away above or below: no', () => {
    expect(walletVisible(rect(100, 100, 0, 0), 390, 844)).toBe(false);
    expect(walletVisible(rect(100, -40), 390, 844)).toBe(false);
    expect(walletVisible(rect(100, 900), 390, 844)).toBe(false);
    expect(walletVisible(rect(400, 100), 390, 844)).toBe(false);
  });
});

describe('the catch', () => {
  it('a short drop into the emblem, then one small pop, both finite', () => {
    expect(SEED_CATCH.dropPx).toBeGreaterThan(8);
    expect(SEED_CATCH.dropPx).toBeLessThanOrEqual(28);
    expect(SEED_CATCH.ms).toBeLessThanOrEqual(420); // never longer than the flight it stands in for
    const drop = catchDropFrames();
    expect(drop[0]!.transform).toBe(`translateY(-${SEED_CATCH.dropPx}px) scale(1)`);
    expect(drop.at(-1)!.opacity).toBe(0);
    const pop = catchPopFrames();
    expect(pop[0]).toEqual({ scale: '1' });
    expect(pop.at(-1)).toEqual({ scale: '1' });
    expect(SEED_CATCH.pop).toBeLessThanOrEqual(1.1);
  });
});

describe('wiring', () => {
  it('the finish card asks for the catch on /test only', () => {
    expect(read('../src/app/finish.ts')).toMatch(/catchHere: juicePlusOn\(\)/);
  });
  it('the reveal catches only when asked, and only when the wallet is not visible', () => {
    const src = read('../src/ui/seed-reveal.ts');
    expect(src).toMatch(/opts\.catchHere && !walletVisible\(/);
    expect(src).toMatch(/if \(opts\.wallet \|\| opts\.catchHere\)/);
  });
});
