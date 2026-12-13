// REPLAYS MOVE LIKE THE CLIPS (owner, 2026-12-13: "start making replays look like current content
// clips"). The clip's way of telling a move: the card flies from the hand (or comes down from above,
// for the opponent), the tiles land one after another and each sends a thin ring out, a tile about to
// be wiped out is ringed in red first, the rest of the board steps back while a move plays, and a
// small +N / −N counts what the move was worth. The replay keeps its own pacing: every cue lives
// inside the replay's own beats, and the video stays exactly the replay's length.
import { describe, expect, it } from 'vitest';
import { apply, coordKey, legalActionsForState, scores } from '../../src/engine/index.js';
import type { Action, Coord, State } from '../../src/engine/index.js';
import { CURRENT_RULES_VERSION, rulesConfig } from '../../src/engine/versions.js';
import { fanSeats } from '../../src/cliplook/layout.js';
import { buildReplay, openingOf } from '../src/replay/timeline.js';
import type { ReplayInput, ReplayModel } from '../src/replay/timeline.js';
import { busySpans, cameraAt, clipMotion, COUNT_HOLD_MS } from '../src/replay/clip-motion.js';
import { motionFrames } from '../src/replay/frames.js';

const CONFIG = rulesConfig(CURRENT_RULES_VERSION)!;

/**
 * A whole match the engine plays against itself (each side takes the move that helps it most right
 * away), so the tests see every kind of beat: Grows and Blooms from both sides, cuts, a Bomb, a Blast.
 */
const greedyMatch = (seed: number): Action[] => {
  let s: State = openingOf({ seed, rulesVersion: CURRENT_RULES_VERSION, config: CONFIG, startingPlayer: 0, actions: [], names: ['A', 'B'] });
  const out: Action[] = [];
  const swing = (st: State, me: 0 | 1) => {
    const [a, b] = scores(st);
    return me === 0 ? a - b : b - a;
  };
  for (let i = 0; i < 400 && !s.result; i++) {
    const legal = legalActionsForState(s);
    if (!legal.length) break;
    let best = legal[0]!;
    let bestV = -Infinity;
    legal.forEach((a, j) => {
      const v = swing(apply(s, a), s.actor) * 10 + (a.t === 'EndAct' ? -1 : 0) - j * 1e-6;
      if (v > bestV) [bestV, best] = [v, a];
    });
    out.push(best);
    s = apply(s, best);
  }
  return out;
};
const REAL_ACTIONS = greedyMatch(1);

const input = (over: Partial<ReplayInput> = {}): ReplayInput => ({
  seed: 1,
  rulesVersion: CURRENT_RULES_VERSION,
  config: CONFIG,
  startingPlayer: 0,
  actions: REAL_ACTIONS,
  names: ['A', 'B'],
  ...over,
});

const key = (c: Coord) => coordKey(c);
const beatEnd = (model: ReplayModel, i: number) => model.frames[i]!.at + model.frames[i]!.duration;

describe('a move’s cards are known to the replay', () => {
  const model = buildReplay(input());
  it('the first beat of every move that plays cards says which card went to which hex', () => {
    let state = openingOf(input());
    REAL_ACTIONS.forEach((action, index) => {
      const before = state;
      state = apply(before, action);
      const beat = model.frames.find((f) => f.action === index);
      const pairs =
        action.t === 'Sprout' ? [[action.card, key(action.coord)]]
          : action.t === 'Bloom' ? action.cards.map((c, i) => [c, key(action.hexes[i]!)])
            : action.t === 'PlayFruit' ? [[action.card, key(action.target)]]
              : action.t === 'MegaBomb' ? action.cards.map((c) => [c, key(action.target)])
                : [];
      if (!beat || !pairs.length) {
        if (beat) expect(beat.play).toBeUndefined();
        return;
      }
      expect(beat.play!.cards.map((c) => [c.card.id, c.to])).toEqual(pairs);
      expect(beat.play!.seat).toBe(before.actor);
      if (before.actor === 0) for (const c of beat.play!.cards) expect(beat.play!.handBefore!.map((h) => h.id)).toContain(c.card.id);
      else expect(beat.play!.handBefore).toBeUndefined();
      // only the first beat of the move carries it
      for (const later of model.frames.filter((f) => f.action === index && f !== beat)) expect(later.play).toBeUndefined();
    });
  });
});

describe('the clip’s motion, inside the replay’s own beats', () => {
  const model = buildReplay(input());
  const m = clipMotion(model);

  it('a played card flies in and lands before its tiles appear', () => {
    let seen = 0;
    for (const f of model.frames) {
      if (!f.play || f.strike || !f.changed.length) continue;
      const stage = m.stages.get(f.index)!;
      const flights = m.flights.filter((x) => x.beat === f.index);
      expect(flights.map((x) => x.card.id)).toEqual(f.play.cards.map((c) => c.card.id));
      const firstPop = Math.min(...stage.tiles.filter((t) => t.kind === 'pop').map((t) => t.at));
      for (const x of flights) {
        expect(x.at).toBeGreaterThanOrEqual(f.at);
        expect(x.at + x.ms).toBeLessThanOrEqual(firstPop);
        expect(x.ms).toBeGreaterThan(60);
      }
      seen++;
    }
    expect(seen).toBeGreaterThan(3);
  });

  it('the viewer’s card leaves from its own seat in the fan; the opponent’s comes down from above', () => {
    for (const x of m.flights) {
      const f = model.frames[x.beat]!;
      if (f.play!.seat === 0) {
        const before = f.play!.handBefore!;
        const seat = fanSeats(before.length).seats[before.findIndex((c) => c.id === x.card.id)]!;
        expect(x.from).toEqual(seat);
      } else expect(x.from).toBeNull();
    }
    expect(m.flights.some((x) => x.from === null)).toBe(true);
    expect(m.flights.some((x) => x.from !== null)).toBe(true);
  });

  it('tiles land in the beat’s own order, every one inside its beat', () => {
    for (const f of model.frames) {
      const stage = m.stages.get(f.index);
      if (!f.changed.length && !f.removed.length) {
        expect(stage).toBeUndefined();
        continue;
      }
      const pops = stage!.tiles.filter((t) => t.kind === 'pop');
      expect(pops.map((t) => t.key)).toEqual(f.changed);
      for (let i = 1; i < pops.length; i++) expect(pops[i]!.at).toBeGreaterThanOrEqual(pops[i - 1]!.at);
      expect(stage!.tiles.filter((t) => t.kind === 'leave').map((t) => t.key).sort()).toEqual([...f.removed].sort());
      for (const t of stage!.tiles) {
        expect(t.at).toBeGreaterThanOrEqual(f.at);
        expect(t.at + t.ms).toBeLessThanOrEqual(beatEnd(model, f.index));
      }
      expect(stage!.moving).toBeLessThanOrEqual(f.duration);
    }
  });

  it('a tile about to be wiped out is ringed in red first (not on a Bomb: the burst says it)', () => {
    let seen = 0;
    for (const f of model.frames) {
      if (!f.removed.length || f.strike) continue;
      const stage = m.stages.get(f.index)!;
      for (const k of f.removed) {
        const warn = m.rings.find((r) => r.kind === 'warn' && r.key === k && r.at >= f.at && r.at < beatEnd(model, f.index))!;
        const leave = stage.tiles.find((t) => t.kind === 'leave' && t.key === k)!;
        expect(warn).toBeTruthy();
        expect(warn.at).toBeLessThan(leave.at);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('each landing tile sends one thin ring out, and it ends inside the beat', () => {
    for (const f of model.frames) {
      for (const k of f.changed) {
        const ring = m.rings.find((r) => r.kind === 'land' && r.key === k && r.at >= f.at && r.at < beatEnd(model, f.index));
        if (ring) expect(ring.at + ring.ms).toBeLessThanOrEqual(beatEnd(model, f.index));
      }
    }
    expect(m.rings.filter((r) => r.kind === 'land').length).toBeGreaterThan(5);
  });

  it('the spotlight keeps the light on what the beat changes', () => {
    for (const f of model.frames) {
      const spot = m.spots.find((s) => s.beat === f.index);
      if (!f.changed.length && !f.removed.length) {
        expect(spot).toBeUndefined();
        continue;
      }
      expect(new Set(spot!.keys)).toEqual(new Set([...f.changed, ...f.removed, ...(f.strike?.area ?? [])]));
      expect(spot!.to).toBeLessThanOrEqual(beatEnd(model, f.index));
    }
  });
});

describe('the count: what a move was worth, as a clip counts it', () => {
  const model = buildReplay(input());
  const m = clipMotion(model);

  it('all the counts of a match add up to the final score', () => {
    const open = scores(openingOf(input()));
    const end = model.frames.at(-1)!.scores;
    for (const side of [0, 1] as const) {
      const sum = m.counts.filter((c) => c.side === side).reduce((n, c) => n + c.ticks.at(-1)!.n, 0);
      expect(sum).toBe(end[side] - open[side]);
    }
  });

  it('green when it is good for the viewer, red when it is good for the opponent', () => {
    for (const c of m.counts) expect(c.tone).toBe((c.side === 0) === c.ticks.at(-1)!.n > 0 ? 'good' : 'bad');
    expect(m.counts.some((c) => c.tone === 'good')).toBe(true);
    expect(m.counts.some((c) => c.tone === 'bad')).toBe(true);
  });

  it('it steps once per tile, as each tile lands', () => {
    for (const c of m.counts) {
      const stage = m.stages.get(c.beat)!;
      for (const tick of c.ticks) expect(stage.tiles.some((t) => tick.at > t.at && tick.at < t.at + t.ms)).toBe(true);
    }
  });

  it('holds a moment, and is gone before the next move’s count arrives', () => {
    const sorted = [...m.counts].sort((a, b) => a.ticks[0]!.at - b.ticks[0]!.at);
    for (const c of sorted) {
      expect(c.gone).toBeGreaterThan(c.out);
      expect(c.out).toBeGreaterThanOrEqual(c.ticks.at(-1)!.at);
      expect(c.gone - c.ticks.at(-1)!.at).toBeLessThanOrEqual(COUNT_HOLD_MS + 500);
      expect(c.gone).toBeLessThanOrEqual(model.totalMs);
      const next = sorted.find((d) => d.beat > c.beat);
      if (next) expect(c.gone).toBeLessThanOrEqual(next.ticks[0]!.at);
    }
  });
});

describe('the video moves only while something moves', () => {
  const model = buildReplay(input());
  const frames = motionFrames(model);
  const m = clipMotion(model);

  it('a flight is drawn through, not jumped: several pictures per flight', () => {
    for (const x of m.flights.filter((x) => x.ms >= 150)) {
      const during = frames.filter((f) => f.at >= x.at && f.at < x.at + x.ms);
      expect(during.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('every picture is painted at its own moment', () => {
    for (const f of frames) expect(f.t).toBe(f.at);
  });

  it('a quiet stretch is still one long still: the end hold, and a beat with nothing moving', () => {
    // the end hold moves only while the last count leaves, then rests as one picture
    const lastGone = Math.max(...m.counts.map((c) => c.gone));
    const end = frames.filter((f) => f.step.end);
    expect(end.filter((f) => f.at >= lastGone - 17).length).toBe(1);
    expect(end.at(-1)!.duration).toBeGreaterThan(600);
    // a beat that changes no tile moves only while something on screen moves over it (a count, the
    // camera, an impact)
    const spans = busySpans(model);
    const counting = (t: number) => spans.some(([a, b]) => t >= a - 34 && t < b + 34);
    for (const beat of model.frames) {
      if (beat.changed.length || beat.removed.length) continue;
      const pics = frames.filter((f) => f.step.index === beat.index && !f.step.end);
      for (const f of pics.slice(1)) expect(counting(f.at)).toBe(true);
    }
  });
});

describe('the score rolls as the tiles land, as in a clip', () => {
  const model = buildReplay(input());
  const frames = motionFrames(model);
  const m = clipMotion(model);
  const between = (x: number, a: number, b: number) => Math.min(Math.max(x, Math.min(a, b)), Math.max(a, b));

  it('a move’s last picture shows the score after it (the replay’s own score for that beat)', () => {
    for (const beat of model.frames) {
      const pics = frames.filter((f) => f.step.index === beat.index && !f.step.end);
      if (pics.length) expect(pics.at(-1)!.score).toEqual(beat.scores);
    }
  });

  it('it steps with the count, one tile at a time, and never past the move’s real score', () => {
    let rolled = 0;
    for (const f of frames) {
      if (f.step.end || f.step.index < 0) continue;
      const beat = model.frames[f.step.index]!;
      const stage = m.stages.get(beat.index);
      // (only the pictures of a move in motion: the settled picture shows the beat's own score)
      if (!stage || !f.keys) continue;
      const before = beat.index > 0 ? model.frames[beat.index - 1]!.scores : model.from.scores;
      for (const side of [0, 1] as const) {
        const count = m.counts.find((c) => c.beat === beat.index && c.side === side);
        if (!count) {
          expect(f.score[side]).toBe(beat.scores[side]);
          continue;
        }
        const counted = count.ticks.filter((k) => k.at <= f.t).at(-1)?.n ?? 0;
        expect(f.score[side]).toBe(between(before[side] + counted, before[side], beat.scores[side]));
        if (f.score[side] !== before[side] && f.score[side] !== beat.scores[side]) rolled++;
      }
    }
    expect(rolled).toBeGreaterThan(0);
  });
});

// The content engine's camera and impacts (owner, 2026-12-13: "I'd like to see the zoom in and
// similar effects from the content engine too"): the camera punches in on a move as its tiles
// start, drifts across the change, and pulls back to the whole board when the turn changes hands
// and for the final position; an impact presses the board a hair, the light behind it flares, a
// gold hex throws glints and a Bomb throws embers.
describe('the camera and the impacts, as the content engine stages them', () => {
  const model = buildReplay(input());
  const m = clipMotion(model);

  it('the camera is close on every move by the time its tiles land, and looks at them', () => {
    let seen = 0;
    for (const [i, stage] of m.stages) {
      const first = Math.min(...stage.tiles.map((t) => t.at));
      const pose = cameraAt(m, first + 1);
      expect(pose.zoom).toBeGreaterThan(1.1);
      const keys = new Set(stage.tiles.map((t) => t.key));
      expect(pose.focus.length).toBeGreaterThan(0);
      for (const k of pose.focus) expect(keys.has(k) || (model.frames[i]!.strike?.area ?? []).includes(k)).toBe(true);
      seen++;
    }
    expect(seen).toBeGreaterThan(10);
  });

  it('it steps back when the turn changes hands (to the whole board when there is room), and ends whole', () => {
    let whole = 0;
    let breaths = 0;
    for (const beat of model.frames.filter((f) => f.kind === 'turn')) {
      const prev = [...model.frames.slice(0, beat.index)].reverse().find((f) => m.stages.has(f.index));
      const next = model.frames.slice(beat.index + 1).find((f) => m.stages.has(f.index));
      if (!prev || !next) continue;
      const from = Math.max(...m.stages.get(prev.index)!.tiles.map((t) => t.at + t.ms));
      const to = Math.min(...m.stages.get(next.index)!.tiles.map((t) => t.at));
      let lowest = Infinity;
      for (let t = from; t < to; t += 5) lowest = Math.min(lowest, cameraAt(m, t).zoom);
      expect(lowest).toBeLessThan(cameraAt(m, from).zoom - 0.05);
      breaths++;
      if (to - from >= 1000) {
        expect(lowest).toBeCloseTo(1, 3);
        whole++;
      }
    }
    expect(breaths).toBeGreaterThan(5);
    expect(whole).toBeGreaterThan(0);
    expect(cameraAt(m, model.totalMs - 1).zoom).toBe(1);
    expect(cameraAt(m, 0).zoom).toBe(1);
  });

  it('the camera never jumps: it glides between its poses', () => {
    let last = cameraAt(m, 0).zoom;
    for (let t = 0; t <= model.totalMs; t += 1000 / 30) {
      const z = cameraAt(m, t).zoom;
      expect(Math.abs(z - last)).toBeLessThan(0.08);
      last = z;
    }
  });

  it('impacts: a press for every move that lands or cuts, a flare for every landing and strike', () => {
    for (const f of model.frames) {
      if (!m.stages.has(f.index)) continue;
      const inBeat = (at: number) => at >= f.at && at < f.at + f.duration;
      expect(m.presses.some((p) => inBeat(p.at))).toBe(true);
      if (f.strike || (f.play && f.changed.length)) expect(m.flashes.some((x) => inBeat(x.at))).toBe(true);
    }
    const strikes = model.frames.filter((f) => f.strike);
    expect(strikes.length).toBeGreaterThan(0);
    for (const f of strikes) expect(m.bursts.some((b) => b.kind === 'ember' && b.key === f.strike!.target && b.at >= f.at && b.at < f.at + f.duration)).toBe(true);
  });

  it('a tile landing on gold throws glints', () => {
    const gold = model.frames.flatMap((f) => f.changed.filter((k) => model.terrain[k] === 'rich').map((k) => ({ f, k })));
    expect(gold.length).toBeGreaterThan(0);
    for (const { f, k } of gold) expect(m.bursts.some((b) => b.kind === 'gold' && b.key === k && b.at >= f.at)).toBe(true);
  });
});

describe('the video moves with the camera', () => {
  const model = buildReplay(input());
  const frames = motionFrames(model);
  const m = clipMotion(model);
  it('while the camera moves, it is drawn at the full frame rate', () => {
    for (let i = 1; i < frames.length - 1; i++) {
      const f = frames[i]!;
      const a = cameraAt(m, f.t).zoom;
      const b = cameraAt(m, f.t + f.duration - 1).zoom;
      if (Math.abs(a - b) > 0.002) expect(f.duration).toBeLessThanOrEqual(34);
    }
  });
});
