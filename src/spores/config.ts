// Spores tuning (docs/game/SPORES.md: the numbers marked "default").
import type { SporesConfig } from './types.js';

export const SPORES_CONFIG: Readonly<SporesConfig> = Object.freeze({
  targets: [360, 600, 960, 1440, 2160, 3120, 4320, 6000],
  stageFactor: [1, 1.5, 2],
  hands: 4,
  discards: 3,
  handSize: 8,
  rewards: [3, 4, 5],
  prices: { mutation: 6, upgrade: 4, item: 3 },
  rerollPrice: 2,
  mutationSlots: 5,
  itemSlots: 2,
  terrainMin: 3,
  terrainMax: 5,
});

/** A seeded generator whose position is a plain number (mulberry32, as in src/engine/prng.ts). */
export class Gen {
  constructor(public a: number) {}
  next(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
