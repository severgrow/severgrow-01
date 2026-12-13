// THE REPLAY POSTER (owner brief, 2026-10-26): "make it look shareable" — the finished match as
// one picture: the two display names, the score, the board's final position and the FUTASAKU mark.
//
// Drawn by hand on a canvas from the replay's own data. No dependency, no DOM cloning, no fonts
// loaded twice. The board is NOT drawn here: `board-canvas.ts` owns the hex geometry, the palette
// and the sprite faces, and the exported video paints its frames through this same layout and the
// same painter — that is what keeps the still and the video from drifting apart. The layout is a
// pure function, so a test can prove the image carries the names, the score and the board — and
// nothing else (no ids, no tokens, no hidden player records).
import { FILM_GRAIN_OPACITY, FILM_GRAIN_URL } from '../player/atmosphere.js';
import { replayUIFamily } from './typography.js';
import type { Card, Player, Terrain, Tile } from '../../../src/engine/index.js';
import { BAND, BOARD_FOOT, BOARD_HEAD, FRAME, LAYOUT, fanSeats } from '../../../src/cliplook/layout.js';
import type { Rect, Tone } from '../../../src/cliplook/layout.js';
import { drawBackdrop, drawCardFace, drawLedLines, drawPlate, drawTopMark, drawWatermark, roundRect } from '../cliplook/paint.js';
import type { CardFaces } from '../cliplook/paint.js';
import { BOMB_FACE, cardArtUrl } from '../ui/card-art.js';
import { WORDMARK_URL } from '../player/branding.js';
import { REPLAY } from '../../../src/strings.js';
import { fit } from '../logic/share.js';
import type { TextBox } from '../logic/share.js';
import { decodedPicture, layoutBoard, paintBoard, screenCoordsOf, warmBoardArt } from './board-canvas.js';
import type { BoardArt, BoardCell, BoardLayout, TileMotion } from './board-canvas.js';
import type { ReplayModel } from './timeline.js';

// THE FRAME (owner, 2026-12-13: "start making replays look like current content clips"): the clip's
// own page (src/cliplook/layout.ts), 9:16, so a shared replay looks like a FUTASAKU clip. From the
// top: the kanji mark in its band with the two names either side of it, the dot display with the
// words, the board nearly as wide as the frame, the viewer's hand straight under it, and
// FUTASAKU.COM in the band at the foot, all on one centre line.
export const POSTER_W = FRAME.w;
export const POSTER_H = FRAME.h;
/** The names either side of the mark: the game's label face, small, in each side's ink. */
const NAME_SIZE = 28;
/** The air between a name and the mark, and between a name and the frame's edge. */
const NAME_AIR = 24;
const NAME_EDGE = 54;

/** The board's own pictures, handed over by the module the on-screen board already loaded. */
export type PosterArt = BoardArt;
/** Decode those pictures once (idempotent, cached, never rejects). Shared with the video. */
export const warmPosterArt = (art: BoardArt | null = null): Promise<void> =>
  Promise.all([warmBoardArt(art), warmReplayFilm()]).then(() => undefined);

export type PosterData = {
  names: readonly [string, string];
  /** [me, opponent] in screen order. */
  score: readonly [number, number];
  /** Screen seat that won, or null for a draw. */
  winner: Player | null;
  board: Record<string, Tile | null>;
  /** Every cell of the match's board shape, empty or not. */
  coords: readonly string[];
  terrain: Record<string, Terrain>;
  me: Player;
  /** The one brand word the picture carries. */
  mark: string;
  /** The viewer's hand, smallest number first (the clip's fan under the board). */
  hand: readonly Card[];
  /**
   * The match's end, when the picture shows it (the still, and the video's final hold): the display
   * then gives the verdict over the score. Null while the match plays.
   */
  final: { winner: Player | null; reason?: string } | null;
};

export type PosterCell = BoardCell;

export type PosterLayout = {
  width: number;
  height: number;
  /** The two names, either side of the mark in the top band. */
  names: readonly [TextBox, TextBox];
  /** The two numbers the display shows. */
  score: { value: readonly [number, number] };
  /** The dot display (the clip's), and the words lit on it. */
  display: Rect;
  words: DisplayWords;
  /** FUTASAKU.COM, its capitals filling this box, in the band at the foot. */
  mark: TextBox;
  /** The 双サク mark's box in the top band (it is centred in it by its ink). */
  wordmark: Rect;
  board: BoardLayout;
  /** The viewer's hand, fanned the way a clip fans it: each card's centre and turn, and one size. */
  hand: { w: number; h: number; cards: { card: Card; x: number; y: number; rot: number }[] };
};

export type DisplayWords = { lines: string[]; tones: Tone[] };

/**
 * WHAT THE DISPLAY SAYS, IN THE CLIP'S WORDS (src/studio/script.ts: "YOU 9." in green over "THEM 6."
 * in red). While the match plays it holds the score; at the end the verdict stands over it, in the
 * winner's light. A match that ended without a last move says how, honestly.
 */
export const displayLines = (score: readonly [number, number], final: { winner: Player | null; reason?: string } | null): DisplayWords => {
  const lines = [`YOU ${score[0]}.`, `THEM ${score[1]}.`];
  const tones: Tone[] = ['green', 'red'];
  if (!final) return { lines, tones };
  const won = final.winner === 0;
  const verdict =
    final.winner === null
      ? 'DRAW.'
      : final.reason === 'resigned'
        ? won ? 'THEY RESIGNED.' : 'YOU RESIGNED.'
        : final.reason === 'timeout'
          ? won ? 'WON ON TIME.' : 'LOST ON TIME.'
          : won ? 'YOU WIN.' : 'YOU LOST.';
  return { lines: [verdict, ...lines], tones: [final.winner === null ? 'amber' : won ? 'green' : 'red', ...tones] };
};

/** Everything the poster paints, taken from the replay and nothing else. */
export const posterFor = (model: ReplayModel): PosterData => {
  const final = model.frames.at(-1);
  const score: readonly [number, number] = model.result?.scores ?? final?.scores ?? [model.from.scores[0], model.from.scores[1]];
  const board = final?.board ?? model.from.board;
  return {
    names: model.names,
    score: [score[0], score[1]] as const,
    winner: model.result?.winner ?? (score[0] === score[1] ? null : ((score[0] > score[1] ? 0 : 1) as Player)),
    board,
    coords: screenCoordsOf(model),
    terrain: model.terrain,
    me: model.me,
    mark: REPLAY.mark,
    hand: final?.hand ?? model.from.hand,
    final: model.result ? { winner: model.result.winner, ...(model.ending ? { reason: model.ending } : {}) } : null,
  };
};

/** A pure, testable description of the poster's text, hexes and cards. */
export const posterLayout = (d: PosterData): PosterLayout => {
  // The board on the clip's board: as wide as the clip's (36 px of air each side) and no taller than
  // its edge, centred on its middle.
  const board = layoutBoard(d, { w: LAYOUT.board.w, h: BOARD_FOOT - BOARD_HEAD, cx: LAYOUT.board.cx, cy: LAYOUT.board.cy });
  // The names, either side of the mark on its band's middle line, mirrored about the centre line.
  const mark = LAYOUT.slots.mark;
  const nameW = mark.x - NAME_AIR - NAME_EDGE;
  const nameH = Math.round(NAME_SIZE * 1.2);
  const nameY = Math.round(BAND / 2 - nameH / 2);
  const name = (text: string, x: number, align: 'left' | 'right'): TextBox => ({ x, y: nameY, w: nameW, h: nameH, text, size: NAME_SIZE, weight: 400, align });
  const names: readonly [TextBox, TextBox] = [
    name(fit(d.names[0].toUpperCase(), 14), NAME_EDGE, 'left'),
    name(fit(d.names[1].toUpperCase(), 14), POSTER_W - NAME_EDGE - nameW, 'right'),
  ];
  const site = LAYOUT.slots.watermark;
  const fan = fanSeats(d.hand.length);
  return {
    width: POSTER_W,
    height: POSTER_H,
    names,
    score: { value: [d.score[0], d.score[1]] as const },
    display: { ...LAYOUT.slots.hook },
    words: displayLines(d.score, d.final),
    mark: { ...site, text: d.mark, size: site.h, weight: 800, align: 'center' },
    wordmark: { ...mark },
    board,
    hand: { w: fan.w, h: fan.h, cards: d.hand.map((card, i) => ({ card, ...fan.seats[i]! })) },
  };
};

/** `futasaku-<winner>-<score>` — the winner's own name, made safe for a file. */
export const replayFileBase = (d: PosterData): string => {
  const slug = (text: string) =>
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'player';
  const winner = d.winner === null ? 'draw' : slug(d.names[d.winner] ?? 'player');
  return `futasaku-${winner}-${d.score[0]}-${d.score[1]}`;
};

/** `futasaku-<winner>-<score>.png` — the still image's name. */
export const posterFileName = (d: PosterData): string => `${replayFileBase(d)}.png`;

const css = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

export type PosterTurn = { text: string; seat: Player | null };


// The on-screen game has an analogue film overlay above every element. Canvas exports do not
// capture DOM overlays, so replay stills and video frames carry the SAME film baked into pixels
// (owner, 2026-10-31: "the grain looks stronger on downloaded video — should be the same"): the
// game's own tile (player/atmosphere.ts — fractal noise, sparse cream specks), drawn one grain per
// pixel at the game's own 8.5% strength. Encoders may use a measured pre-emphasis so the
// decoded file retains that fine texture; the game's own overlay is never strengthened.
//
// The tile is the game's SVG rendered once into a canvas. Should a browser refuse to let that be
// read back (an SVG image can taint a canvas, and a tainted canvas cannot become a video frame), a
// tile with the same statistics is made in code instead.
let filmTile: HTMLCanvasElement | null = null;
let filmLoading: Promise<void> | null = null;
const FILM_TILE = 1024;
const codeFilmTile = (): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const px = g.createImageData(512, 512);
  let seed = 0x51f07a5a;
  const next = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 0xffffffff;
  };
  for (let i = 0; i < px.data.length; i += 4) {
    // fractal noise sits near .5 with a narrow spread; the game maps it through a = 1.1n - .42
    const n = 0.5 + (next() + next() + next() - 1.5) * 0.17;
    const a = Math.max(0, Math.min(1, 1.1 * n - 0.42));
    px.data[i] = px.data[i + 1] = px.data[i + 2] = 191;
    px.data[i + 3] = Math.round(a * 255);
  }
  g.putImageData(px, 0, 0);
  return c;
};
/** Make the film tile ready (the warm-up awaits this; painting never waits). */
export const warmReplayFilm = (): Promise<void> => {
  filmLoading ??= new Promise<void>((done) => {
    if (typeof Image === 'undefined') { done(); return; }
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = FILM_TILE;
        const g = c.getContext('2d')!;
        g.drawImage(img, 0, 0, FILM_TILE, FILM_TILE);
        g.getImageData(0, 0, 1, 1); // throws if the SVG tainted it
        filmTile = c;
      } catch {
        filmTile = codeFilmTile();
      }
      done();
    };
    img.onerror = () => { filmTile = codeFilmTile(); done(); };
    img.src = FILM_GRAIN_URL;
  });
  return filmLoading;
};

/** The game's film over the entire export — artwork and lettering included. */
export const paintReplayFilm = (g: CanvasRenderingContext2D, width: number, height: number, gain = 1): void => {
  const tile = filmTile ?? (filmTile = codeFilmTile());
  const pattern = g.createPattern(tile, 'repeat');
  if (!pattern) return;
  g.save();
  if (gain > 1) {
    // Encoding compensation must not turn the black paper grey. A tiny, uniform burn
    // balances the extra cream before the same fine film is painted over everything.
    const white = 255 - (gain - 1) * 2 / 1.4;
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'color-burn';
    g.fillStyle = `rgb(${white} ${white} ${white})`;
    g.fillRect(0, 0, width, height);
  }
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = FILM_GRAIN_OPACITY * gain;
  g.fillStyle = pattern;
  g.fillRect(0, 0, width, height);
  g.restore();
};

/** The card art the hand needs, as the warm-up decoded it (the faces the game's own hand wears). */
export const handFaces = (): CardFaces => ({
  suits: (['s0', 's1', 's2', 's3'] as const).map((face) => decodedPicture(cardArtUrl(face))),
  bomb: decodedPicture(cardArtUrl(BOMB_FACE)),
});

/** The viewer's hand, fanned under the board the way a clip fans it: each card on its own shadow. */
const paintHand = (g: CanvasRenderingContext2D, hand: PosterLayout['hand']): void => {
  const faces = handFaces();
  const { w, h } = hand;
  for (const seat of hand.cards) {
    g.save();
    g.translate(seat.x, seat.y);
    g.rotate(seat.rot);
    g.shadowColor = 'rgba(0,0,0,.55)';
    g.shadowBlur = 14;
    g.shadowOffsetY = 6;
    roundRect(g, -w / 2, -h / 2, w, h, w * 0.06);
    g.fillStyle = '#101211';
    g.fill();
    g.shadowColor = 'transparent';
    drawCardFace(g, faces, seat.card, w, h);
    g.restore();
  }
};

/** Paint the poster on a canvas. The one impure call; the layout above is pure. */
export const drawReplayPoster = (
  d: PosterData,
  canvas: HTMLCanvasElement = document.createElement('canvas'),
  /** (kept for callers; the display now says the result itself, from `d.final`) */
  _turn?: PosterTurn,
  motion?: Readonly<Record<string, TileMotion>>,
  /** The video's moment: whose move it is, and whether this is the final hold. */
  opts?: {
    live?: Player | null;
    end?: boolean;
    filmGain?: number;
    /**
     * Which layer to paint (the video films the board through a camera, so it paints the page in
     * layers): `back` is the night alone, `front` is everything over the board (names, display, hand,
     * site name) on a clear canvas, `all` (the default) the whole poster.
     */
    layer?: 'all' | 'back' | 'front';
  },
  /** Cache painters add the film after drawing their moving cells, never twice. */
  withFilm = true,
): HTMLCanvasElement => {
  const L = posterLayout(d);
  // A recording reuses one canvas for every frame, so the buffer is only resized when it must be.
  if (canvas.width !== L.width) canvas.width = L.width;
  if (canvas.height !== L.height) canvas.height = L.height;
  const g = canvas.getContext('2d')!;
  // The game's UI face (Fragment Mono), the one every label in the game is set in.
  const font = replayUIFamily();
  const col = {
    line: css('--rp-line', 'rgba(233, 216, 173, .16)'),
    you: css('--c-you', '#7fcf8d'),
    opp: css('--c-bot', '#ff6b4a'),
  };

  const layer = opts?.layer ?? 'all';
  if (layer === 'front') g.clearRect(0, 0, canvas.width, canvas.height);
  // THE CLIP'S NIGHT: near-black, faint stars, and the light from behind the board.
  else drawBackdrop(g);
  if (layer === 'back') return canvas;

  const text = (t: TextBox, color: string, spacing = 0) => {
    g.font = `${t.weight} ${t.size}px ${font}`;
    g.fillStyle = color;
    g.textAlign = t.align;
    g.textBaseline = 'middle';
    const ctx = g as CanvasRenderingContext2D & { letterSpacing?: string };
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
    const x = t.align === 'center' ? t.x + t.w / 2 : t.align === 'right' ? t.x + t.w : t.x;
    g.fillText(t.text, x, t.y + t.h / 2, t.w);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  };

  // THE TOP BAND: the kanji mark in its middle, as a clip has it, and the two names either side of
  // it, each in its own ink. While the match plays a pip marks whose move it is; at the end the
  // winner's name stays lit and the other steps back.
  drawTopMark(g, decodedPicture(WORDMARK_URL), 1);
  const ended = d.final !== null || opts?.end === true;
  const seatInk = (seat: Player) => (seat === 0 ? col.you : col.opp);
  const quiet = (seat: Player) => ended && d.winner !== null && d.winner !== seat;
  const withAlpha = (seat: Player, draw: () => void) => {
    g.save();
    if (quiet(seat)) g.globalAlpha = 0.38;
    draw();
    g.restore();
  };
  withAlpha(0, () => text(L.names[0], seatInk(0), 5));
  withAlpha(1, () => text(L.names[1], seatInk(1), 5));
  const live = opts?.live;
  if (!ended && (live === 0 || live === 1)) {
    // the pip sits on the inner side of the mover's name, toward the mark
    g.font = `${L.names[live].weight} ${L.names[live].size}px ${font}`;
    const ctx = g as CanvasRenderingContext2D & { letterSpacing?: string };
    if ('letterSpacing' in ctx) ctx.letterSpacing = '5px';
    const w = Math.min(g.measureText(L.names[live].text).width, L.names[live].w);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    const y = L.names[live].y + L.names[live].h / 2;
    const x = live === 0 ? L.names[0].x + w + 22 : L.names[1].x + L.names[1].w - w - 22;
    g.save();
    g.fillStyle = seatInk(live);
    g.shadowColor = seatInk(live);
    g.shadowBlur = 14;
    g.beginPath();
    g.arc(x, y, 7, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  // THE DISPLAY: the clip's glass, and its words (the score; the verdict over it at the end).
  drawPlate(g, L.display, 3.2, 1);
  drawLedLines(g, L.words.lines, L.words.tones[0]!, L.display, 4.4, 1, 1, 17, L.words.tones);

  if (layer === 'all') paintBoard(g, L.board, { me: d.me, line: col.line, font, motion });
  paintHand(g, L.hand);

  // FUTASAKU.COM in the band at the foot, in the menu's face, as a clip writes it.
  drawWatermark(g, 1);
  if (withFilm) paintReplayFilm(g, L.width, L.height, opts?.filmGain);
  return canvas;
};

/**
 * Paint the poster's board (or only some of its cells) onto any context, whatever transform it has:
 * the video's camera draws the board through a zoom, with the very painter the poster uses.
 */
export const paintPosterBoard = (
  d: PosterData,
  g: CanvasRenderingContext2D,
  keys?: ReadonlySet<string>,
  motion?: Readonly<Record<string, TileMotion>>,
): void => {
  const L = posterLayout(d);
  paintBoard(g, L.board, { me: d.me, line: css('--rp-line', 'rgba(233, 216, 173, .16)'), font: replayUIFamily(), motion, ...(keys ? { only: keys } : {}) });
};

export const posterBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
  new Promise((ok) => canvas.toBlob(ok, 'image/png'));
