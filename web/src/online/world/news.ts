// WHAT HAPPENED TO YOUR LAND WHILE YOU WERE AWAY, a part of THE PLANET (world/tile-bar.ts shows it).
// Coming back to the Planet says one short true thing about YOU: a tile somebody took, a player who
// passed you, a new neighbour, a place you climbed. The key beside it flies there and picks the tile,
// so the news leads straight to that player's profile and to a challenge.
//
// It is worked out on the page from the public map alone: this device keeps a very small note of the
// last visit (which tiles were mine, who stood behind me) and compares. No request, no timer, nothing
// running at rest. Never a count of the whole world (owner, 2026-10-16) and never a nudge: with
// nothing to say, it says nothing.
//
// Pure except for the note's own storage. No clock: "since" is the newest placement the last visit
// saw, by the server's own stamp, so a device with a wrong clock reads the same news.
import type { KeyValue } from '../../../../server/src/client.js';
import { worldNeighbours } from '../../../../server/src/world.js';
import { ONLINE } from '../../../../src/strings.js';
import { ranking } from '../world-growth.js';
import { homeTile } from './home-tile.js';

type Claims = Parameters<typeof ranking>[0];
type NewsWorld = { claims: Claims; rankings?: Parameters<typeof ranking>[2] };

/** `severgrow.*` (the channel prefixes it). Versioned: a shape change gets a new key. */
export const VISIT_KEY = 'severgrow.world.visit.v1';
/** How many players behind me the note remembers: enough to notice who passed, never the whole table. */
export const VISIT_BEHIND = 12;

/** One visit, as the next one needs it. */
export type Visit = { me: string; since: number; mine: string[]; rank: number | null; behind: string[] };
export type WorldNews = { kind: 'lost' | 'passed' | 'neighbour' | 'climbed'; line: string; cellId: string };

export const visitOf = (world: NewsWorld, me: string): Visit => {
  const rows = ranking(world.claims, me, world.rankings);
  const at = rows.findIndex((row) => row.mine);
  return {
    me,
    since: world.claims.reduce((latest, claim) => Math.max(latest, claim.claimedAt), 0),
    mine: world.claims.filter((claim) => claim.ownerId === me).map((claim) => claim.cellId),
    rank: at < 0 ? null : rows[at]!.rank,
    behind: at < 0 ? [] : rows.slice(at + 1, at + 1 + VISIT_BEHIND).map((row) => row.ownerId),
  };
};

/** The one line worth saying, or null. What was taken comes first, then who passed, then who arrived. */
export const newsSince = (visit: Visit | null, world: NewsWorld, me: string): WorldNews | null => {
  if (!visit || visit.me !== me) return null;
  const byCell = new Map(world.claims.map((claim) => [claim.cellId, claim] as const));
  const nameOf = (claim: Claims[number]) => claim.ownerName ?? 'Player';

  const lost = visit.mine.flatMap((id) => { const now = byCell.get(id); return now && now.ownerId !== me ? [now] : []; });
  if (lost.length) {
    return { kind: 'lost', line: lost.length === 1 ? ONLINE.worldNewsLost(nameOf(lost[0]!)) : ONLINE.worldNewsLostMany(lost.length), cellId: lost[0]!.cellId };
  }

  const rows = ranking(world.claims, me, world.rankings);
  const at = rows.findIndex((row) => row.mine);
  if (at < 0) return null;
  const were = new Set(visit.behind);
  const passed = rows.slice(0, at).filter((row) => were.has(row.ownerId));
  if (passed.length) {
    const nearest = passed[passed.length - 1]!;
    return { kind: 'passed', line: passed.length === 1 ? ONLINE.worldNewsPassed(nearest.name) : ONLINE.worldNewsPassedMany(passed.length), cellId: homeTile(world.claims, nearest.ownerId) };
  }

  const fresh = new Map<string, Claims[number]>();
  for (const claim of world.claims) {
    if (claim.ownerId !== me) continue;
    for (const id of worldNeighbours(claim.cellId)) {
      const near = byCell.get(id);
      if (near && near.ownerId !== me && near.claimedAt > visit.since) fresh.set(id, near);
    }
  }
  if (fresh.size) {
    const newest = [...fresh.values()].sort((a, b) => b.claimedAt - a.claimedAt || (a.cellId < b.cellId ? -1 : 1))[0]!;
    const players = new Set([...fresh.values()].map((claim) => claim.ownerId)).size;
    return { kind: 'neighbour', line: players === 1 ? ONLINE.worldNewsNeighbour(nameOf(newest)) : ONLINE.worldNewsNeighbourMany(players), cellId: newest.cellId };
  }

  const rank = rows[at]!.rank;
  if (visit.rank !== null && rank < visit.rank) return { kind: 'climbed', line: ONLINE.worldNewsClimbed(rank), cellId: homeTile(world.claims, me) };
  return null;
};

const isVisit = (value: unknown): value is Visit => {
  const v = value as Partial<Visit> | null;
  const texts = (list: unknown): boolean => Array.isArray(list) && list.every((item) => typeof item === 'string');
  return !!v && typeof v.me === 'string' && typeof v.since === 'number' && texts(v.mine) && texts(v.behind)
    && (v.rank === null || typeof v.rank === 'number');
};
export const lastVisit = (kv: KeyValue | null): Visit | null => {
  try {
    const parsed: unknown = JSON.parse(kv?.get(VISIT_KEY) ?? 'null');
    return isVisit(parsed) ? parsed : null;
  } catch { return null; }
};
export const rememberVisit = (kv: KeyValue | null, visit: Visit): void => {
  try { kv?.set(VISIT_KEY, JSON.stringify(visit)); } catch { /* private mode: the next visit has no news */ }
};
