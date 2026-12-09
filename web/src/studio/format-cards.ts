// CONTENT STUDIO — THE FORMATS ARE A HAND OF GAME CARDS (owner, 2026-12-09, idea 2: "the format menu as
// a fanned hand of game cards"). Each format key wears one real FUTASAKU card face, from the game's own
// card art (ui/card-art.ts, the one accessor every card in the game is drawn from): the week mix is
// the deck's back, the 30-second Blitz is the Bomb, and every other format a different card. The
// keys stay the page's radiogroup (controls.ts): only their dress is a card's. The fan, the lift of
// the chosen card and its glow are studio.css (`.st-hand`), the hand's own look in the game.
import { cardArtUrl } from '../ui/card-art.js';
import type { CardFace } from '../ui/card-art.js';
import type { FormatId } from '../../../src/studio/script.js';
import type { Dress } from './controls.js';

/** A card face: a suit sheet (3 x 3 ranks, 1-9) and its rank, or a single picture (the Bomb, the back). */
export type FormatFace = { face: CardFace; rank: number };

export const FORMAT_FACES: Readonly<Record<FormatId | 'week', FormatFace>> = Object.freeze({
  week: { face: 'back', rank: 0 },
  spot: { face: 's2', rank: 1 },
  flip: { face: 's0', rank: 9 },
  comeback: { face: 's3', rank: 7 },
  emh: { face: 's1', rank: 3 },
  ab: { face: 's2', rank: 5 },
  blitz: { face: 'fruit', rank: 0 },
  howto: { face: 's0', rank: 1 },
  close: { face: 's3', rank: 8 },
  story: { face: 's1', rank: 2 },
  saga: { face: 's2', rank: 3 },
});

/** The CSS that shows one face: a whole picture, or one card cut from its suit's sheet. */
export const faceStyle = (f: FormatFace): { image: string; size: string; position: string } => {
  const image = `url("${cardArtUrl(f.face)}")`;
  if (f.rank < 1) return { image, size: '100% 100%', position: '0 0' };
  const col = (f.rank - 1) % 3;
  const row = Math.floor((f.rank - 1) / 3);
  return { image, size: '300% 300%', position: `${col * 50}% ${row * 50}%` };
};

/** Dress a format key as its card: the face above, the format's name engraved under it. */
export const dressAsCard: Dress = (key, option) => {
  const f = FORMAT_FACES[option.value as FormatId | 'week'];
  if (!f) return;
  const look = faceStyle(f);
  const face = document.createElement('span');
  face.className = 'st-card-face';
  face.setAttribute('aria-hidden', 'true');
  face.style.backgroundImage = look.image;
  face.style.backgroundSize = look.size;
  face.style.backgroundPosition = look.position;
  const name = document.createElement('span');
  name.className = 'st-card-key-name';
  name.textContent = option.text;
  key.classList.add('st-card-key');
  key.replaceChildren(face, name);
};

/** Fan a hand about its middle: each card learns its place from the middle (`--fan`, studio.css). */
export const fanOut = (hand: HTMLElement): void => {
  const cards = [...hand.children] as HTMLElement[];
  const mid = (cards.length - 1) / 2;
  cards.forEach((c, i) => c.style.setProperty('--fan', String(i - mid)));
};
