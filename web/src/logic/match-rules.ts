// Which rules a match is played by. A plain match goes straight to the engine; a Face Down match (its State says so) to
// src/facedown/. Everything on the page that runs a move or looks at a position asks here, so a new mode is one entry
// and never a special case in the page.
import { apply, viewFor } from '../../../src/engine/index.js';
import type { Action, Player, State, View } from '../../../src/engine/index.js';
import { applyFace, dependsOnFight, fightsOf, isFaceDown, shownTo, viewFace } from '../../../src/facedown/index.js';
import type { FaceState } from '../../../src/facedown/index.js';
import { faceSteps } from '../face-down/steps.js';
import { buildSteps } from './anim.js';
import type { Step } from './anim.js';

export type MatchRules = {
  readonly apply: (s: State, a: Action) => State;
  readonly view: (s: State, p: Player) => View;
  /** The position with everything `viewer` may not know taken out. */
  readonly shown: (s: State, viewer: Player) => State;
  /** What a move looks like to `viewer`; null = a replay, which knows everything. */
  readonly steps: (before: State, a: Action, after: State, viewer: Player | null) => Step[];
  /** Of the cells a placement is planned on: those that grow only if a fight is won. */
  readonly unsure: (s: State, p: Player, cells: readonly string[]) => readonly string[];
  /** Does this move show its player something they did not know? Then it cannot be taken back. */
  readonly reveals: (s: State, a: Action) => boolean;
};

const PLAIN: MatchRules = {
  apply: (s, a) => apply(s, a),
  view: viewFor,
  shown: (s) => s,
  steps: (before, a, after, viewer) => buildSteps(before, a, after, viewer ?? 0),
  unsure: () => [],
  reveals: () => false,
};

/** One picture per position and player, so "is this still the same position?" keeps its plain meaning on the page. */
const pictures = [new WeakMap<State, FaceState>(), new WeakMap<State, FaceState>()] as const;
const picture = (s: FaceState, viewer: Player): FaceState => {
  let p = pictures[viewer].get(s);
  if (!p) { p = shownTo(s, viewer); pictures[viewer].set(s, p); pictures[viewer].set(p, p); }
  return p;
};
const FACE: MatchRules = {
  apply: (s, a) => applyFace(s as FaceState, a),
  view: (s, p) => viewFace(s as FaceState, p),
  shown: (s, viewer) => picture(s as FaceState, viewer),
  steps: (before, a, after, viewer) => faceSteps(before as FaceState, a, after as FaceState, viewer),
  unsure: dependsOnFight,
  reveals: (s, a) => s.phase === 'ACT' && fightsOf(s, a).some((f) => f.hidden),
};

export const rulesFor = (s: State): MatchRules => (isFaceDown(s) ? FACE : PLAIN);
