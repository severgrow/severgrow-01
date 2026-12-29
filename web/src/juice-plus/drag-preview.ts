// JUICE PASS 5: PREVIEW WHILE DRAGGING (owner, 2026-12-15; docs/look/JUICE-PLUS.md).
//
// While a card is dragged, only the legal hexes used to light; the ghosts and cut marks showed only
// for a card that was tapped. Hovering a legal hex now shows them too. The previewed move is asked
// of `resolveDrag` itself, the function the release commits through, so what is shown is always
// exactly what a release there plays (web/tests/juice-drag-preview.test.ts). Read-only.
import type { Action, View } from '../../../src/engine/index.js';
import { DRAG_THRESHOLD_PX, resolveDrag } from '../logic/drag.js';
import type { Sel } from '../logic/interaction.js';
import { previewMove } from '../logic/preview.js';
import type { Preview } from '../logic/preview.js';

// The last answer, kept for the same position, card and hex: a board repaint during one hover
// (card focus, a sound cue) must not simulate the move again. A new position starts over.
let memo: { v: View; legal: readonly Action[]; sel: Sel; cardId: number; hoverKey: string; out: Preview | null } | null = null;

export const dragPreview = (v: View, legal: readonly Action[], sel: Sel, cardId: number | null, hoverKey: string | null): Preview | null => {
  if (cardId === null || hoverKey === null) return null;
  if (memo && memo.v === v && memo.legal === legal && memo.sel === sel && memo.cardId === cardId && memo.hoverKey === hoverKey) return memo.out;
  const out = previewDrop(v, legal, sel, cardId, hoverKey);
  memo = { v, legal, sel, cardId, hoverKey, out };
  return out;
};

const previewDrop = (v: View, legal: readonly Action[], sel: Sel, cardId: number, hoverKey: string): Preview | null => {
  const drop = resolveDrag({
    view: v, legal, sel, source: { kind: 'hand', cardId }, distance: DRAG_THRESHOLD_PX,
    boardKey: hoverKey, overDiscardPile: false, shape: [], upSpeed: 0, upTravel: 0,
  });
  return drop.commit?.t === 'Sprout' ? previewMove(v, drop.commit) : null;
};
