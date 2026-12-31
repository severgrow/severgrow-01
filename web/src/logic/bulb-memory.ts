// WHAT THE BULB HAS LEARNED ABOUT THIS PLAYER, on this device only (docs/game/BULB.md: "a rule you use well is not
// explained again"). Pure: a small record in, a small record out.
//
// An idea is KNOWN once the player has used it alone four times and did not leave the last one lying. Known ideas no longer
// light the bulb. `said`: ideas the levels have already put into words once.
import type { Event } from '../../../src/engine/index.js';
import type { Idea, IdeaKind } from './bulb.js';

export type BulbMemory = { v: 1; did: Partial<Record<IdeaKind, number>>; left: IdeaKind[]; said: IdeaKind[] };
export const BULB_MEMORY_KEY = 'severgrow.bulb.v1';
export const KNOWN_AFTER = 4;
export const emptyMemory = (): BulbMemory => ({ v: 1, did: {}, left: [], said: [] });

export const readMemory = (raw: string | null): BulbMemory => {
  try {
    const m = JSON.parse(raw ?? '') as Partial<BulbMemory> | null;
    if (m?.v !== 1) return emptyMemory();
    const list = (x: unknown): IdeaKind[] => (Array.isArray(x) ? x.filter((k): k is IdeaKind => typeof k === 'string') : []);
    const did: BulbMemory['did'] = {};
    for (const [k, n] of Object.entries(m.did && typeof m.did === 'object' ? m.did : {})) if (typeof n === 'number' && n > 0) did[k as IdeaKind] = Math.min(99, Math.floor(n));
    return { v: 1, did, left: list(m.left), said: list(m.said) };
  } catch { return emptyMemory(); }
};

export const known = (m: BulbMemory): ReadonlySet<IdeaKind> =>
  new Set((Object.keys(m.did) as IdeaKind[]).filter((k) => (m.did[k] ?? 0) >= KNOWN_AFTER && !m.left.includes(k)));

/** The ideas a turn's moves used, from the match's own record (`events`: this turn's, by `me`). */
export const usedKinds = (events: readonly Event[], me: 0 | 1): IdeaKind[] => {
  const out = new Set<IdeaKind>();
  for (const e of events) {
    if (e.t === 'Bloom' && e.player === me) out.add('bloom');
    else if (e.t === 'MegaBomb' && e.player === me) out.add('blast');
    else if (e.t === 'Draw' && e.player === me && e.from === 'discard') out.add('pile');
    else if (e.t === 'Sever' && e.player !== me) out.add('cut');
  }
  return [...out];
};

/** A turn of mine is over. `offered`: the good ideas the bulb had in it. `asked`: ideas it was asked to show (help is not learning). */
export const learn = (m: BulbMemory, offered: readonly Idea[], used: readonly IdeaKind[], asked: ReadonlySet<IdeaKind>): BulbMemory => {
  const did = { ...m.did };
  for (const k of used) if (!asked.has(k)) did[k] = Math.min(99, (did[k] ?? 0) + 1);
  const missed = [...new Set(offered.filter((i) => i.tone === 'good' && i.move && !used.includes(i.kind)).map((i) => i.kind))];
  return { ...m, did, left: [...new Set([...m.left.filter((k) => !used.includes(k)), ...missed])] };
};
export const saidNow = (m: BulbMemory, kind: IdeaKind): BulbMemory => (m.said.includes(kind) ? m : { ...m, said: [...m.said, kind] });
