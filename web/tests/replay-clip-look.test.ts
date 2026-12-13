// REPLAYS LOOK LIKE THE CLIPS (owner, 2026-12-13: "start making replays look like current content
// clips"; asked about the details: both the video and the screen, show the hand like the clips, keep
// the players' names and the score, on /test first).
//
// The replay's still and every video frame stand on the clip's own page (src/cliplook/layout.ts):
// from the top, the kanji mark in its band with the two names either side of it, the dot display
// with the words, the board nearly as wide as the frame, the viewer's hand straight under it, and
// FUTASAKU.COM in the band at the foot. The display speaks the clip's words: "YOU 9." in green over
// "THEM 6." in red while the match plays, and the verdict over them at the end.
import { describe, expect, it } from 'vitest';
import { apply } from '../../src/engine/index.js';
import type { Action, Card, State } from '../../src/engine/index.js';
import { CURRENT_RULES_VERSION, rulesConfig } from '../../src/engine/versions.js';
import { BAND, BOARD_FOOT, BOARD_HEAD, COLUMN, FRAME, LAYOUT, fanSeats, sortHand } from '../../src/cliplook/layout.js';
import { boardBottom, boardTop } from '../src/replay/board-canvas.js';
import { buildReplay, openingOf } from '../src/replay/timeline.js';
import type { ReplayInput } from '../src/replay/timeline.js';
import { displayLines, posterFor, posterLayout } from '../src/replay/poster.js';
import { videoFrameData, videoPlan } from '../src/replay/frames.js';

const CONFIG = rulesConfig(CURRENT_RULES_VERSION)!;
const REAL_ACTIONS: Action[] = [
  { t: 'Draw', from: 'deck' },
  { t: 'Sprout', card: 69, coord: { q: -1, r: 1 } },
  { t: 'EndAct' },
  { t: 'Discard', card: 18 },
  { t: 'Draw', from: 'deck' },
  { t: 'Sprout', card: 7, coord: { q: 1, r: -2 } },
  { t: 'EndAct' },
  { t: 'Discard', card: 1 },
  { t: 'Draw', from: 'deck' },
  { t: 'Bloom', cards: [13, 49, 66], hexes: [{ q: 0, r: 0 }, { q: 1, r: -2 }, { q: 1, r: -1 }] },
  { t: 'Bloom', cards: [39, 41, 42], hexes: [{ q: 2, r: -3 }, { q: 3, r: -3 }, { q: 3, r: -2 }] },
  { t: 'Sprout', card: 9, coord: { q: 2, r: -1 } },
];
const input = (over: Partial<ReplayInput> = {}): ReplayInput => ({
  seed: 234_649_283,
  rulesVersion: CURRENT_RULES_VERSION,
  config: CONFIG,
  startingPlayer: 0,
  actions: REAL_ACTIONS,
  names: ['RYK', 'JadeBadger'],
  ...over,
});

/** The engine's own states after each action of the log. */
const statesOf = (i: ReplayInput): State[] => {
  const out: State[] = [];
  let s = openingOf(i);
  for (const a of i.actions) out.push((s = apply(s, a)));
  return out;
};

describe('the replay stands on the clip page', () => {
  const L = posterLayout(posterFor(buildReplay(input())));

  it('is the clip frame: 1080 x 1920', () => {
    expect([L.width, L.height]).toEqual([FRAME.w, FRAME.h]);
  });

  it('puts the kanji mark where a clip puts it, and the two names either side of it in its band', () => {
    expect(L.wordmark).toEqual(LAYOUT.slots.mark);
    const [me, them] = L.names;
    expect([me.text, them.text]).toEqual(['RYK', 'JADEBADGER']);
    for (const n of L.names) {
      // inside the top band, on its middle line
      expect(n.y).toBeGreaterThanOrEqual(0);
      expect(n.y + n.h).toBeLessThanOrEqual(BAND);
      expect(Math.abs(n.y + n.h / 2 - BAND / 2)).toBeLessThanOrEqual(1);
    }
    // never over the mark, and mirrored about the centre line
    expect(me.x + me.w).toBeLessThan(LAYOUT.slots.mark.x);
    expect(them.x).toBeGreaterThan(LAYOUT.slots.mark.x + LAYOUT.slots.mark.w);
    expect(me.x).toBe(FRAME.w - (them.x + them.w));
    expect([me.align, them.align]).toEqual(['left', 'right']);
  });

  it('has the display where a clip has it', () => {
    expect(L.display).toEqual(LAYOUT.slots.hook);
  });

  it('draws the board as big as a clip does, centred on the same line, between the display and the hand', () => {
    const xs = L.board.cells.map((c) => c.x);
    const ys = L.board.cells.map((c) => c.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    expect(Math.abs(cx - LAYOUT.board.cx)).toBeLessThanOrEqual(1);
    expect(Math.abs(cy - LAYOUT.board.cy)).toBeLessThanOrEqual(1);
    // the board's own edge stays inside the clip board's edge, and fills it on its tighter side
    expect(boardTop(L.board)).toBeGreaterThanOrEqual(BOARD_HEAD - 1);
    expect(boardBottom(L.board)).toBeLessThanOrEqual(BOARD_FOOT + 1);
    const tall = boardBottom(L.board) - boardTop(L.board);
    const wide = Math.max(...xs) - Math.min(...xs) + 2 * L.board.hex;
    expect(Math.max(tall / (BOARD_FOOT - BOARD_HEAD), wide / LAYOUT.board.w)).toBeGreaterThan(0.97);
    expect(boardTop(L.board)).toBeGreaterThan(L.display.y + L.display.h);
  });

  it('fans the viewer’s final hand under the board, exactly as a clip fans a hand', () => {
    const final = statesOf(input()).at(-1)!;
    const hand = sortHand(final.hands[0]);
    expect(L.hand.cards.map((c) => c.card.id)).toEqual(hand.map((c) => c.id));
    const fan = fanSeats(hand.length);
    expect([L.hand.w, L.hand.h]).toEqual([fan.w, fan.h]);
    L.hand.cards.forEach((c, i) => expect({ x: c.x, y: c.y, rot: c.rot }).toEqual(fan.seats[i]));
    // straight under the board, inside the clip's own hand slot
    expect(L.hand.cards[0]!.y - L.hand.h / 2).toBeGreaterThanOrEqual(LAYOUT.slots.hand.y - 1);
  });

  it('writes FUTASAKU.COM in the band at the foot, where a clip writes it', () => {
    expect(L.mark.text).toBe('FUTASAKU.COM');
    const slot = LAYOUT.slots.watermark;
    expect({ x: L.mark.x, y: L.mark.y, w: L.mark.w, h: L.mark.h }).toEqual(slot);
    expect(L.mark.x + L.mark.w / 2).toBe(COLUMN.centre);
  });

  it('carries no tagline and nothing private', () => {
    expect(JSON.stringify(L)).not.toMatch(/SMALL BOARD|token|playerId|identity|email|eyJ|@/i);
  });
});

describe('the hand is the viewer’s own, at every beat', () => {
  it('a frame carries the viewer’s hand as the engine holds it after that beat’s action, smallest first', () => {
    const i = input();
    const states = statesOf(i);
    const model = buildReplay(i);
    expect(model.frames.length).toBeGreaterThan(3);
    for (const f of model.frames) expect(f.hand.map((c: Card) => c.id)).toEqual(sortHand(states[f.action]!.hands[0]).map((c) => c.id));
    expect(model.from.hand.map((c) => c.id)).toEqual(sortHand(openingOf(i).hands[0]).map((c) => c.id));
  });

  it('from seat 1 it is seat 1’s hand (never the opponent’s cards)', () => {
    const i = input({ me: 1 });
    const states = statesOf(i);
    const model = buildReplay(i);
    for (const f of model.frames) expect(f.hand.map((c) => c.id)).toEqual(sortHand(states[f.action]!.hands[1]).map((c) => c.id));
  });

  it('every video frame shows that beat’s hand', () => {
    const model = buildReplay(input());
    for (const step of videoPlan(model).steps) {
      const want = step.index >= 0 ? model.frames[step.index]!.hand : model.from.hand;
      expect(videoFrameData(model, step.index).hand).toEqual(want);
    }
  });
});

describe('the display speaks the clip’s words', () => {
  it('while the match plays: "YOU 9." in green over "THEM 0." in red', () => {
    expect(displayLines([9, 0], null)).toEqual({ lines: ['YOU 9.', 'THEM 0.'], tones: ['green', 'red'] });
  });

  it('at the end: the verdict over the score, in the winner’s light', () => {
    expect(displayLines([9, 0], { winner: 0 })).toEqual({ lines: ['YOU WIN.', 'YOU 9.', 'THEM 0.'], tones: ['green', 'green', 'red'] });
    expect(displayLines([3, 7], { winner: 1 })).toEqual({ lines: ['YOU LOST.', 'YOU 3.', 'THEM 7.'], tones: ['red', 'green', 'red'] });
    expect(displayLines([4, 4], { winner: null })).toEqual({ lines: ['DRAW.', 'YOU 4.', 'THEM 4.'], tones: ['amber', 'green', 'red'] });
  });

  it('says how a match ended without a last move, honestly', () => {
    expect(displayLines([2, 5], { winner: 0, reason: 'resigned' }).lines[0]).toBe('THEY RESIGNED.');
    expect(displayLines([2, 5], { winner: 1, reason: 'resigned' }).lines[0]).toBe('YOU RESIGNED.');
    expect(displayLines([2, 5], { winner: 0, reason: 'timeout' }).lines[0]).toBe('WON ON TIME.');
    expect(displayLines([2, 5], { winner: 1, reason: 'timeout' }).lines[0]).toBe('LOST ON TIME.');
  });

  it('the still poster carries the verdict and the final score', () => {
    const model = buildReplay(input());
    const L = posterLayout(posterFor(model));
    expect(L.words.lines).toEqual(displayLines(model.result!.scores, { winner: model.result!.winner }).lines);
    expect(L.words.lines.slice(-2)).toEqual([`YOU ${model.result!.scores[0]}.`, `THEM ${model.result!.scores[1]}.`]);
  });

  it('a resigned match says so on the still', () => {
    const model = buildReplay(input({ actions: REAL_ACTIONS.slice(0, 5), result: { winner: 1, scores: [2, 3], reason: 'resigned' } }));
    expect(posterLayout(posterFor(model)).words.lines[0]).toBe('YOU RESIGNED.');
  });
});

describe('the video lays the page over the board in two strips', () => {
  it('the strips hold everything over the board: the display and names above, every card of any hand below', async () => {
    const { FRONT_STRIPS } = await import('../src/replay/frames.js');
    const [top, foot] = FRONT_STRIPS;
    expect(top![0]).toBe(0);
    expect(foot![1]).toBe(FRAME.h);
    expect(top![1]).toBeGreaterThanOrEqual(LAYOUT.slots.hook.y + LAYOUT.slots.hook.h + 40);
    for (let n = 1; n <= 12; n++) {
      const fan = fanSeats(n);
      const reach = Math.hypot(fan.w, fan.h) / 2 + 20;
      for (const seat of fan.seats) expect(seat.y - reach).toBeGreaterThanOrEqual(foot![0]);
    }
    expect(foot![0]).toBeGreaterThan(top![1]);
  });
});
