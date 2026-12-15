// JUICE PASS 12: growing a tile on the Planet is felt (/test only; docs/JUICE-PLUS.md). The landing wood
// at a bright note (`Sound.planetGrow`), and a light buzz the page pairs with that cue (online-boot's
// cue hook reads CUE_BUZZ: the Planet code has no Vibration setting of its own). No camera move.

export const PLANET_GROW = Object.freeze({ step: 6, gain: 0.95 });

/** Cues that carry a light buzz when the page plays them (ms, within the light rule). */
export const CUE_BUZZ: Readonly<Record<string, number>> = Object.freeze({ planetGrow: 12 });
