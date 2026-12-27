// RANKED — looking for a game. The page beats every few seconds while its window is open and on screen;
// the server drops a search that has been quiet for ten (server/src/ranked/service.ts), so a closed tab
// can never be handed an opponent. No DOM: the window (./window.ts) paints what this says.
import type { RankedApi } from './api.js';

/** Between two asks of the server. Three fit in its ten seconds of patience. */
export const BEAT_MS = 3_000;
/** After this long with nobody there, the window says so and offers Play online. */
export const QUIET_AFTER_S = 30;
/** Failed asks in a row before the search gives up. */
const TRIES = 4;

export type Stopped = 'account' | 'busy' | 'full' | 'closed' | 'offline';
export type SearchState =
  | { kind: 'idle' }
  | { kind: 'looking'; seconds: number; quiet: boolean }
  | { kind: 'stopped'; why: Stopped };

export type SearchClock = { setTimeout(fn: () => void, ms: number): unknown; clearTimeout(id: unknown): void };

export const whyStopped = (error: unknown): Stopped | null => {
  const { code, status } = (error ?? {}) as { code?: string; status?: number };
  if (code === 'ACCOUNT_NEEDED' || code === 'UNAUTHORIZED') return 'account';
  if (code === 'BUSY_LIVE') return 'busy';
  if (code === 'TOO_MANY_MATCHES') return 'full';
  if (status === 404 || code === 'RATE_LIMITED') return 'closed'; // a server from before Ranked, or a stuck page
  return null; // a dropped request: try again
};

export const createSearch = (o: {
  api: Pick<RankedApi, 'search' | 'stop'>;
  clock: SearchClock;
  visible: () => boolean;
  onState: (s: SearchState) => void;
  /** Once per match, however the news arrives. */
  onMatched: (matchId: string) => void;
}) => {
  let state: SearchState = { kind: 'idle' };
  let run = 0;
  let timer: unknown = null;
  let sinceBeat = 0;
  let asking = false;
  let failures = 0;
  let entered: string | null = null;

  const say = (s: SearchState) => { state = s; o.onState(s); };
  const rest = () => { if (timer !== null) o.clock.clearTimeout(timer); timer = null; };
  const looking = (seconds: number): SearchState => ({ kind: 'looking', seconds, quiet: seconds >= QUIET_AFTER_S });
  const matched = (id: string) => {
    rest();
    if (state.kind !== 'idle') say({ kind: 'idle' });
    if (entered === id) return;
    entered = id;
    o.onMatched(id);
  };

  const beat = async (mine: number): Promise<void> => {
    if (asking) return;
    asking = true;
    sinceBeat = 0;
    try {
      const r = await o.api.search();
      if (r.state === 'matched') return matched(r.matchId); // even if Stop was pressed on the way: the game is made
      failures = 0;
      if (mine === run && state.kind === 'looking') say(looking(Math.max(state.seconds, Math.round(r.waitedMs / 1000))));
    } catch (error) {
      if (mine !== run) return;
      const why = whyStopped(error) ?? (++failures >= TRIES ? 'offline' : null);
      if (why) { rest(); run++; say({ kind: 'stopped', why }); }
    } finally {
      asking = false;
    }
  };
  const tick = () => {
    rest();
    if (state.kind !== 'looking' || !o.visible()) return; // nothing runs while hidden
    timer = o.clock.setTimeout(() => {
      if (state.kind !== 'looking') return;
      say(looking(state.seconds + 1));
      if ((sinceBeat += 1000) >= BEAT_MS) void beat(run);
      tick();
    }, 1000);
  };

  return {
    state: () => state,
    start(): void {
      if (state.kind === 'looking') return;
      run++;
      failures = 0;
      say(looking(0));
      void beat(run);
      tick();
    },
    /** The key, the cross, the phone's Back. A game made at this very moment is still entered. */
    async stop(): Promise<void> {
      if (state.kind !== 'looking') return;
      run++;
      rest();
      say({ kind: 'idle' });
      try { const r = await o.api.stop(); if (r.matchId) matched(r.matchId); } catch { /* the server forgets it by itself */ }
    },
    /** The live listener brought the game first: this search is over, and does not enter it again. */
    taken(matchId: string): boolean {
      if (state.kind !== 'looking') return false;
      run++;
      rest();
      entered = matchId;
      say({ kind: 'idle' });
      return true;
    },
    /** The page was hidden or shown again. */
    visibility(): void {
      if (state.kind !== 'looking') return;
      if (o.visible()) void beat(run);
      tick();
    },
  };
};
