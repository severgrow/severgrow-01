// THE SKIN CATALOGUE (owner, 2026-12-03): eight picture sets plus the plain "Colour" treatment.
//
// THE IDS ARE NOT THIS FILE'S. They live in ui/skin-ids.ts. This module re-exports that table (so
// every existing import keeps working) and adds what only the picker needs: a fallback swatch and
// the base colour under the art.
//
// "Colour" is Slab: the plain owner colour, PLANET ONLY — it has no in-game tile, which is why
// choosing it forces a second, deliberate choice of a real skin for the match (ui/skinChoice.ts,
// online/skin-switch.ts).
//
// NO OWNER-COLOUR FRAME (owner, 2026-12-03: "make them work on the planet - but without using the
// colour frame we use now. so just the plain tiles"). A skinned planet tile is the picture alone,
// for every skin; the thin owner-colour inner rim and its contract (ui/owner-rim.ts) are gone.
import { LEGACY_SKIN_IDS, SKIN_BASE_COLOUR, SKIN_IDS, SKIN_NAMES, isPlanetSkin, isSkinId } from './skin-ids.js';
import type { GameSkin, PlanetSkin, SkinId } from './skin-ids.js';

export { SKIN_COLOUR, boardSkinFor } from './skin-ids.js';
export { LEGACY_SKIN_IDS, SKIN_IDS, SKIN_NAMES, isPlanetSkin, isSkinId };
export type { GameSkin, PlanetSkin, SkinId };

/**
 * FALLBACK SWATCHES: what a chip shows where it has no picture to show (no DOM in a node test, or a
 * picture that failed to load). Each is the set's own palette, so even a fallback reads as the
 * family: Cap's glowing teal, Dune's sand, Sakura's rose, Void's violet.
 */
export const PLACEHOLDER_SKIN_CSS: Readonly<Record<SkinId, string>> = {
  forest: 'radial-gradient(circle at 35% 30%, #5b7f3b, #315321 65%, #233a18)',
  ash: 'radial-gradient(circle at 35% 30%, #57504c, #302c2c 65%, #211f1f)',
  water: 'radial-gradient(circle at 35% 30%, #2b668b, #173a52 65%, #0d2333)',
  toxic: 'radial-gradient(circle at 35% 30%, #5d7a2e, #2b2a1c 65%, #1b1a10)',
  cap: 'radial-gradient(circle at 62% 38%, #9ff3ea 0 6%, #2f7a72 22%, #1d4a45 62%, #11302d)',
  dune: 'radial-gradient(circle at 35% 30%, #f0b15a, #c97a2e 62%, #8f5120)',
  sakura: 'radial-gradient(circle at 40% 34%, #f7a8c4 0 8%, #b8475f 34%, #8a3046 70%, #5e2030)',
  void: 'radial-gradient(circle at 60% 40%, #ffb36b 0 4%, #8c3fd0 22%, #3a1a6e 58%, #170b30)',
};

/** The CSS a picker thumbnail wears where it has no real tile picture. */
export const skinPreviewCss = (id: PlanetSkin): string =>
  id === 'colour'
    ? 'conic-gradient(from 210deg, #c4553f, #d6a04a, #8fae5a, #4f9bb5, #7b6bb0, #c4553f)'
    : PLACEHOLDER_SKIN_CSS[id];

/** The colour the art sits on, visible at softened corners and under a picture still loading. */
export const skinBaseColour = (id: PlanetSkin): string =>
  id === 'colour' ? '#3a3a3e' : SKIN_BASE_COLOUR[id];

/** Every id the server's `skin` column holds once migration 0036 is deployed: all eight. */
export const SERVER_SKIN_IDS: readonly SkinId[] = SKIN_IDS;

/**
 * The ids a server that has NOT taken migration 0036 yet will refuse (Cap, Dune, Sakura, Void).
 * Until the owner deploys it, a refusal for one of these keeps the choice on this device instead
 * of undoing it (online/skin-switch.ts, ui/skinChoice.ts adoptServerSkin).
 */
export const isNewSkinId = (id: unknown): id is SkinId =>
  isSkinId(id) && !(LEGACY_SKIN_IDS as readonly string[]).includes(id);
