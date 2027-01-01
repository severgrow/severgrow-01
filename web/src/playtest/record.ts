// A WATCHED FIRST SESSION, IN PLAIN WORDS (docs/look/PLAN-2027-01.md G, docs/publish/WATCHING-NEWCOMERS.md). Pure: the
// log of one session in, the lines a person copies by hand out. No names, no device, no clock time: only how long.
import type { PlayNote } from './note.js';

/** One thing that happened, and when (milliseconds since the session began). */
export type Entry = PlayNote & { readonly at: number };
/** A long evening's worth; past it the oldest are kept, because the first minutes are what is studied. */
export const MAX_ENTRIES = 1500;
export const add = (log: readonly Entry[], n: PlayNote, at: number): readonly Entry[] =>
  log.length >= MAX_ENTRIES ? log : [...log, { ...n, at: Math.max(0, Math.round(at)) }];

/** A stored log, or an empty one when it is not one. */
export const parseLog = (raw: string | null): readonly Entry[] => {
  try {
    const v: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(v) ? v.filter((e): e is Entry => typeof e === 'object' && e !== null && typeof e.at === 'number' && typeof e.what === 'string') : [];
  } catch { return []; }
};

const long = (ms: number): string => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};
const counted = (names: readonly string[]): string =>
  [...new Set(names)].map((n) => `${n} ${names.filter((m) => m === n).length}`).join(', ');

type Game = { readonly start: number; readonly entries: Entry[] };
/** One game runs from its screen opening to its end, or to leaving it. */
const gamesOf = (log: readonly Entry[]): Game[] => {
  const games: Game[] = [];
  let now: Game | null = null;
  for (const e of log) {
    if (e.what === 'screen') {
      if (e.name === 'game') { if (!now || now.entries.length) games.push(now = { start: e.at, entries: [] }); } else now = null;
    } else if (now) {
      now.entries.push(e);
      if (e.what === 'end') now = null;
    }
  }
  return games.filter((g) => g.entries.some((e) => e.what === 'move' || e.what === 'wrong'));
};

const gameLines = (g: Game): string[] => {
  const moves = g.entries.filter((e) => e.what === 'move');
  const level = moves[0]?.level ?? 0;
  const end = g.entries.find((e) => e.what === 'end');
  const last = g.entries.at(-1)!.at;
  const result = !end ? 'left before the end' : end.won === null ? 'draw' : end.won ? 'won' : 'lost';
  // The longest wait for a move of theirs; time with the page hidden is not thinking.
  let wait = 0, before = '', from = g.start, gone = false;
  for (const e of g.entries) {
    if (e.what === 'away') gone = true;
    if (e.what === 'move') {
      if (!gone && e.at - from > wait) { wait = e.at - from; before = e.kind; }
      gone = false;
    }
    if (e.what === 'move' || e.what === 'back') from = e.at;
  }
  const wrong = g.entries.flatMap((e) => (e.what === 'wrong' ? [e.phase] : []));
  return [
    `${level ? `Level ${level}` : 'Match'}: ${result} after ${long(last - g.start)}, ${moves.length} ${moves.length === 1 ? 'move' : 'moves'}`,
    ...(moves[0] ? [`  first move after ${long(moves[0].at - g.start)}; longest wait ${long(wait)}, before ${before}`] : []),
    `  wrong taps: ${wrong.length ? `${wrong.length} (${counted(wrong)})` : 'none'}`,
  ];
};

export const report = (log: readonly Entry[]): string => {
  const games = gamesOf(log);
  if (!games.length) return 'Nothing recorded yet. Play a game first.';
  // Closing the page at the end is not leaving it.
  const away = log.filter((e, i) => e.what === 'away' && i < log.length - 1).length;
  return [
    `First session: ${long(log.at(-1)!.at)}, ${games.length} ${games.length === 1 ? 'game' : 'games'}${away ? `, left the page ${away}x` : ''}`,
    ...games.flatMap(gameLines),
  ].join('\n');
};
