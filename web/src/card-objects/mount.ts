// CARDS AS REAL OBJECTS (owner, 2026-12-22: "They get thickness, bend and foil that catches the light").
// Its switch: CARD_OBJECTS_LIVE in switches.ts. (The motion sensor went on 2027-01-01, owner: "silly - I'd say remove".)
//
//   - solid: a card that steps back goes into shade; it never turns to glass (card-objects.css);
//   - thick: the cut edge of the board shows below it, and it throws its shadow on the next card;
//   - bowed: the light falls across the face as on a card that has been played with;
//   - foil: the printed ink catches the one lamp. The light lies across the middle of the hand and moves
//     under a mouse or a finger that moves over the hand.
//
// At rest nothing here runs: the light is placed once when the hand is drawn, and again only when a
// pointer moves it (once a frame at most, one small layer per card).
import './card-objects.css';
import { cardObjectsOnRoute } from '../switches.js';
import { FOIL, foilAt, lightOn, thrownUnder } from './plan.js';

const ON = typeof location !== 'undefined' && cardObjectsOnRoute();
const FILES = import.meta.glob<string>('../assets/card-foil/*.webp', { eager: true, query: '?url', import: 'default' });
const INK = ['moss', 'ash', 'dew', 'ember'] as const;
const url = (name: string): string => FILES[`../assets/card-foil/${name}.webp`]!;

/** A new hand card gets its foil: the ink of its own face (ui/card-light.ts carries the layer). */
export const addCardFoil = (card: HTMLElement, face: { suit: number | null; rank: number }): void => {
  const light = ON ? card.querySelector<HTMLElement>(':scope > .card-light') : null;
  if (!light) return;
  const foil = document.createElement('i'), at = face.rank - 1, bomb = face.suit === null;
  foil.className = 'card-foil';
  const mask = `url("${url(bomb ? 'bomb' : INK[face.suit!]!)}") ${bomb ? '50% 50% / 100% 100%' : `${(at % 3) * 50}% ${Math.floor(at / 3) * 50}% / 300% 300%`} no-repeat`;
  foil.style.setProperty('-webkit-mask', mask);
  foil.style.setProperty('mask', mask);
  light.append(foil);
};

export type CardObjectHooks = { hand: HTMLElement; game: HTMLElement; still: () => boolean };
/** `lay()` puts the light on a hand that was just drawn; `pile()` puts the stack under the Throw pile's top card. */
export const mountCardObjects = (o: CardObjectHooks): { lay: () => void; pile: (at: HTMLElement, cards: number) => void } => {
  if (!ON) return { lay: () => { /* the live game's cards */ }, pile: () => { /* the live game's pile */ } };
  document.documentElement.classList.add('card-objects');
  let at = 0, frame = 0;
  const lay = (): void => {
    const cards = o.hand.children.length;
    for (let i = 0; i < cards; i++) {
      const card = o.hand.children[i] as HTMLElement, rot = parseFloat(card.style.getPropertyValue('--rot')) || 0;
      const lit = `${i}/${cards}/${rot}`;
      if (card.dataset.lit !== lit) {
        card.dataset.lit = lit;
        const l = lightOn(i, cards, rot, Number(card.dataset.card) || 0);
        const layer = card.querySelector<HTMLElement>(':scope > .card-light');
        layer?.setAttribute('style', `--at-x:${l.x}%;--at-y:${l.y}%;--crest:${l.crest}%;--lean:${l.lean}deg;--bow:${l.bow}`);
      }
      const foil = card.querySelector<HTMLElement>('.card-foil');
      if (!foil) continue;
      const lies = `${foilAt(rot, at)}% 0`;
      if (foil.dataset.at !== lies) { foil.dataset.at = lies; foil.style.backgroundPosition = lies; }
    }
  };
  const lean = (to: number): void => {
    if (to === at || o.still()) return;
    at = to;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; lay(); });
  };
  // A mouse or a finger over the hand carries the light with it; it goes back when they leave.
  let over = { left: 0, width: 1 };
  o.hand.addEventListener('pointerenter', () => { const r = o.hand.getBoundingClientRect(); over = { left: r.left, width: Math.max(1, r.width) }; });
  o.hand.addEventListener('pointermove', (e) => {
    lean(Math.round((.5 - (e.clientX - over.left) / over.width) * 2 * FOIL.reach));
  }, { passive: true });
  for (const type of ['pointerleave', 'pointercancel'] as const) o.hand.addEventListener(type, () => lean(0));
  const pile = (at: HTMLElement, cards: number): void => {
    const under = thrownUnder(cards);
    if (at.dataset.under === String(under.length)) return;
    at.dataset.under = String(under.length);
    at.querySelectorAll(':scope > .thrown-under').forEach((n) => n.remove());
    at.prepend(...under.map((c) => {
      const card = document.createElement('i');
      card.className = 'thrown-under';
      card.style.translate = `${c.x}% ${c.y}%`;
      card.style.rotate = `${c.rot}deg`;
      return card;
    }));
  };
  return { lay, pile };
};
