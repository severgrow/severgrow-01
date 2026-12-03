// CONTENT STUDIO — the hand's fan: where each card sits, and where a played card flies from.
//
// Owner, 2026-12-03: "the cards must travel from hand onto the board during action from the position
// they're in in hand. right now the switch the position in hand in order to travel onto the board
// but this can't happen - natural flight from the hand onto the board".
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Moment } from '../../src/studio/moments.js';
import { storyTurns } from '../../src/studio/moments.js';
import { fanOf } from '../../src/studio/fan.js';
import { COLUMN, FORMATS, LAYOUT, buildScript } from '../../src/studio/script.js';
import type { ClipScript, FormatId } from '../../src/studio/script.js';
import { momentsFor } from '../../src/studio/planner.js';

const library = JSON.parse(readFileSync(fileURLToPath(new URL('../../web/studio-data/moments.json', import.meta.url)), 'utf8')) as { moments: Moment[] };
const scripts: ClipScript[] = [
  ...FORMATS.flatMap((format: FormatId) => [0, 1, 2].map((skip) => momentsFor(format, library.moments, new Set(), skip)).filter((x): x is Moment[] => !!x).map((moments, i) => buildScript(format, moments, { number: i + 1 }))),
  ...library.moments.filter((m) => m.story).slice(0, 30).map((m) => buildScript(storyTurns(m.story!.kind) === 3 ? 'saga' : 'story', [m], { number: 1 })),
];
const hands = scripts.flatMap((s) => s.shots.map((shot) => ({ id: s.id, shot })));

describe('a played card flies from where it sits in the hand', () => {
  it('starts its flight on the very place it was a moment before: no card changes places to be played', () => {
    let flights = 0;
    let afterAnother = 0;
    for (const { id, shot } of hands) {
      const fan = fanOf(shot.hand);
      shot.hand.cards.forEach((card, i) => {
        const play = shot.hand.plays.find((p) => p.card === card.id);
        if (!play || (shot.hand.resetAt !== undefined && play.at >= shot.hand.resetAt)) return;
        flights++;
        const sat = fan.seat(i, play.at - 1);
        const from = fan.flightFrom(i)!;
        expect(Math.hypot(from.x - sat.x, from.y - sat.y), `${id}: card ${card.id} at ${play.at}`).toBeLessThan(1.5);
        expect(Math.abs(from.rot - sat.rot), `${id}: card ${card.id}`).toBeLessThan(0.01);
        // (the case that used to jump: another card had already left and the fan had begun to close)
        if (shot.hand.plays.some((p) => p.card !== card.id && p.at + p.ms * 0.35 < play.at)) afterAnother++;
      });
    }
    expect(flights).toBeGreaterThanOrEqual(60);
    expect(afterAnother).toBeGreaterThanOrEqual(20);
  });

  it('and that place is not always where the card sat when the shot began: the fan has closed up since', () => {
    let moved = 0;
    for (const { shot } of hands) {
      const fan = fanOf(shot.hand);
      shot.hand.cards.forEach((card, i) => {
        const play = shot.hand.plays.find((p) => p.card === card.id);
        if (!play || shot.hand.resetAt !== undefined) return;
        if (Math.abs(fan.flightFrom(i)!.x - fan.seat(i, shot.from).x) > 6) moved++;
      });
    }
    expect(moved).toBeGreaterThanOrEqual(10);
  });

  it('a card that is not played has no flight', () => {
    const { shot } = hands.find((h) => h.shot.hand.cards.length > h.shot.hand.plays.length && h.shot.hand.plays.length > 0)!;
    const i = shot.hand.cards.findIndex((c) => !shot.hand.plays.some((p) => p.card === c.id));
    expect(fanOf(shot.hand).flightFrom(i)).toBeNull();
  });
});

describe('the fan itself', () => {
  it('is symmetric about the centre line and inside its slot, before a move and after the cards have closed up', () => {
    const slot = LAYOUT.slots.hand;
    for (const { id, shot } of hands) {
      const fan = fanOf(shot.hand);
      if (shot.hand.ghost) continue;
      const lastOut = Math.max(shot.from, ...shot.hand.plays.map((p) => p.at + p.ms + 500), ...(shot.hand.drops ?? []).map((d) => d.at + 500), (shot.hand.fresh?.at ?? 0) + 500);
      for (const t of [shot.from, lastOut]) {
        if (shot.hand.resetAt !== undefined && t >= shot.hand.resetAt) continue;
        const weights = fan.gone(t);
        const seats = shot.hand.cards.map((_, i) => fan.seat(i, t)).filter((_, i) => weights[i]! < 0.001);
        if (!seats.length || seats.length !== weights.filter((w) => w < 0.999).length) continue;
        for (let k = 0; k < seats.length; k++) {
          const mirror = seats[seats.length - 1 - k]!;
          expect(seats[k]!.x - COLUMN.centre, `${id} at ${t}`).toBeCloseTo(COLUMN.centre - mirror.x, 3);
          expect(seats[k]!.y, `${id} at ${t}`).toBeCloseTo(mirror.y, 3);
          expect(seats[k]!.y - fan.h / 2, `${id} at ${t}`).toBeGreaterThanOrEqual(slot.y - 0.5);
        }
      }
    }
  });
});
