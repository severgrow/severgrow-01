// A Face Down move as animation steps (web/src/logic/anim.ts has the plain ones): the fights first, one after another,
// then what grew; numbers the viewer may not know are 0 ("no number to see"). When the match is decided every tile turns
// up before the ending plays. Pure.
import type { Action, Player, State, Tile } from '../../../src/engine/index.js';
import { fightsOf, hiddenKeys, kindUnder, shownTo } from '../../../src/facedown/index.js';
import type { FaceState } from '../../../src/facedown/index.js';
import { buildSteps } from '../logic/anim.js';
import type { Step } from '../logic/anim.js';

export const faceSteps = (before: FaceState, action: Action, after: FaceState, viewer: Player | null): Step[] => {
  const events = (after.history ?? []).slice(before.history?.length ?? 0), plain = buildSteps(before, action, after, viewer ?? 0, events);
  const mover = before.turnPlayer, fights = before.phase === 'ACT' ? fightsOf(before, action).filter((f) => f.hidden) : [], fought = new Set(fights.map((f) => f.key));
  const secret = (t: Tile | null | undefined) => viewer !== null && !!t && t.owner !== viewer && !!kindUnder(t);
  const card = (id: number) => before.hands[mover].find((c) => c.id === id)!;
  const steps: Step[] = fights.map((f) => ({ k: 'fight', player: mover, key: f.key, card: { ...card(f.card) }, stood: f.stood, won: f.won }));
  const over = after.phase === 'GAME_OVER';
  let up = !over;
  const turnUp = () => {
    if (up) return;
    up = true;
    const tiles = viewer === null ? [] : hiddenKeys(after, viewer).map((key) => ({ key, strength: after.board[key]!.strength }));
    if (tiles.length) steps.push({ k: 'faceup', tiles });
  };
  for (const s of plain) {
    if (s.k === 'discard' && before.phase === 'ACT') continue; // a card lost in a fight: its fight shows it
    if (s.k === 'grow') {
      if (!s.tiles.length) continue;
      const mine = viewer === null || s.player === viewer;
      steps.push({ ...s, tiles: s.tiles.map((t) => {
        // a tile that grew and withered in the same move was never turned up either
        const down = fought.has(t.key) ? null : kindUnder(after.board[t.key]) ?? (after.board[t.key] ? null : 1);
        return { ...t, strength: !mine && down ? 0 : t.strength, ...(down ? { down } : {}) };
      }) });
    } else if (s.k === 'strengthen') {
      const t = after.board[s.key], down = kindUnder(t) ?? 5;
      steps.push({ ...s, down, ...(viewer !== null && s.player !== viewer ? { from: 0, to: 0 } : {}) });
    } else if (s.k === 'fruit') {
      const t = before.board[s.target];
      steps.push({ ...s, strength: secret(t) ? 0 : t?.strength ?? s.strength });
    } else if (s.k === 'strangle' || s.k === 'end') {
      turnUp();
      steps.push(s);
    } else if (s.k === 'sync') {
      turnUp();
      steps.push({ ...s, board: board(viewer === null ? after : shownTo(after, viewer), over || viewer === null) });
    } else steps.push(s);
  }
  return steps;
};

/** A shown board; `open` = nothing lies face down any more. */
const board = (s: State, open: boolean): Record<string, Tile | null> =>
  Object.fromEntries(Object.entries(s.board).map(([k, t]) => {
    if (!t) return [k, null];
    const c = { ...t } as Tile & { down?: unknown };
    if (open) delete c.down;
    return [k, c];
  }));
