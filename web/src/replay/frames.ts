// THE REPLAY AS A VIDEO (owner brief, 2026-10-26): "is it difficult to have a video export? …
// download the whole game". Whole replay, silent — a range is a later question.
//
// A video is the replay's OWN frames in order: nothing is invented here. `timeline.ts` already
// decided what each beat is and how long it is held; this module turns frame N into a canvas
// picture, and `video.ts` hands those pictures to the encoder. The picture itself is the poster's
// layout (the same names, score and board geometry) plus the replay's one-line turn read-out, which
// the poster leaves in the empty band above the board.
//
// The layout is a pure function of the model and a frame index, so a test can prove the frame at
// index N carries frame N's board — and that the timing matches `ReplayModel.totalMs` exactly.
import { drawReplayPoster, paintPosterBoard, paintReplayFilm, posterFor, posterLayout, POSTER_H, POSTER_W } from './poster.js';
import type { PosterData, PosterLayout, PosterTurn } from './poster.js';
import type { ReplayModel, Strike } from './timeline.js';
import { LAYOUT } from '../../../src/cliplook/layout.js';
import { paintStrike, STRIKE_TIMING } from './strike.js';
import { busySpans, clipMotion, flareAt, POP_MS } from './clip-motion.js';
import { paintBoardCues, paintFlare, paintFlightCues, paintSpotlight, pressView } from './clip-paint.js';
import { BOMB_FACE, cardArtUrl } from '../ui/card-art.js';
import { decodedPicture, hexCorner } from './board-canvas.js';
import type { Player, Tile } from '../../../src/engine/index.js';
import type { TileMotion } from './board-canvas.js';

/** The video keeps the poster's own 4:5 portrait frame, at the size a phone screen wants. */
export const VIDEO_W = POSTER_W;
export const VIDEO_H = POSTER_H;

/**
 * One painted position: when it goes on the canvas, and how long it stays there. `index` is the
 * timeline frame (or `-1` for the opening position of a replay with no beats), and `end` marks the
 * final hold, where the replay's surface shows the result instead of a turn.
 */
export type VideoStep = {
  index: number;
  /** Start from the first painted frame, in ms. */
  at: number;
  duration: number;
  end: boolean;
};

export type VideoPlan = {
  width: number;
  height: number;
  /** Exactly the replay's own `totalMs`: the video is the match, not a re-timing of it. */
  totalMs: number;
  steps: VideoStep[];
};

/**
 * The frames the recorder paints, in order. Beat i is painted at `frame.at` and held for its own
 * duration; after the last beat the result rests for the model's `endHold` (the replay's own final
 * hold), which makes the painted timeline add up to `totalMs` to the millisecond.
 */
export const videoPlan = (model: ReplayModel): VideoPlan => {
  const steps: VideoStep[] = model.frames.map((frame) => ({
    index: frame.index,
    at: frame.at,
    duration: frame.duration,
    end: false,
  }));
  const lastBeat = steps.at(-1);
  const holdStart = lastBeat ? lastBeat.at + lastBeat.duration : 0;
  const hold = Math.max(0, model.totalMs - holdStart);
  if (hold > 0) {
    steps.push({ index: lastBeat?.index ?? -1, at: holdStart, duration: hold, end: true });
  }
  return { width: VIDEO_W, height: VIDEO_H, totalMs: model.totalMs, steps };
};

/**
 * The position a step paints: the beat's board, score and hand, or the opening for an empty replay.
 * `end` is the final hold, where the display gives the verdict over the score (as the still does).
 */
export const videoFrameData = (model: ReplayModel, index: number, end = false): PosterData => {
  const base = posterFor(model);
  const frame = index >= 0 ? model.frames[index] : undefined;
  return {
    ...base,
    board: frame?.board ?? model.from.board,
    score: frame?.scores ?? model.from.scores,
    hand: frame?.hand ?? model.from.hand,
    final: end ? base.final : null,
  };
};

/**
 * The one line a video frame says: the result, on the final hold — and nothing before it. The video
 * is the replay screen recorded, and that screen no longer writes "… to move" (owner, 2026-10-26):
 * the board and the score tell the match, the result closes it.
 */
export const videoTurn = (model: ReplayModel, step: VideoStep): PosterTurn | undefined =>
  step.end && model.result ? { text: model.result.title, seat: null } : undefined;

/** Whose move a video picture shows (the pip in the score row), and whether it is the final hold. */
export const videoMoment = (model: ReplayModel, step: VideoStep): { live: Player | null; end: boolean } => ({
  live: step.end ? null : (model.frames[step.index]?.turn ?? null),
  end: step.end,
});

/** A pure, testable description of one video frame (identical geometry to the still poster). */
export const videoLayoutAt = (model: ReplayModel, step: VideoStep): PosterLayout => posterLayout(videoFrameData(model, step.index, step.end));

/** Paint one video frame onto a canvas. The same painter the still poster uses, by construction. */
export const paintVideoFrame = (
  canvas: HTMLCanvasElement,
  model: ReplayModel,
  step: VideoStep,
  filmGain = 1,
): HTMLCanvasElement => drawReplayPoster(videoFrameData(model, step.index, step.end), canvas, videoTurn(model, step), undefined, { ...videoMoment(model, step), filmGain });

// ---------- THE MOVING VIDEO (owner, 2026-10-30: "finish the replays … find a smart way to do it
// super nice") ----------
//
// The fast export encodes frames itself, so it is not limited to one still per beat: inside each
// beat the tiles it changed POP in, one after another in the beat's own reveal order (a Bloom grows
// outward from the hex it grows from), and the tiles it cut FADE out — the same motion the replay
// screen plays. A frame that nothing moves in is one long still, so a quiet stretch costs one
// picture, not thirty a second. Pure: a test can read every frame's board and motion.

/** The video's motion rate. Holds are single long frames; only motion is sampled this fast. */
export const VIDEO_FPS = 30;
/** One tile's pop (a little longer than the screen's 210 ms crossfade: a video has no second look). */
export const VIDEO_POP_MS = POP_MS;

export type MotionFrame = {
  /** The plan step this picture belongs to (for the end line and the score). */
  step: VideoStep;
  at: number;
  duration: number;
  /** The moment this picture shows, in replay ms (the clip's cues are drawn as they are then). */
  t: number;
  /** The board to paint: tiles not yet arrived still show what was there before. */
  board: Record<string, Tile | null>;
  /** The score on the display: it rolls with the count while a move lands (as a clip's does). */
  score: [number, number];
  motion: Record<string, TileMotion>;
  /** A moving picture: the cells that change during its beat (the rest of the beat holds still). */
  keys?: string[];
  /** A Bomb / Blast beat: what struck, and how far through the beat (0 … 1) this picture is. */
  strike?: { s: Strike; p: number };
};

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Arrival: a quick fade and a small overshoot that settles (0.86 → 1.04 → 1). */
const popAt = (p: number): TileMotion => ({
  alpha: clamp01(p / 0.55),
  scale: p < 0.7 ? 0.86 + (1.04 - 0.86) * (p / 0.7) : 1.04 - 0.04 * ((p - 0.7) / 0.3),
});

/**
 * Every picture the fast export encodes, in order, covering exactly `0 … totalMs`. The tiles follow
 * the clip plan (`clip-motion.ts`): a card flies in, then its tiles land one after another; a cut
 * tile is ringed in red, then fades. Wherever nothing changes the picture is one long still.
 */
export const motionFrames = (model: ReplayModel, fps = VIDEO_FPS): MotionFrame[] => {
  const plan = videoPlan(model);
  const tick = 1000 / fps;
  const slot = (ms: number) => Math.round(Math.round(ms / tick) * tick);
  const cues = clipMotion(model);
  const spans = busySpans(model);
  const out: MotionFrame[] = [];
  for (const step of plan.steps) {
    const frame = step.index >= 0 && !step.end ? model.frames[step.index] : undefined;
    const after = videoFrameData(model, step.index, step.end).board;
    const stage = frame ? cues.stages.get(frame.index) : undefined;
    const before = step.index > 0 ? model.frames[step.index - 1]!.board : model.from.board;
    const s0 = step.at;
    const s1 = step.at + step.duration;
    // the moments to paint: the beat's start, every frame slot while something moves, and the first
    // moment after each movement (where the next still begins)
    const times = new Set<number>([slot(s0)]);
    for (const [a, b] of spans) {
      if (b <= s0 || a >= s1) continue;
      const from = Math.max(a, s0);
      const to = Math.min(b, s1);
      for (let t = slot(from); t < to; t += tick) times.add(slot(t));
      times.add(slot(to));
    }
    const moments = [...times].filter((t) => t < slot(s1) || t === slot(s0)).sort((x, y) => x - y);
    const movingTo = stage ? s0 + stage.moving : s0;
    const keys = stage ? [...new Set([...stage.tiles.map((x) => x.key), ...(frame!.strike?.area ?? [])])] : [];
    const settled = videoFrameData(model, step.index, step.end).score;
    const was = step.index > 0 ? model.frames[step.index - 1]!.scores : model.from.scores;
    const counts = stage ? cues.counts.filter((c) => c.beat === frame!.index) : [];
    for (const at of moments) {
      const t = Math.max(at, s0);
      // (the slot the motion ends on is the beat's settled picture, even when it rounds a hair early)
      if (!stage || t >= movingTo || at >= slot(movingTo)) {
        out.push({ step, at, duration: 0, t: at, board: after, score: [settled[0], settled[1]], motion: {} });
        continue;
      }
      // the display counts with the tiles: the score before the move plus what has landed so far,
      // never past the beat's own score (a side the beat does not count shows that score at once)
      const score: [number, number] = [settled[0], settled[1]];
      for (const c of counts) {
        const n = was[c.side] + (c.ticks.filter((k) => k.at <= t).at(-1)?.n ?? 0);
        score[c.side] = Math.min(Math.max(n, Math.min(was[c.side], settled[c.side])), Math.max(was[c.side], settled[c.side]));
      }
      const board: Record<string, Tile | null> = { ...after };
      const motion: Record<string, TileMotion> = {};
      for (const cue of stage.tiles) {
        const p = (t - cue.at) / cue.ms;
        if (cue.kind === 'pop') {
          if (p <= 0) board[cue.key] = before[cue.key] ?? null;
          else if (p < 1) motion[cue.key] = popAt(p);
        } else if (p < 1) {
          const gone = clamp01(p);
          board[cue.key] = before[cue.key] ?? null;
          motion[cue.key] = { alpha: 1 - gone, scale: 1 - 0.08 * gone };
        }
      }
      const strikeP = (t - s0) / step.duration;
      out.push({
        step, at, duration: 0, t: at, board, score, motion, keys,
        ...(frame!.strike && strikeP < STRIKE_TIMING.burstEnd ? { strike: { s: frame!.strike, p: strikeP } } : {}),
      });
    }
  }
  return onGrid(out, tick, plan.totalMs);
};

/**
 * Every picture starts on a whole 30 fps slot, so no two pictures ever share one and every player
 * and chat app sees a steady stream. Two pictures that land on the same slot keep the later one (the
 * further-along moment); the last picture still ends exactly at the replay's own length.
 */
const onGrid = (frames: MotionFrame[], tick: number, totalMs: number): MotionFrame[] => {
  const snapped: MotionFrame[] = [];
  for (const f of frames) {
    const at = Math.min(Math.round(Math.round(f.at / tick) * tick), totalMs);
    const prev = snapped.at(-1);
    if (prev && prev.at === at) snapped[snapped.length - 1] = { ...f, at, t: at };
    else snapped.push({ ...f, at, t: at });
  }
  snapped.forEach((f, i) => (f.duration = (snapped[i + 1]?.at ?? totalMs) - f.at));
  return snapped.filter((f) => f.duration > 0);
};

/**
 * What the video painter keeps between pictures (`encode.ts` owns one per export). The page is
 * painted in the content engine's layers: the night (`back`), the board (`layer`, from a picture of
 * the beat's still board, `art`), and everything over the board (`canvas`: names, display, hand,
 * site name), each repainted only when what it shows changes.
 */
export type FrameCache = {
  canvas: HTMLCanvasElement;
  key: string | null;
  back?: HTMLCanvasElement;
  art?: HTMLCanvasElement;
  artKey?: string | null;
  layer?: HTMLCanvasElement;
  /** The night and the beat's still board as one picture (for every picture without an impact). */
  still?: HTMLCanvasElement;
  stillKey?: string | null;
};


/**
 * Where the page over the board has anything on it: the top band, names and display (with the glow
 * under the display's glass), and the hand (its highest card, turned, with its shadow, reaches no
 * higher than y 1480), the site name and the foot. Pinned by replay-clip-look.test.ts.
 */
export const FRONT_STRIPS: readonly (readonly [number, number])[] = [
  [0, LAYOUT.slots.hook.y + LAYOUT.slots.hook.h + 58],
  [LAYOUT.slots.hand.y - 88, VIDEO_H],
];

const sized = (c: HTMLCanvasElement | undefined, w: number, h: number): HTMLCanvasElement => {
  const out = c ?? document.createElement('canvas');
  if (out.width !== w) out.width = w;
  if (out.height !== h) out.height = h;
  return out;
};

/**
 * Paint one video picture, as the content engine composes a clip frame: the night, the light behind
 * the board, the board (its moving cells, the spotlight, the strike and the cues on it, pressed a
 * hair by an impact), then the page over it, the cards in the air, and the film. Each layer is
 * repainted only when what it shows changes.
 */
export const paintMotionFrameCached = (
  canvas: HTMLCanvasElement,
  model: ReplayModel,
  f: MotionFrame,
  cache: FrameCache,
  filmGain = 1,
): HTMLCanvasElement => {
  const W = VIDEO_W;
  const band = LAYOUT.boardBand;
  const bandH = band.bottom - band.top;
  const data = { ...videoFrameData(model, f.step.index, f.step.end), board: f.board, score: f.score };
  const keys = new Set(f.keys ?? []);
  // the page over the board (and the night under it, once)
  const front = `${f.step.index}|${f.step.end}|${f.score.join(':')}`;
  if (cache.key !== front) {
    drawReplayPoster(data, sized(cache.canvas, W, VIDEO_H), videoTurn(model, f.step), undefined, { ...videoMoment(model, f.step), layer: 'front' }, false);
    cache.key = front;
  }
  if (!cache.back) cache.back = drawReplayPoster(data, sized(undefined, W, VIDEO_H), undefined, undefined, { layer: 'back' }, false);
  // the beat's board, still, with its moving cells bare
  const artKey = `${f.step.index}|${f.step.end}|${[...keys].join(' ')}`;
  const bare = (): PosterData => {
    const board = { ...f.board };
    for (const k of keys) board[k] = null;
    return { ...data, board };
  };
  const L = posterLayout(data).board;
  const view = pressView(model, f.t);
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== VIDEO_H) canvas.height = VIDEO_H;
  const g = canvas.getContext('2d')!;

  if (view.z === 1 && view.ty === 0 && flareAt(clipMotion(model), f.t) <= 0.004) {
    // MOST PICTURES: the board holds still and nothing lights it from behind, so the night and the
    // beat's still board are one cached picture, and the frame is that plus what moves on it
    if (cache.stillKey !== artKey || !cache.still) {
      cache.still = sized(cache.still, W, VIDEO_H);
      const sg = cache.still.getContext('2d')!;
      sg.drawImage(cache.back, 0, 0);
      paintPosterBoard(bare(), sg);
      cache.stillKey = artKey;
    }
    g.drawImage(cache.still, 0, 0);
    if (keys.size) paintPosterBoard(data, g, keys, f.motion);
    paintSpotlight(g, L, model, f.t);
    if (f.strike) paintStrike(g, L, f.strike.s, f.strike.p, decodedPicture(cardArtUrl(BOMB_FACE)), hexCorner);
    paintBoardCues(g, L, model, f.t, view);
  } else {
    // AN IMPACT: the board is pressed a hair and the light flares behind it, so the board is drawn
    // on its own clear layer the size of its band, over the night and the flare
    if (cache.artKey !== artKey || !cache.art) {
      cache.art = sized(cache.art, W, bandH);
      const ag = cache.art.getContext('2d')!;
      ag.setTransform(1, 0, 0, 1, 0, 0);
      ag.clearRect(0, 0, W, bandH);
      ag.setTransform(1, 0, 0, 1, 0, -band.top);
      paintPosterBoard(bare(), ag);
      cache.artKey = artKey;
    }
    cache.layer = sized(cache.layer, W, bandH);
    const lg = cache.layer.getContext('2d')!;
    lg.setTransform(1, 0, 0, 1, 0, 0);
    lg.clearRect(0, 0, W, bandH);
    lg.setTransform(view.z, 0, 0, view.z, view.tx, view.ty - band.top);
    lg.imageSmoothingEnabled = true;
    lg.imageSmoothingQuality = 'high';
    lg.drawImage(cache.art, 0, band.top, W, bandH);
    if (keys.size) paintPosterBoard(data, lg, keys, f.motion);
    paintSpotlight(lg, L, model, f.t);
    if (f.strike) paintStrike(lg, L, f.strike.s, f.strike.p, decodedPicture(cardArtUrl(BOMB_FACE)), hexCorner);
    paintBoardCues(lg, L, model, f.t, view);
    g.drawImage(cache.back, 0, 0);
    paintFlare(g, model, f.t);
    g.drawImage(cache.layer, 0, band.top);
  }
  // the page over the board is empty across the board's middle: only its two strips are laid on
  for (const [y0, y1] of FRONT_STRIPS) g.drawImage(cache.canvas, 0, y0, W, y1 - y0, 0, y0, W, y1 - y0);
  paintFlightCues(g, L, model, f.t, data.hand.length, view);
  paintReplayFilm(g, W, VIDEO_H, filmGain);
  return canvas;
};

/** Paint one moving frame (the same layered painter, with a cache of its own). */
export const paintMotionFrame = (canvas: HTMLCanvasElement, model: ReplayModel, f: MotionFrame, filmGain = 1): HTMLCanvasElement =>
  paintMotionFrameCached(canvas, model, f, { canvas: document.createElement('canvas'), key: null }, filmGain);
