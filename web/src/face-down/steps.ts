// A Face Down move as animation steps (web/src/logic/anim.ts has the plain ones). It grows outward from home: what lands
// before the first fight, then the fights, one after another, then what they opened the way to; numbers the viewer may not know are 0 ("no number to see"). When the match is decided every tile turns
// up before the ending plays. Pure.
import { coordKey } from '../../../src/engine/index.js';
import type { Action, Player, State, Tile } from '../../../src/engine/index.js';
import { fightsOf, hiddenKeys, kindUnder, outward, shownTo } from '../../../src/facedown/index.js';
import type { FaceState } from '../../../src/facedown/index.js';
import { buildSteps } from '../logic/anim.js';
import type { Step } from '../logic/anim.js';

export const faceSteps = (before: FaceState, action: Action, after: FaceState, viewer: Player | null): Step[] => {
  const events = (after.history ?? []).slice(before.history?.length ?? 0), plain = buildSteps(before, action, after, viewer ?? 0, events);
  const mover = before.turnPlayer, fights = before.phase === 'ACT' ? fightsOf(before, action).filter((f) => f.hidden) : [], fought = new Set(fights.map((f) => f.key));
  const secret = (t: Tile | null | undefined) => viewer !== null && !!t && t.owner !== viewer && !!kindUnder(t);
  const card = (id: number) => before.hands[mover].find((c) => c.id === id)!;
  const steps: Step[] = fights.map((f) => ({ k: 'fight', player: mover, key: f.key, card: { ...card(f.card) }, stood: f.stood, won: f.won }));
  // cards of mine that a lost fight kept from landing: they stay in the hand, and the fight that stopped them says so
  if (action.t === 'Bloom' && mover === viewer && fights.some((f) => !f.won)) {
    const used = new Set(plain.flatMap((s) => (s.k === 'grow' ? s.tiles.map((t) => t.key) : [])).concat([...fought]));
    const kept = action.cards.filter((_, i) => !used.has(coordKey(action.hexes[i]!)));
    const stop = steps.filter((s) => s.k === 'fight' && !s.won).at(-1);
    if (kept.length && stop?.k === 'fight') stop.kept = kept;
  }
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
      const tiles = s.tiles.map((t) => {
        const down = fought.has(t.key) ? null : kindUnder(after.board[t.key]);
        return { ...t, strength: !mine && down ? 0 : t.strength, ...(down ? { down } : {}) };
      });
      const free = new Set(fights.length ? outward(before.board, mover, tiles.map((t) => t.key), (i) => fought.has(tiles[i]!.key)).reached.map((i) => tiles[i]!.key).filter((k) => !fought.has(k)) : []);
      const first = tiles.filter((t) => free.has(t.key)), rest = tiles.filter((t) => !free.has(t.key));
      // the Bloom's own light and chord belong to the last tiles of it, so they come once
      if (first.length) steps.unshift({ ...s, style: rest.length ? 'sprout' : s.style, tiles: first });
      if (rest.length) steps.push({ ...s, tiles: rest });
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
