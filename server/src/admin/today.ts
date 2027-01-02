// THE ADMIN'S TODAY PAGE (launch readiness, 2026-11-23): the one page the owner opens most days.
//
// Pure: the stores gather FACTS (test accounts already left out; Postgres in postgres.ts, the dev
// server in memory.ts) and this turns them into plain sentences and numbers. Days are UTC days.
//   * health: "Everything OK", or exactly what is wrong (slow database, an error spike);
//   * four numbers against yesterday: new players, players here, online games, came back;
//   * new players by source (today, last 7 days);
//   * the first-session funnel of the last 7 days' new players, with the biggest drop in words;
//   * day-1 and day-7 return by source, only for cohorts whose day is COMPLETE;
//   * the latest feedback, and error types first seen in the last 24 hours.

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const addDays = (day: string, n: number): string => dayOf(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS);
const pct = (n: number, of: number): string => `${of ? Math.round((n / of) * 100) : 0}%`;

export type TodayFacts = {
  /** Players created in the last ~15 days (enough for every figure here). */
  players: { id: string; createdAt: number }[];
  days: { playerId: string; day: string }[];
  milestones: { playerId: string; name: string }[];
  sources: { playerId: string; source: string | null; referrer: string | null }[];
  finishedMatches: { finishedAt: number }[];
  /** Player feedback ("Report a problem") of the last few days, newest first. */
  reports: { id: string; at: number; message: string; playerName: string | null }[];
  /** Crash reports of the last 7 days. */
  crashes: { id: string; at: number; message: string; build: string | null }[];
  /** Player reports (chat/name) waiting for a decision. */
  openReports: number;
  /** The database round trip the router timed, or null when it failed. */
  dbMs: number | null;
};

export type TodayNumber = { today: number; yesterday: number };
export type AdminToday = {
  health: { ok: boolean; line: string };
  numbers: {
    newPlayers: TodayNumber;
    playersToday: TodayNumber;
    onlineGames: TodayNumber;
    cameBack: TodayNumber;
    cameBackLine: string;
  };
  sources: { today: { label: string; count: number }[]; week: { label: string; count: number }[] };
  funnel: { steps: { key: string; label: string; count: number }[]; biggestDrop: string | null; leftFast: string | null; window: string };
  returns: { label: string; day1: ReturnFigure | null; day7: ReturnFigure | null }[];
  feedback: { id: string; at: number; line: string }[];
  errors: { id: string; line: string; count: number; firstAt: number }[];
  openReports: number;
};
export type ReturnFigure = { came: number; of: number; line: string };

const FUNNEL: { key: string; label: string; milestone: string; plain: string }[] = [
  { key: 'opened', label: 'Opened', milestone: 'opened', plain: 'opening the game' },
  { key: 'lesson1', label: 'Level 1', milestone: 'lesson1_done', plain: 'level 1' },
  { key: 'lesson3', label: 'Level 3', milestone: 'lesson3_done', plain: 'level 3' },
  { key: 'lesson10', label: 'Level 10', milestone: 'lesson10_done', plain: 'level 10' },
  { key: 'practice', label: 'Practice', milestone: 'practice_done', plain: 'a Practice game' },
  { key: 'online', label: 'Online', milestone: 'online_done', plain: 'an online game' },
  { key: 'signedIn', label: 'Signed in', milestone: 'signed_in', plain: 'signing in' },
];

/** A source's label: the link's tag, else the referring domain, else "Direct". */
const labelOf = (src: { source: string | null; referrer: string | null } | undefined): string =>
  src?.source || src?.referrer || 'Direct';

const bySource = (ids: string[], sources: Map<string, { source: string | null; referrer: string | null }>) => {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(labelOf(sources.get(id)), (counts.get(labelOf(sources.get(id))) ?? 0) + 1);
  // Most first; among equals the named sources first and "Direct" last, then alphabetical.
  return [...counts].map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || Number(a.label === 'Direct') - Number(b.label === 'Direct') || a.label.localeCompare(b.label));
};

/** The first line of a message, trimmed to a readable length. */
const firstLine = (text: string, max = 90): string => {
  const line = (text.split('\n')[0] ?? '').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

export const shapeToday = (f: TodayFacts, now: number): AdminToday => {
  const today = dayOf(now);
  const yesterday = addDays(today, -1);
  const dayBefore = addDays(today, -2);
  const sources = new Map(f.sources.map((s) => [s.playerId, s]));
  const createdDay = new Map(f.players.map((p) => [p.id, dayOf(p.createdAt)]));
  const here = new Map<string, Set<string>>(); // day -> players
  for (const d of f.days) {
    const set = here.get(d.day) ?? new Set<string>();
    set.add(d.playerId);
    here.set(d.day, set);
  }
  // A player's day of joining counts as a day they were here, whatever else was recorded.
  for (const p of f.players) {
    const d = dayOf(p.createdAt);
    const set = here.get(d) ?? new Set<string>();
    set.add(p.id);
    here.set(d, set);
  }
  const hereOn = (d: string) => here.get(d) ?? new Set<string>();
  const joinedOn = (d: string) => f.players.filter((p) => dayOf(p.createdAt) === d);
  const cameBackOn = (d: string) => {
    const before = hereOn(addDays(d, -1));
    return { came: [...hereOn(d)].filter((id) => before.has(id)).length, of: before.size };
  };
  const gamesOn = (d: string) => f.finishedMatches.filter((m) => dayOf(m.finishedAt) === d).length;
  const back = cameBackOn(today);

  // Funnel: players who joined in the last seven days (today included).
  const weekStart = addDays(today, -6);
  const recent = f.players.filter((p) => dayOf(p.createdAt) >= weekStart).map((p) => p.id);
  const recentSet = new Set(recent);
  const reached = new Map<string, Set<string>>();
  for (const m of f.milestones) {
    if (!recentSet.has(m.playerId)) continue;
    const set = reached.get(m.name) ?? new Set<string>();
    set.add(m.playerId);
    reached.set(m.name, set);
  }
  const steps = FUNNEL.map((s) => ({ key: s.key, label: s.label, count: reached.get(s.milestone)?.size ?? 0 }));
  let biggestDrop: string | null = null;
  let worst = 0;
  // The first levels are the funnel's spine: opened -> level 1 -> level 3 (Practice opens) -> level 10 (online opens).
  for (let i = 0; i < 3; i++) {
    // "Most people" = the most PEOPLE lost at one step (not the steepest share of a tiny group).
    const from = steps[i]!.count;
    const lost = from - steps[i + 1]!.count;
    if (from > 0 && lost > worst) {
      worst = lost;
      biggestDrop = i === 0
        ? `Most people leave before finishing level 1: ${lost} of ${from} never finish it.`
        : `Most people stop after ${FUNNEL[i]!.plain}: ${lost} of ${from} never finish ${FUNNEL[i + 1]!.plain}.`;
    }
  }
  const opened = reached.get('opened')?.size ?? 0;
  const stayed = reached.get('stayed_60s')?.size ?? 0;
  const leftFast = opened > 0 && reached.has('stayed_60s') ? `Left within a minute: ${opened - stayed} of ${opened} (${pct(opened - stayed, opened)}).` : null;

  // Returns: cohorts by join day, only complete windows (day 1 = the day after; day 7 = a week after).
  const cohorts = new Map<string, { label: string; d1: { came: number; of: number }; d7: { came: number; of: number } }>();
  for (const p of f.players) {
    const joined = createdDay.get(p.id)!;
    const label = labelOf(sources.get(p.id));
    const c = cohorts.get(label) ?? { label, d1: { came: 0, of: 0 }, d7: { came: 0, of: 0 } };
    const d1 = addDays(joined, 1);
    const d7 = addDays(joined, 7);
    if (d1 < today) { c.d1.of += 1; if (hereOn(d1).has(p.id)) c.d1.came += 1; }
    if (d7 < today) { c.d7.of += 1; if (hereOn(d7).has(p.id)) c.d7.came += 1; }
    cohorts.set(label, c);
  }
  const returns = [...cohorts.values()]
    .filter((c) => c.d1.of > 0)
    .map((c) => ({
      label: c.label,
      day1: { came: c.d1.came, of: c.d1.of, line: `came back the next day: ${c.d1.came} of ${c.d1.of} (${pct(c.d1.came, c.d1.of)})` },
      day7: c.d7.of > 0 ? { came: c.d7.came, of: c.d7.of, line: `came back a week later: ${c.d7.came} of ${c.d7.of} (${pct(c.d7.came, c.d7.of)})` } : null,
    }))
    .sort((a, b) => b.day1.of - a.day1.of || a.label.localeCompare(b.label));

  // Feedback and new error types (last 24 h).
  const feedback = f.reports
    .filter((r) => r.at >= now - DAY_MS)
    .sort((a, b) => b.at - a.at)
    .slice(0, 8)
    .map((r) => ({ id: r.id, at: r.at, line: `${r.playerName ? `${r.playerName}: ` : ''}${firstLine(r.message)}` }));
  const groups = new Map<string, { id: string; count: number; firstAt: number; lastAt: number }>();
  for (const c of f.crashes) {
    const key = firstLine(c.message);
    const g = groups.get(key) ?? { id: c.id, count: 0, firstAt: c.at, lastAt: c.at };
    g.count += 1;
    if (c.at < g.firstAt) g.firstAt = c.at;
    if (c.at > g.lastAt) { g.lastAt = c.at; g.id = c.id; }
    groups.set(key, g);
  }
  const errors = [...groups]
    .filter(([, g]) => g.firstAt >= now - DAY_MS)
    .sort((a, b) => b[1].lastAt - a[1].lastAt)
    .slice(0, 8)
    .map(([line, g]) => ({ id: g.id, line, count: g.count, firstAt: g.firstAt }));

  // Health, in plain words.
  const problems: string[] = [];
  if (f.dbMs === null) problems.push('The database is not answering');
  else if (f.dbMs > 1_500) problems.push(`Slow responses: the database took ${(f.dbMs / 1000).toFixed(1)} s`);
  const lastHour = f.crashes.filter((c) => c.at >= now - HOUR_MS).length;
  const weekly = f.crashes.filter((c) => c.at >= now - 7 * DAY_MS).length;
  const usual = weekly / (7 * 24);
  if (lastHour >= 10 && lastHour > usual * 5) problems.push(`Error spike: ${lastHour} errors in the last hour (usually about ${Math.max(1, Math.round(usual))})`);
  const health = problems.length ? { ok: false, line: problems.join('. ') } : { ok: true, line: 'Everything OK' };

  return {
    health,
    numbers: {
      newPlayers: { today: joinedOn(today).length, yesterday: joinedOn(yesterday).length },
      playersToday: { today: hereOn(today).size, yesterday: hereOn(yesterday).size },
      onlineGames: { today: gamesOn(today), yesterday: gamesOn(yesterday) },
      cameBack: { today: back.came, yesterday: cameBackOn(yesterday).came },
      cameBackLine: back.of === 0 ? 'Nobody was here yesterday to come back.' : `${back.came} of ${back.of} players from yesterday came back today (${pct(back.came, back.of)})`,
    },
    sources: { today: bySource(joinedOn(today).map((p) => p.id), sources), week: bySource(recent, sources) },
    funnel: { steps, biggestDrop, leftFast, window: 'New players of the last 7 days' },
    returns,
    feedback,
    errors,
    openReports: f.openReports,
  };
  void dayBefore;
};
