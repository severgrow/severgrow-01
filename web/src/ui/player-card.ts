// DRAWS THE PLAYER CARD (final-20 pass, item 12) on the result card's 1080x1350 canvas and hands it
// to the phone's share sheet, or saves it. Nothing is uploaded anywhere.
//
// The same materials as the result card (`ui/sharecard.ts`): the game's own sky, Besley and Fragment
// Mono loaded before the first pixel, the same cream tones. The picture in the middle is the set the
// player wears, drawn from the board's real tile pictures at their own geometry (`ui/forestAsh.ts`),
// so the card shows exactly what an opponent sees on the board. Loaded on demand from the Profile
// sheet's Share key: nothing here costs the menu a byte until it is pressed.
import { PLAYER_CARD_SIZE, playerCardLayout } from '../logic/player-card.js';
import type { PlayerCardData } from '../logic/player-card.js';
import { TERRITORIES } from './forestAsh.js';
import type { FaSprite, TerritoryId } from './forestAsh.js';
import { ensureShareFonts, families, paintText, sharePicture, skyCanvas } from './sharecard.js';

const picture = (url: string): Promise<HTMLImageElement> =>
  new Promise((ok, fail) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error(`player card: picture did not load (${url})`));
    img.src = url;
  });

export const drawPlayerCard = async (d: PlayerCardData, set: TerritoryId): Promise<HTMLCanvasElement> => {
  const L = playerCardLayout(d);
  const territory = TERRITORIES[set];
  const sprites: FaSprite[] = L.hero.cells.map((c) => (c.home ? territory.home : territory.tiles[c.variant % territory.tiles.length]!));
  // Faces and pictures together: neither is ever painted before both are here.
  const [, images] = await Promise.all([ensureShareFonts(), Promise.all(sprites.map((s) => picture(s.url)))]);

  const { w, h } = PLAYER_CARD_SIZE;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.drawImage(skyCanvas(w, h), 0, 0);

  // One quiet pool of light behind the set, so the tiles stand on something without a frame.
  const home = L.hero.cells.find((cell) => cell.home)!;
  const glow = g.createRadialGradient(home.x, home.y, 0, home.x, home.y, L.hero.box.h * 0.62);
  glow.addColorStop(0, 'rgba(232,221,197,.075)');
  glow.addColorStop(1, 'rgba(232,221,197,0)');
  g.fillStyle = glow;
  g.fillRect(L.hero.box.x, L.hero.box.y - 40, L.hero.box.w, L.hero.box.h + 80);

  g.imageSmoothingQuality = 'high';
  L.hero.cells.forEach((cell, i) => {
    const s = sprites[i]!;
    const k = L.hero.scale;
    g.drawImage(images[i]!, cell.x + s.x * k, cell.y + s.y * k, s.w * k, s.h * k);
  });

  const fonts = families();
  for (const t of L.texts) paintText(g, t, fonts);
  return c;
};

export const sharePlayerCard = async (d: PlayerCardData, set: TerritoryId) =>
  sharePicture(await drawPlayerCard(d, set), 'futasaku-player.png', 'FUTASAKU');
