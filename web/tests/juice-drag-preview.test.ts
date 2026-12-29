// JUICE PASS 5: PREVIEW WHILE DRAGGING (owner, 2026-12-15; docs/look/JUICE-PLUS.md). Hovering a legal hex
// with a dragged card shows the same ghosts and cut marks a tap would. The preview must be the move
// the DROP would play: one function picks it for both.
import { describe, expect, it } from 'vitest';
import { coordKey, legalActions, viewFor } from '../../src/engine/index.js';
import type { Action, View } from '../../src/engine/index.js';
import { resolveDrag } from '../src/logic/drag.js';
import { EMPTY_SEL } from '../src/logic/interaction.js';
import { previewMove } from '../src/logic/preview.js';
import { dragPreview } from '../src/juice-plus/drag-preview.js';
import { findState } from './ui-helpers.js';

const views = (): View[] => {
  const out: View[] = [];
  for (const seed of [3, 11, 29, 41]) {
    const s = findState(seed, (x) => x.actor === 0 && x.phase === 'ACT' && x.turnNumber >= 6 && legalActions(viewFor(x, 0)).some((a: Action) => a.t === 'Sprout'));
    if (s) out.push(viewFor(s, 0));
  }
  return out;
};

describe('the drag preview is the drop', () => {
  const vs = views();
  it('has positions to test', () => expect(vs.length).toBeGreaterThanOrEqual(3));

  it('over every hex, previews exactly the move a release there would commit', () => {
    let checked = 0;
    for (const v of vs) {
      const legal = legalActions(v);
      const keys = new Set(Object.keys(v.board));
      for (const a of legal) if (a.t === 'Sprout') keys.add(coordKey(a.coord));
      for (const card of v.hand) {
        for (const key of keys) {
          const drop = resolveDrag({ view: v, legal, sel: EMPTY_SEL, source: { kind: 'hand', cardId: card.id }, distance: 80, boardKey: key, overDiscardPile: false, shape: [], upSpeed: 0, upTravel: 0 });
          const shown = dragPreview(v, legal, EMPTY_SEL, card.id, key);
          const committed = drop.commit;
          if (committed?.t === 'Sprout') {
            expect(shown).toEqual(previewMove(v, committed));
            checked++;
          } else {
            expect(shown).toBeNull();
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('shows nothing with no card or no hex, and never changes the view', () => {
    const v = vs[0]!;
    const legal = legalActions(v);
    const frozen = JSON.stringify(v);
    expect(dragPreview(v, legal, EMPTY_SEL, null, '0,0')).toBeNull();
    expect(dragPreview(v, legal, EMPTY_SEL, v.hand[0]!.id, null)).toBeNull();
    for (const card of v.hand) for (const key of Object.keys(v.board)) dragPreview(v, legal, EMPTY_SEL, card.id, key);
    expect(JSON.stringify(v)).toBe(frozen);
  });
});
