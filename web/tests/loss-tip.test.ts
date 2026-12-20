import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Event, Terrain, Tile } from '../../src/engine/index.js';
import { lossTip, TIP_MAX_CHARS } from '../src/logic/loss-tip.js';
import type { FinishResult } from '../src/logic/log.js';
import { styleSource } from './helpers/style-source.js';

const lost = (reason: FinishResult['reason'], scores: [number, number] = [8, 12]): FinishResult =>
  ({ winner: 1, reason, scores } as FinishResult);
const c = (q: number, r: number) => ({ q, r });
const tile = (owner: 0 | 1, root = false): Tile => ({ owner, strength: 5, root } as Tile);

describe('one coaching tip after a loss', () => {
  it('says nothing after a win, a draw or a resignation', () => {
    expect(lossTip({ result: { winner: 0, reason: 'strangle', scores: [5, 3] } as FinishResult, viewer: 0, history: [] })).toBeNull();
    expect(lossTip({ result: { winner: null, reason: 'double_strangle', scores: [5, 5] } as FinishResult, viewer: 0, history: [] })).toBeNull();
    expect(lossTip({ result: lost('resigned'), viewer: 0, history: [] })).toBeNull();
  });

  it('a surrounded home teaches the guard on its sides', () => {
    expect(lossTip({ result: lost('strangle'), viewer: 0, history: [] })?.kind).toBe('home');
  });

  it('a lost clock teaches planning on the other turn', () => {
    expect(lossTip({ result: lost('timeout'), viewer: 0, history: [] })?.kind).toBe('clock');
  });

  it('a Bomb you threw and they used is named before anything else on points', () => {
    const history: Event[] = [
      { t: 'Discard', player: 0, card: 77 },
      { t: 'Draw', player: 1, from: 'discard', card: 77 },
      { t: 'FruitCard', player: 1, card: 77, target: c(1, 0), strength: 4 },
      { t: 'Sever', player: 0, coords: [c(2, 0), c(3, 0), c(4, 0), c(5, 0)] },
    ];
    expect(lossTip({ result: lost('deck_exhaustion'), viewer: 0, history })?.kind).toBe('bomb-gift');
    // A Bomb they took but never used is no lesson.
    expect(lossTip({ result: lost('deck_exhaustion'), viewer: 0, history: history.slice(0, 2) })?.kind).not.toBe('bomb-gift');
  });

  it('a big cut against you teaches a second path home, with its size', () => {
    const history: Event[] = [
      { t: 'Sprout', player: 1, card: 3, coord: c(0, 1) },
      { t: 'Sever', player: 0, coords: [c(2, 0), c(3, 0), c(4, 0), c(5, 0), c(6, 0)] },
    ];
    const tip = lossTip({ result: lost('turn_limit'), viewer: 0, history })!;
    expect(tip.kind).toBe('cut');
    expect(tip.text).toContain('5 tiles');
    // Three tiles is ordinary play, not the story of the match.
    const small = lossTip({ result: lost('turn_limit'), viewer: 0, history: [{ t: 'Sever', player: 0, coords: [c(2, 0), c(3, 0), c(4, 0)] }] })!;
    expect(small.kind).not.toBe('cut');
  });

  it('gold that decided the score is named with both counts', () => {
    const board: Record<string, Tile | null> = { '0,0': tile(1), '1,0': tile(1), '2,0': tile(1), '3,0': tile(0), '9,9': tile(1, true) };
    const terrain: Record<string, Terrain> = { '0,0': 'rich', '1,0': 'rich', '2,0': 'rich', '3,0': 'rich', '9,9': 'rich' };
    const tip = lossTip({ result: lost('deck_exhaustion', [10, 12]), viewer: 0, history: [], board, terrain })!;
    expect(tip.kind).toBe('gold');
    expect(tip.text).toContain('3 to 1');
    // A gap bigger than the gold difference was not decided by gold.
    expect(lossTip({ result: lost('deck_exhaustion', [4, 12]), viewer: 0, history: [], board, terrain })?.kind).not.toBe('gold');
  });

  it('a player who never Bloomed hears what a Bloom is; a big rival Bloom is named', () => {
    const theirBloom: Event = { t: 'Bloom', player: 1, cards: [1, 2, 3, 4], hexes: [c(0, 1), c(0, 2), c(0, 3), c(0, 4)] };
    expect(lossTip({ result: lost('deck_exhaustion'), viewer: 0, history: [theirBloom] })?.kind).toBe('never-bloomed');
    const mine: Event = { t: 'Bloom', player: 0, cards: [5, 6, 7], hexes: [c(1, 1), c(1, 2), c(1, 3)] };
    const tip = lossTip({ result: lost('deck_exhaustion'), viewer: 0, history: [mine, theirBloom] })!;
    expect(tip.kind).toBe('big-bloom');
    expect(tip.text).toContain('4 tiles');
  });

  it('every loss on points still gets one honest tip', () => {
    expect(lossTip({ result: lost('deck_exhaustion'), viewer: 0, history: [] })?.kind).toBe('grow');
  });

  it('reads the viewer seat, not seat 0', () => {
    const history: Event[] = [{ t: 'Sever', player: 1, coords: [c(2, 0), c(3, 0), c(4, 0), c(5, 0)] }];
    const tip = lossTip({ result: { winner: 0, reason: 'turn_limit', scores: [12, 8] } as FinishResult, viewer: 1, history })!;
    expect(tip.kind).toBe('cut');
  });

  it('every tip is one short line on the smallest phone', () => {
    const many: Event[] = Array.from({ length: 30 }, (_, i) => ({ t: 'Bloom', player: 1, cards: [1, 2, 3, 4, 5, 6], hexes: Array.from({ length: 6 }, (_, j) => c(i, j)) }) as Event);
    const cases = [
      lossTip({ result: lost('strangle'), viewer: 0, history: [] }),
      lossTip({ result: lost('timeout'), viewer: 0, history: [] }),
      lossTip({ result: lost('deck_exhaustion'), viewer: 0, history: [{ t: 'Sever', player: 0, coords: Array.from({ length: 40 }, (_, i) => c(i, 0)) }] }),
      lossTip({ result: lost('deck_exhaustion'), viewer: 0, history: many }),
      lossTip({ result: lost('deck_exhaustion'), viewer: 0, history: [] }),
    ];
    for (const tip of cases) expect(tip!.text.length).toBeLessThanOrEqual(TIP_MAX_CHARS);
  });

  it('the card and the Result sheet both carry the tip; the planet card keeps it in Result', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html).toMatch(/id="go-reason"[^>]*><\/p>\s*(?:<!--[\s\S]*?-->\s*)?<p id="go-tip"/);
    expect(html).toMatch(/id="go-result-reason"[^>]*><\/p>\s*<p id="go-result-tip"/);
    const css = styleSource();
    expect(css).toMatch(/#gameover\[data-anatomy='planet'\] #go-tip,/);
  });
});
