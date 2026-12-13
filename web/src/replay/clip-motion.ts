// REPLAYS MOVE LIKE THE CLIPS (owner, 2026-12-13: "start making replays look like current content
// clips"). The Content Studio tells a move in a few plain beats (src/studio/script.ts `play`): the
// card flies from the hand onto its hex (the opponent's comes down from above the board), the tiles
// land one after another and each sends a thin ring out, a tile about to be wiped out is ringed in red
// first, the rest of the board steps back while the move plays, and a small +N / −N counts what the
// move was worth to each side.
//
// This module is the WHEN of all that, for a replay: a pure plan in replay milliseconds. It never
// re-times the replay. Every cue lives inside the beat the timeline already gave its move, so the
// video is still exactly the replay's length; only a count is allowed to rest a little into the
// beats after it (as in a clip), and it is gone before the next move's count arrives.
// The painters are in `clip-paint.ts`.
import type { Card, Player, Tile } from '../../../src/engine/index.js';
import { easeInOut, fanSeats } from '../../../src/cliplook/layout.js';
import type { Seat } from '../../../src/cliplook/layout.js';
import { STRIKE_TIMING } from './strike.js';
import type { ReplayModel } from './timeline.js';

/** One tile's change inside its beat: it lands (`pop`) or goes (`leave`). Replay ms. */
export type TileCue = { key: string; at: number; ms: number; kind: 'pop' | 'leave' };

/** A beat's tiles and how long it moves, from the beat's start (the rest of the beat holds still). */
export type BeatStage = { index: number; tiles: TileCue[]; moving: number };

/** A card in the air: from its seat in the fan (the viewer's) or from above the board (`null`). */
export type FlightCue = { beat: number; card: Card; to: string; at: number; ms: number; from: Seat | null };

export type CountCue = {
  beat: number;
  side: Player;
  /** Good for the viewer (green) or for the opponent (the game's warm red). */
  tone: 'good' | 'bad';
  /** A big count: one size larger. */
  major: boolean;
  /** The tiles it counts (it sits above the highest one). */
  keys: string[];
  /** The other side's count of the same beat, if any (the second one goes below when they meet). */
  second: boolean;
  /** The running total after each tile. */
  ticks: { at: number; n: number }[];
  /** It starts to leave at `out` and is gone at `gone`. */
  out: number;
  gone: number;
};

export type RingCue = { key: string; at: number; ms: number; kind: 'warn' | 'land' };
export type SpotCue = { beat: number; from: number; to: number; keys: string[] };

/** One camera pose: how close (1 = the whole board) and which hexes it looks at ([] = the middle). */
export type CamKey = { at: number; zoom: number; focus: string[] };
/** An impact: the board dips a hair, like a key going down, and comes back on one damped swing. */
export type PressCue = { at: number; ms: number; amp: number };
/** The light behind the board flares for a moment. */
export type FlashCue = { at: number; ms: number; alpha: number };
/** Gold catching the light (a tile landing on a gold hex), or embers from a Bomb or a Blast. */
export type BurstCue = { at: number; key: string; kind: 'gold' | 'ember'; count: number };

export type ClipMotion = {
  stages: Map<number, BeatStage>;
  flights: FlightCue[];
  counts: CountCue[];
  rings: RingCue[];
  spots: SpotCue[];
  camera: CamKey[];
  presses: PressCue[];
  flashes: FlashCue[];
  bursts: BurstCue[];
};

/** One tile's landing (a little longer than the screen's 210 ms crossfade: a video has no second look). */
export const POP_MS = 300;
/** The longest wait between two tiles of one beat. */
const STAGGER_MS = 240;
/** How long a cut tile takes to go. */
const FADE_MS = 320;
/** The longest flight (a clip's is 420 ms at natural speed; a replay beat is shorter). */
const FLIGHT_MS = 360;
/** The red ring's lead before a tile is wiped out (the clip's 320 ms, fitted to a beat). */
const WARN_MS = 280;
/** A landing tile's hairline ring (the clip's "dust"). */
const RING_MS = 520;
/** A beat's last picture is its settled board: motion ends at least this long before the beat does. */
const SETTLE_MS = 34;
/** How long the light and the rings outlast a beat's last tile. */
const TAIL_MS = 160;
/** The spotlight comes up and goes down this fast. */
export const SPOT_RISE_MS = 160;
export const SPOT_FALL_MS = 220;
/** A count arrives, steps once per tile, holds, and leaves upward (the clip's 620 ms hold). */
export const COUNT_ARRIVE_MS = 160;
export const COUNT_TICK_MS = 130;
export const COUNT_HOLD_MS = 620;
export const COUNT_LEAVE_MS = 450;
/**
 * THE CAMERA (src/studio/script.ts `play`): a move's push-in is 1.42 (a Bomb's 1.5), of which the
 * board, already the frame's width, makes 70% (web/src/studio/render.ts `PUSH_IN`). It never takes
 * less than `PUNCH_MS` to get there, and it pulls back to the whole board when the turn changes
 * hands, and for the final position.
 */
const PUSH_IN = 0.7;
const ZOOM = { move: 1.42, strike: 1.5 } as const;
const PUNCH_MS = 440;
/** The fastest the camera's zoom changes: per 100 ms of an eased move (a clip's push-in is ~0.07). */
const MAX_ZOOM_STEP = 0.07;
/** The clip's camera settles 260 ms after a move's last tile and is back 500 ms later. */
const BACK_MS = 760;
/** How long a particle can live (the clip's longest glint). */
export const BURST_MS = 1300;

/** What a tile is worth to a side (the scoring rule: 1, 2 on gold, a home only when homes score). */
const worth = (tile: Tile | null | undefined, rich: boolean, side: Player, rootsScore: boolean): number =>
  !tile || tile.owner !== side ? 0 : tile.root ? (rootsScore ? 1 : 0) : rich ? 2 : 1;

const plans = new WeakMap<ReplayModel, ClipMotion>();

/** The whole plan for a replay (computed once per model). */
export const clipMotion = (model: ReplayModel): ClipMotion => {
  const known = plans.get(model);
  if (known) return known;
  const plan: ClipMotion = { stages: new Map(), flights: [], counts: [], rings: [], spots: [], camera: [], presses: [], flashes: [], bursts: [] };
  const rootsScore = !!model.config.rootsScore;
  /** Each move, for the camera: when it begins, when its first and last tiles land, where it is. */
  const moves: { beat: number; B: number; first: number; last: number; zoom: number; lead: string[]; all: string[] }[] = [];

  model.frames.forEach((frame, i) => {
    if (!frame.changed.length && !frame.removed.length) return;
    const B = frame.at;
    const D = frame.duration;
    const end = B + D;
    const before = i > 0 ? model.frames[i - 1]!.board : model.from.board;
    const tiles: TileCue[] = [];

    // THE CARDS IN THE AIR (not for a Bomb or a Blast: its own card lands on the target, strike.ts)
    let landAt = B;
    if (frame.play && !frame.strike && frame.changed.length) {
      const flight = Math.round(Math.min(FLIGHT_MS, D * 0.4));
      const n = frame.play.cards.length;
      const gap = n > 1 ? Math.min(60, (flight * 0.3) / (n - 1)) : 0;
      const ms = Math.round(flight - (n - 1) * gap);
      const hand = frame.play.handBefore;
      const fan = hand ? fanSeats(hand.length) : null;
      frame.play.cards.forEach(({ card, to }, k) => {
        const seat = hand && fan ? fan.seats[hand.findIndex((c) => c.id === card.id)] ?? null : null;
        plan.flights.push({ beat: i, card, to, at: Math.round(B + k * gap), ms, from: seat });
      });
      landAt = B + flight;
    }

    // THE TILES, in the beat's own reveal order
    const room = end - SETTLE_MS - landAt;
    const count = frame.changed.length;
    const stagger = count > 1 ? Math.min(STAGGER_MS, (room * 0.55) / (count - 1)) : 0;
    frame.changed.forEach((key, k) => {
      const at = Math.round(landAt + k * stagger);
      tiles.push({ key, at, ms: Math.max(1, Math.min(POP_MS, end - SETTLE_MS - at)), kind: 'pop' });
    });
    if (frame.removed.length) {
      // a Bomb holds its tiles until the burst; a cut rings them in red first
      const warn = frame.strike ? 0 : Math.round(Math.min(WARN_MS, D * 0.3));
      const at = frame.strike ? Math.round(B + D * STRIKE_TIMING.burst) : B + warn;
      const ms = Math.max(1, Math.round(Math.min(FADE_MS, D * 0.6, end - SETTLE_MS - at)));
      for (const key of frame.removed) {
        tiles.push({ key, at, ms, kind: 'leave' });
        if (warn > 0) plan.rings.push({ key, at: B, ms: warn + Math.round(ms * 0.5), kind: 'warn' });
      }
    }

    // a landing tile's thin ring (it never keeps the beat moving long after its last tile)
    const lastTile = tiles.reduce((n, t) => Math.max(n, t.at + t.ms), B);

    // IMPACTS: the board presses when a move lands, when a cut goes and when a Bomb hits; the light
    // behind it flares when cards land and when a Bomb hits; gold throws glints, a Bomb throws embers
    const pops = tiles.filter((t) => t.kind === 'pop');
    const leaves = tiles.filter((t) => t.kind === 'leave');
    if (frame.strike) {
      const at = Math.round(B + D * STRIKE_TIMING.burst);
      const blast = frame.strike.cards === 2;
      plan.presses.push({ at, ms: blast ? 520 : 340, amp: blast ? 16 : 9 });
      plan.flashes.push({ at, ms: 150, alpha: blast ? 0.5 : 0.3 });
      plan.bursts.push({ at, key: frame.strike.target, kind: 'ember', count: blast ? 46 : 22 });
    } else {
      if (pops.length) {
        const at = Math.round(pops[0]!.at + pops[0]!.ms * 0.6);
        plan.presses.push({ at, ms: 220, amp: frame.play ? 4 : 2.5 });
        if (frame.play) plan.flashes.push({ at, ms: 110, alpha: 0.14 });
      }
      if (leaves.length) plan.presses.push({ at: leaves[0]!.at, ms: 300, amp: 7 });
    }
    for (const t of pops) {
      if (model.terrain[t.key] === 'rich') plan.bursts.push({ at: Math.round(t.at + t.ms * 0.6), key: t.key, kind: 'gold', count: 26 });
    }
    const named = frame.play ? frame.play.cards.map((c) => c.to) : frame.strike ? [frame.strike.target] : [];
    const all = [...new Set([...named, ...tiles.map((t) => t.key)])];
    moves.push({
      beat: i, B,
      first: frame.strike ? Math.round(B + D * 0.3) : Math.min(...tiles.map((t) => t.at)),
      last: lastTile,
      zoom: frame.strike ? ZOOM.strike : ZOOM.move,
      lead: all.slice(0, 3),
      all: all.slice(0, 12),
    });

    for (const t of tiles) {
      if (t.kind !== 'pop') continue;
      const at = Math.round(t.at + t.ms * 0.6);
      const ms = Math.min(RING_MS, end - SETTLE_MS - at, lastTile + TAIL_MS - at);
      if (ms >= 160) plan.rings.push({ key: t.key, at, ms, kind: 'land' });
    }

    const strikeEnd = frame.strike ? B + Math.round(D * STRIKE_TIMING.burstEnd) : B;
    const spotTo = Math.min(end - SETTLE_MS, Math.max(lastTile, strikeEnd) + TAIL_MS);
    plan.spots.push({ beat: i, from: B, to: spotTo, keys: [...new Set([...frame.changed, ...frame.removed, ...(frame.strike?.area ?? [])])] });

    const ringsEnd = plan.rings.filter((r) => r.at >= B && r.at < end).reduce((n, r) => Math.max(n, r.at + r.ms), B);
    const flightsEnd = plan.flights.filter((f) => f.beat === i).reduce((n, f) => Math.max(n, f.at + f.ms), B);
    const moving = Math.min(D, Math.max(lastTile, strikeEnd, spotTo, ringsEnd, flightsEnd) - B);
    plan.stages.set(i, { index: i, tiles, moving });

    // THE COUNT: what the beat was worth to each side, tile by tile, from the scoring rule
    let second = false;
    for (const side of [frame.seat, frame.seat === 0 ? 1 : 0] as Player[]) {
      let n = 0;
      const ticks: { at: number; n: number }[] = [];
      const keys: string[] = [];
      for (const t of tiles) {
        const rich = model.terrain[t.key] === 'rich';
        const d = worth(frame.board[t.key], rich, side, rootsScore) - worth(before[t.key], rich, side, rootsScore);
        if (d === 0) continue;
        n += d;
        keys.push(t.key);
        ticks.push({ at: Math.round(t.at + t.ms * 0.55), n });
      }
      if (!ticks.length || n === 0) continue;
      const last = ticks.at(-1)!.at;
      plan.counts.push({
        beat: i, side, keys, second,
        tone: (side === 0) === n > 0 ? 'good' : 'bad',
        major: Math.abs(n) >= 3,
        ticks,
        out: last + COUNT_HOLD_MS,
        gone: last + COUNT_HOLD_MS + COUNT_LEAVE_MS,
      });
      second = true;
    }
  });

  plan.camera = cameraPlan(model, moves);

  // A count rests into the next beats, but the next move's count never meets it: it leaves sooner.
  const counts = plan.counts;
  for (const c of counts) {
    const next = counts.find((d) => d.beat > c.beat);
    const limit = Math.min(next ? next.ticks[0]!.at : Infinity, model.totalMs);
    if (c.gone > limit) {
      const last = c.ticks.at(-1)!.at;
      c.gone = Math.max(last + 1, limit);
      c.out = Math.max(last, c.gone - Math.min(COUNT_LEAVE_MS, Math.max(1, c.gone - last - COUNT_TICK_MS)));
    }
  }
  plans.set(model, plan);
  return plan;
};

/** What the camera's push-in really is on this board (see `PUSH_IN`). */
const close = (zoom: number): number => 1 + (zoom - 1) * PUSH_IN;

/**
 * The camera, move by move, as the content engine moves it: in on the move as its tiles land, across
 * the change while they land, and back out when the turn changes hands. A replay is much quicker than
 * a clip, so the camera never moves faster than a clip's push-in does (`rate`): where a hand-over is
 * too short to show the whole board, it steps back as far as it can and goes in again; within one
 * turn it glides from move to move. The final position is always shown whole.
 */
const cameraPlan = (model: ReplayModel, moves: { beat: number; B: number; first: number; last: number; zoom: number; lead: string[]; all: string[] }[]): CamKey[] => {
  const keys: CamKey[] = [{ at: 0, zoom: 1, focus: [] }];
  const push = (k: CamKey) => {
    const last = keys.at(-1)!;
    if (k.at > last.at) keys.push(k);
  };
  /** The most the zoom may change over `ms` (a clip's push-in, 0.29 in 440 ms, with its easing). */
  const rate = (ms: number) => Math.max(0, (MAX_ZOOM_STEP * ms) / 100);
  const toward = (from: number, to: number, ms: number) => from + Math.sign(to - from) * Math.min(Math.abs(to - from), rate(ms));
  const handOver = (from: number, to: number) => model.frames.some((f) => f.kind === 'turn' && f.index > from && f.index < to);
  moves.forEach((mv, j) => {
    const now = keys.at(-1)!;
    const target = close(mv.zoom);
    const window = mv.first - now.at;
    const prev = moves[j - 1];
    if (window > 0 && now.zoom > 1.001 && (!prev || handOver(prev.beat, mv.beat))) {
      if (window >= 2 * PUNCH_MS) {
        // room for the whole board: out, a breath, and in
        push({ at: now.at + Math.min(BACK_MS, window - PUNCH_MS), zoom: 1, focus: [] });
        push({ at: mv.first - PUNCH_MS, zoom: 1, focus: [] });
        push({ at: mv.first, zoom: target, focus: mv.lead });
      } else {
        // a quick hand-over: step back as far as there is time for, then in on the new move
        const half = window / 2;
        const out = Math.max(1, now.zoom - rate(half));
        push({ at: now.at + half, zoom: out, focus: [] });
        push({ at: mv.first, zoom: toward(out, target, half), focus: mv.lead });
      }
    } else if (window > 0) push({ at: mv.first, zoom: toward(now.zoom, target, window), focus: mv.lead });
    const here = keys.at(-1)!;
    const drift = Math.max(here.at + 1, mv.last);
    push({ at: drift, zoom: toward(here.zoom, close(mv.zoom * 0.96), drift - here.at), focus: mv.all });
  });
  // the final position, whole
  const last = keys.at(-1)!;
  if (last.zoom !== 1 || last.focus.length) {
    const at = Math.min(Math.max(last.at, 0), model.totalMs - BACK_MS - 1);
    push({ at: Math.max(at, last.at), zoom: last.zoom, focus: last.focus });
    push({ at: Math.max(at, last.at) + BACK_MS, zoom: 1, focus: [] });
  }
  return keys;
};

/** The camera at replay time `t`: where it looks (eased between two poses) and how close it is. */
export const cameraAt = (m: ClipMotion, t: number): { zoom: number; focus: string[]; from: string[]; mix: number } => {
  const keys = m.camera;
  let i = 0;
  while (i + 1 < keys.length && keys[i + 1]!.at <= t) i++;
  const a = keys[i]!;
  const next = keys[i + 1];
  if (!next || t < a.at) return { zoom: a.zoom, focus: a.focus, from: a.focus, mix: 1 };
  const p = easeInOut((t - a.at) / Math.max(1, next.at - a.at));
  return { zoom: a.zoom + (next.zoom - a.zoom) * p, focus: next.focus, from: a.focus, mix: p };
};

/** The press of every impact at `t`, summed (the clip's damped swing). */
export const pressAt = (m: ClipMotion, t: number): number => {
  let press = 0;
  for (const sh of m.presses) {
    const dt = t - sh.at;
    if (dt >= 0 && dt < sh.ms) press += (1 - dt / sh.ms) ** 2 * sh.amp * Math.cos(dt / 44);
  }
  return press;
};

/** The light behind the board at `t` (the clip's flashes). */
export const flareAt = (m: ClipMotion, t: number): number => {
  let flare = 0;
  for (const f of m.flashes) {
    const dt = t - f.at;
    if (dt >= 0 && dt < f.ms * 2.4) flare += f.alpha * 1.1 * (1 - dt / (f.ms * 2.4)) ** 2;
  }
  return flare;
};

/**
 * The stretches in which something on screen changes (replay ms, [from, to)), so the video samples
 * those at its frame rate and holds everything else as one long still.
 */
export const busySpans = (model: ReplayModel): [number, number][] => {
  const m = clipMotion(model);
  const spans: [number, number][] = [];
  for (const [i, s] of m.stages) if (s.moving > 0) spans.push([model.frames[i]!.at, model.frames[i]!.at + s.moving]);
  for (const c of m.counts) {
    for (const t of c.ticks) spans.push([t.at, t.at + COUNT_ARRIVE_MS]);
    spans.push([c.out, c.gone]);
  }
  for (let i = 1; i < m.camera.length; i++) {
    const a = m.camera[i - 1]!;
    const b = m.camera[i]!;
    if (a.zoom !== b.zoom || a.focus.join() !== b.focus.join()) spans.push([a.at, b.at]);
  }
  for (const p of m.presses) spans.push([p.at, p.at + p.ms]);
  for (const f of m.flashes) spans.push([f.at, f.at + f.ms * 2.4]);
  for (const b of m.bursts) spans.push([b.at, b.at + BURST_MS]);
  return spans;
};
