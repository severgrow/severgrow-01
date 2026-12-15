// JUICE PASS 15: Seeds land where you can see them (/test only; docs/JUICE-PLUS.md). Juice pass 2 flies
// one seed to the finish card's wallet as the Seeds count lands (ui/seed-reveal.ts), but only when the
// wallet is shown. Otherwise the seed had nowhere to go and nothing happened. With the catch on, the
// Seeds line takes it instead: one seed drops into the emblem and the line pops once. Transform and
// opacity only, one element, removed when it lands.

export const SEED_CATCH = Object.freeze({ dropPx: 22, ms: 300, pop: 1.06, popMs: 220 });

type Box = { left: number; top: number; width: number; height: number; right: number; bottom: number };

/** The wallet counts only when it has a size and sits inside the screen. */
export const walletVisible = (r: Box, vw: number, vh: number): boolean =>
  r.width >= 1 && r.height >= 1 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;

export const catchDropFrames = (): Keyframe[] => [
  { transform: `translateY(-${SEED_CATCH.dropPx}px) scale(1)`, opacity: 0 },
  { transform: `translateY(-${Math.round(SEED_CATCH.dropPx * 0.4)}px) scale(1.1)`, opacity: 1, offset: 0.45 },
  { transform: 'translateY(0) scale(.6)', opacity: 0 },
];

export const catchPopFrames = (): Keyframe[] => [{ scale: '1' }, { scale: String(SEED_CATCH.pop), offset: 0.35 }, { scale: '1' }];
