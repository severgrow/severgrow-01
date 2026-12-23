// How good a position is for one player, in points, from the board alone: what the PACT bots weigh a
// power with. Land, what each side could lose to one cut, how close each home is to being surrounded,
// and the empty ground each side reaches first. Public facts only; pure.
import { allNeighbors, coordKey, homeCoord, onBoard, parseKey, scores } from '../../engine/index.js';
import type { Player, State } from '../../engine/index.js';
import { threats } from '../evaluate.js';

type Ctx = Pick<State, 'board' | 'terrain' | 'config'>;
export const WORTH = { threat: 0.35, reach: 0.35, ring: [0, 0.4, 1, 2, 3.5, 6, 10] } as const;

/** Steps from a player's land to every empty hex, over empty ground only. */
const distances = (c: Ctx, p: Player): Map<string, number> => {
  const out = new Map<string, number>();
  let edge = Object.keys(c.board).filter((k) => c.board[k]?.owner === p);
  const seen = new Set(edge);
  for (let d = 1; edge.length; d++) {
    const next: string[] = [];
    for (const k of edge)
      for (const n of allNeighbors(parseKey(k))) {
        const nk = coordKey(n);
        if (seen.has(nk) || !(nk in c.board) || c.terrain[nk] === 'rock' || c.board[nk]) continue;
        seen.add(nk);
        out.set(nk, d);
        next.push(nk);
      }
    edge = next;
  }
  return out;
};

/** How many of a home's six sides are closed (off the board, rock or an enemy tile), once any enemy stands there. */
const closing = (c: Ctx, p: Player): number => {
  let shut = 0;
  let enemy = 0;
  for (const n of allNeighbors(homeCoord(p, c.config))) {
    const k = coordKey(n);
    const t = c.board[k];
    if (!onBoard(n, c.config) || c.terrain[k] === 'rock') shut++;
    else if (t && t.owner !== p) { shut++; enemy++; }
  }
  return enemy ? shut : 0;
};

export const worthOf = (c: Ctx, me: Player): number => {
  const opp: Player = me === 0 ? 1 : 0;
  const s = scores(c);
  const mine = distances(c, me);
  const theirs = distances(c, opp);
  let reach = 0;
  for (const k of Object.keys(c.board)) {
    if (c.board[k] || c.terrain[k] === 'rock') continue;
    const a = mine.get(k) ?? 99;
    const b = theirs.get(k) ?? 99;
    if (a !== b) reach += (a < b ? 1 : -1) * (c.terrain[k] === 'rich' ? 2 : 1);
  }
  const loss = (p: Player) => threats(c, p)[0]?.loss ?? 0;
  return s[me] - s[opp] + WORTH.reach * reach - WORTH.threat * (loss(me) - loss(opp)) - WORTH.ring[closing(c, me)]! + WORTH.ring[closing(c, opp)]!;
};
