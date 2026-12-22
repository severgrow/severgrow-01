import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { S, SQ3 } from '../src/ui/geom.js';
import { GOLD_FRAME_SCALE, goldFrameSize } from '../src/ui/goldframe-geometry.js';
import { styleSource } from './helpers/style-source.js';

// The board and the piles are drawn, not computed, so these are the invariants the owner's
// 2026-11-14 report ("cards still look trimmed", "on draw pile the corners look wrong", "random
// thing above the 9 stone") is held by. Each was a real, measured fault. Where the value is
// reachable at runtime the assertion calls it (gold frames go through the shared geometry module);
// source text is pinned only where a DOM would be needed to observe the drawing.
const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const rule = (src: string, selector: string) => {
  const start = src.indexOf(selector);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return src.slice(start, src.indexOf('}', start) + 1);
};

describe('board and dock layering, 0.86 fixes', () => {
  it('fits a rock picture inside its own hex, so it cannot sit on a neighbour', () => {
    // The sprite boxes run to ~62.2 x 59.06 board units where a hex is 60 x 51.96.
    const board = read('ui/defaultArtBoard.ts');
    // (the number moved to forestAsh.ts on 2026-12-22, so the replay's painter reads the same one)
    const scale = Number(/const ROCK_ART_SCALE = ([\d.]+);/.exec(read('ui/forestAsh.ts'))?.[1]);
    expect(scale).toBeGreaterThan(0);
    // Tallest rock picture (rock-04, 59.062 units) at the chosen scale, against the hex (51.96).
    expect(59.062 * scale).toBeLessThanOrEqual(52);
    expect(board).toContain('cellScale(key) * ROCK_ART_SCALE');
  });

  it('draws a gold rim at the cell\u2019s own scale and never masks it with a spill outline', () => {
    // BEHAVIOUR, not source text: the frame's box comes from the shared geometry module, which
    // multiplies the hex by the cell's own scale, so an outer hex on a bent board draws a smaller
    // rim rather than one whose edge overhangs the seam and gets sliced by the next cell.
    const flat = goldFrameSize(1);
    const bent = goldFrameSize(0.8);
    expect(bent.width).toBeCloseTo(flat.width * 0.8, 10);
    expect(bent.height).toBeCloseTo(flat.height * 0.8, 10);
    // The shared 5% trim is part of the same box, and keeps the frame inside its hex (the untrimmed
    // 2.02S frame is wider than the 2S hex, which is what put metal over the seam).
    expect(GOLD_FRAME_SCALE).toBeGreaterThan(0);
    expect(GOLD_FRAME_SCALE).toBeLessThan(1);
    expect(flat.width).toBeCloseTo(S * 2.02 * GOLD_FRAME_SCALE, 10);
    expect(flat.height).toBeCloseTo(S * SQ3 * 1.01 * GOLD_FRAME_SCALE, 10);
    expect(flat.width).toBeLessThan(S * 2);
    expect(flat.height).toBeLessThan(S * SQ3);
    // The drawing itself needs a DOM, so this one wiring is pinned in source: the live board hands
    // the shared module the cell's own scale (the replay canvas calls the same `goldFrameSize`), so
    // the two painters cannot drift apart.
    const frames = read('ui/goldframes.ts');
    expect(frames).toContain('goldFrameSize(cellScale(key))');
    const board = read('ui/defaultArtBoard.ts');
    // The traced spill outline is drawn a little OUTSIDE the tree and the smoke, so masking the rim
    // with it deleted a band no art covers. The home's own layer already covers the rim.
    expect(board).not.toMatch(/drawGoldFrame\([^)]*\)\.setAttribute\('mask'/);
  });

  it('gives every pile layer, on both piles, the printed card\u2019s corner', () => {
    const cards = read('player/cards.ts');
    const pile = rule(cards, '.futa04-cards .dock :is(#deck,#discard) :is(.pile-card');
    expect(pile).toContain('border-radius:5.9% / 4.2%');
    expect(pile).toContain('.pile-stack::before');
    expect(pile).toContain('.pile-stack::after');
    expect(pile).toContain('.pile-top.card');
  });

  it('keeps the hand fan inside its row and every card’s own centre its own', () => {
    const css = styleSource();
    // The clamp the owner's 2026-11-14 report asked for ("cards still look trimmed"): the overlap
    // is measured against the hand's own box and the hand's real card count, so a full hand cannot
    // run out of its slot and off the screen.
    const hand = rule(css, '  margin-left: max(');
    expect(hand).toContain('100%');
    expect(hand).toContain('var(--n)');
    // 0.86, measured: that clamp alone could squeeze the step below HALF a card (33-38px against
    // 37-42px card halves), and the next card's rotated face then took this card's centre — a tap
    // on the first card hit the second, and `elementFromPoint(centre)` returned the neighbour on
    // every card but the last. The floor is the tap invariant: it may only ever WIDEN the fan
    // (never narrow it), and the row has room for a full hand at 72x102 / 84x119 / 167x237.
    expect(hand).toContain('2px - var(--cw) / 2');
    expect(hand.indexOf('max(')).toBeLessThan(hand.indexOf('min('));
  });

  it('draws the deck as card backs, never as grey slabs with a hairline', () => {
    // Owner, 2026-11-14: "remove this weird rectangle from behind the draw pile and make the draw
    // pile look exactly like the pile in ritual". The old fix put the back on the stack but left
    // two opaque `--c-surface` slabs with a `--c-line` border behind it: that hairline rectangle
    // peeking out of the pile is the reported bug. Every layer is now the printed back, fanned by
    // ui/card-stack.ts, and the layers still sit behind the face inside the card box's stacking
    // context. web/e2e/futa04-pile-back.ts measures the computed styles and the painted pixels.
    const css = styleSource();
    const slabs = /\.pile-stack::before,\s*\.pile-stack::after \{[^}]*content: '[^']*'[^}]*z-index: -1;[^}]*\}/s.exec(css);
    expect(slabs, 'the layer rule carries z-index: -1').not.toBeNull();
    // The negative layer needs its own stacking context to stay inside the card box.
    expect(rule(css, '.pile-card {')).toContain('isolation: isolate;');
    // THE STACK ITSELF MUST PAINT NO PLATE. This is the assertion that was missing: it used to
    // check only the grouped `.pile-stack, .pile-stack::before, .pile-stack::after` block, so the
    // separate `.pile-stack { background: var(--c-surface) }` rule kept filling the deck with an
    // opaque grey rectangle behind the back art and the test still passed (owner saw it again on
    // 2026-11-15). The card presentation's own rule must override both the fill and the hairline.
    const stack = rule(css, '.futa04-cards .dock #deck .pile-stack {');
    expect(stack, 'the deck stack has its own override rule').not.toBe('');
    expect(stack, 'the stack paints no surface fill').not.toContain('--c-surface');
    expect(stack, 'the stack draws no hairline').not.toContain('--c-line');
    expect(stack).toContain('background-color: transparent');
    expect(stack).toContain('border: 0');
    // The old 45° hatch that faked a pattern on a blank slab is gone for the same reason.
    expect(rule(css, '.pile-stack::after {\n  content:')).not.toContain('repeating-linear-gradient');
  });

  it('paints the turn rim above the tile art and under the homes', () => {
    // Owner, 2026-11-14: "the outer rim should be above the grass and ash tiles". It used to sit
    // under `l-tiles`, which let grass and ash paint the board's silhouette and the rim vanished
    // wherever land reached the edge. That order belonged to the removed 4.4px metal bezel; the rim
    // is now a single hairline, so it belongs to the board's edge. It must still stay under the
    // homes (owner: "the frame around board when it's my turn shouldn't cover the smoke / tree") and
    // under `l-fa-front`, which is placed after `l-homes`.
    const board = read('ui/defaultArtBoard.ts');
    expect(board).toContain('insertBefore(turnRim, this.layers.homes)');
    expect(board).not.toContain('insertBefore(turnRim, this.layers.tiles)');
    expect(board).toContain('this.layers.homes.after(this.frontLayer)');
  });
});
