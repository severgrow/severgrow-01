// CONTENT STUDIO — the PLANNER (pure): which clips to make this week, the posting log, and what
// the numbers say. No clocks and no storage here; the page passes dates in and saves the result.
import { clipSet, isClipSet } from './sets.js';
import type { ClipSet } from './sets.js';
import { FORMATS, FORMAT_INFO, HOOK_SETS, fits, hooksFor } from './script.js';
import type { FormatId } from './script.js';
import { isBlitzBoard } from './finder.js';
import { exciting, extremeOf } from './excitement.js';
import type { Moment, MomentDifficulty } from './moments.js';

export const PLATFORMS = ['tiktok', 'yt', 'ig'] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_NAME: Readonly<Record<Platform, string>> = Object.freeze({ tiktok: 'TikTok', yt: 'YouTube Shorts', ig: 'Instagram Reels' });

export type PlannedClip = {
  id: string;
  format: FormatId;
  number: number;
  momentIds: string[];
  hookVariant: number;
  hookText: string;
  difficulty: MomentDifficulty | null;
  /** The day of the plan this clip is for (1 = the first day), or 0 for a clip made on its own. */
  day: number;
  /** The date the clip was made (YYYY-MM-DD). */
  made: string;
  /** The earned set you wear in it (src/studio/sets.ts). Absent: Garden. */
  set?: ClipSet;
};

export type Post = {
  clipId: string;
  platform: Platform;
  /** YYYY-MM-DD */
  date: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  /** Visits from the clip's tracked link (typed in, or read from the admin page's sources). */
  visits: number;
};

export type StudioState = {
  version: 1;
  /** The next series number per format: "No. 014" never repeats. */
  counters: Record<FormatId, number>;
  clips: PlannedClip[];
  posts: Post[];
};

export const emptyState = (): StudioState => ({
  version: 1,
  counters: Object.fromEntries(FORMATS.map((f) => [f, 1])) as Record<FormatId, number>,
  clips: [],
  posts: [],
});

/** Read a saved or imported state; anything malformed is dropped rather than trusted. */
export const parseState = (raw: unknown): StudioState => {
  const out = emptyState();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Partial<StudioState>;
  if (r.counters && typeof r.counters === 'object') for (const f of FORMATS) if (Number.isInteger(r.counters[f]) && r.counters[f]! >= 1) out.counters[f] = r.counters[f]!;
  const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
  const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  if (Array.isArray(r.clips)) {
    for (const c of r.clips as Partial<PlannedClip>[]) {
      if (!c || !FORMATS.includes(c.format as FormatId) || !/^[a-z][0-9]{3}$/.test(text(c.id, 8)) || !Array.isArray(c.momentIds)) continue;
      out.clips.push({
        id: text(c.id, 8), format: c.format as FormatId, number: count(c.number), momentIds: c.momentIds.map((m) => text(m, 16)).slice(0, 3), hookVariant: count(c.hookVariant),
        hookText: text(c.hookText, 80), difficulty: c.difficulty === 'easy' || c.difficulty === 'medium' || c.difficulty === 'hard' ? c.difficulty : null, day: count(c.day), made: text(c.made, 10),
        ...(isClipSet(c.set) ? { set: c.set } : {}),
      });
    }
  }
  if (Array.isArray(r.posts)) {
    for (const p of r.posts as Partial<Post>[]) {
      if (!p || !PLATFORMS.includes(p.platform as Platform) || !/^[a-z][0-9]{3}$/.test(text(p.clipId, 8))) continue;
      out.posts.push({ clipId: text(p.clipId, 8), platform: p.platform as Platform, date: text(p.date, 10), views: count(p.views), likes: count(p.likes), comments: count(p.comments), shares: count(p.shares), visits: count(p.visits) });
    }
  }
  return out;
};

export const usedMomentIds = (state: StudioState): Set<string> => new Set(state.clips.flatMap((c) => c.momentIds));

/** The board a moment is played on (a level number, or the Practice board). */
export const boardOf = (m: Moment): string => `${m.level ?? 'practice'}`;

/** A moment whose game the engine says the player wins (its clip may end on the planet). */
export const wonGame = (m: Moment): boolean => m.metrics.wins || m.metrics.finalTurnWin;

/** A story the player loses. */
export const lostStory = (m: Moment): boolean => m.story?.kind === 'heartbreak' || m.story?.kind === 'lastWord';

/** The moments a format can use, best first. */
const poolFor = (format: FormatId, library: readonly Moment[], difficulty?: MomentDifficulty): Moment[] => {
  const by = (score: (m: Moment) => number) => (a: Moment, b: Moment): number => score(b) - score(a) || a.id.localeCompare(b.id);
  const fit = library.filter((m) => (format === 'emh' ? m.kinds.includes('puzzle') : fits(format, [m]) === null) && (!difficulty || format === 'story' || format === 'saga' || m.difficulty === difficulty));
  switch (format) {
    case 'flip':
      return fit.sort(by((m) => m.metrics.changed * 4 + m.satisfaction + (m.kinds.includes('blast') ? 12 : 0)));
    case 'comeback':
      return fit.sort(by((m) => (m.metrics.scoreBefore[1] - m.metrics.scoreBefore[0]) * 6 + m.satisfaction));
    case 'close':
      return fit.sort(by((m) => (m.missing?.swing ?? 0) * 5 - m.metrics.swing * 3 + m.satisfaction * 0.2));
    case 'blitz':
      return fit.filter((m) => isBlitzBoard(m.level)).sort(by((m) => m.satisfaction + (m.metrics.wins || m.metrics.finalTurnWin ? 25 : 0)));
    case 'story':
    case 'saga': {
      // The two stories of each length take turns at the top, THE LOST ONE FIRST (owner, 2026-12-02:
      // "a bit more losing clips too"): a loss is the clip people argue with, so the first story a
      // week takes is one, and they alternate from there.
      const back = fit.filter((m) => m.story?.kind === 'strikeBack' || m.story?.kind === 'rally').sort(by((m) => m.satisfaction));
      const fall = fit.filter((m) => m.story?.kind === 'heartbreak' || m.story?.kind === 'lastWord').sort(by((m) => m.satisfaction));
      const out: Moment[] = [];
      for (let n = 0; n < Math.max(back.length, fall.length); n++) {
        if (fall[n]) out.push(fall[n]!);
        if (back[n]) out.push(back[n]!);
      }
      return out;
    }
    case 'ab':
      // the other move should look like a real choice: the closer it is, the better the question
      return fit.sort(by((m) => m.satisfaction - Math.abs(m.metrics.margin - 5) * 3));
    default:
      return fit.sort(by((m) => m.satisfaction));
  }
};

/**
 * Pick the moment(s) for one clip: the best that fit, not used before, not on a board already in
 * this batch. `skip` passes over the first few candidates (the page's "re-roll").
 */
export type PickOptions = {
    boards?: ReadonlySet<string>;
    difficulty?: MomentDifficulty | undefined;
    /** How many stories this batch already holds. */
    tale?: number;
    /** Won games first (they end on the planet): the owner's "make it easy to regenerate on clips with won". */
    won?: boolean;
    /**
     * EXCITING MOVES ONLY (owner, 2026-12-03: "a filter that will narrow clips down to most exciting
     * ones, so there's no wack weak moves on it -- unless they're followed by a game changing move in
     * either way"): only moments `exciting` passes (src/studio/excitement.ts). When none is left for
     * a format the answer is null; nothing weaker is picked in its place.
     */
    exciting?: boolean;
    /**
     * A ROLLED PICK (owner, 2026-12-11: "they always should be random"): with a source of numbers
     * (`roller`) the pick is one of the moments that fit, chosen by chance and leaning to the most
     * extreme (`rolled`), instead of the next in the fixed order. `skip` then means nothing.
     */
    rand?: (() => number) | undefined;
};

/**
 * A source of numbers from 0 up to 1 for one press: the same seed gives the same run (mulberry32),
 * so a rolled plan is still a pure function of what it is given. The page makes the seed.
 */
export const roller = (seed: number): (() => number) => {
  let a = (seed >>> 0) ^ 0x9e3779b9;
  return (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * One of `list` by chance, LEANING TO THE MOST EXTREME: the list is put most extreme first and the
 * chance is squared, so half the picks come from the top quarter, seven in ten from the top half,
 * and the mildest still gets its turn.
 */
export const rolled = (list: readonly Moment[], format: FormatId, rand: () => number): Moment | undefined => {
  if (list.length === 0) return undefined;
  const ranked = [...list].sort((a, b) => extremeOf(b, format) - extremeOf(a, format) || a.id.localeCompare(b.id));
  return ranked[Math.min(ranked.length - 1, Math.floor(ranked.length * rand() ** 2))];
};

export const momentsFor = (
  format: FormatId,
  library: readonly Moment[],
  used: ReadonlySet<string>,
  skip = 0,
  o: PickOptions = {},
): Moment[] | null => {
  const free = (m: Moment): boolean => !used.has(m.id) && (!o.exciting || exciting(m, format));
  const offBoard = (m: Moment): boolean => !o.boards?.has(boardOf(m));
  const rand = o.rand;
  /** By chance among `list`: on a board not yet in the batch where there is one. */
  const chance = (list: readonly Moment[]): Moment | undefined => {
    const away = list.filter(offBoard);
    return rolled(away.length ? away : list, format, rand!);
  };
  if (format === 'emh') {
    const picks: Moment[] = [];
    for (const d of ['easy', 'medium', 'hard'] as MomentDifficulty[]) {
      const pool = poolFor('emh', library, d).filter((m) => free(m) && !picks.some((p) => boardOf(p) === boardOf(m)));
      const pick = rand ? chance(pool) : pool.filter(offBoard)[skip] ?? pool[skip] ?? pool[0];
      if (!pick) return null;
      picks.push(pick);
    }
    return picks;
  }
  const ranked = poolFor(format, library, o.difficulty).filter(free);
  if (rand) {
    // won games first: while one is left, only they are in the draw
    const won = o.won ? ranked.filter(wonGame) : [];
    let draw = won.length ? won : ranked;
    if ((format === 'story' || format === 'saga') && !won.length) {
      // a lost game or a won one, a coin each time (owner, 2026-12-02: "a bit more losing clips too")
      const wantLost = rand() < 0.5;
      const side = draw.filter((m) => lostStory(m) === wantLost);
      if (side.length) draw = side;
    }
    const pick = chance(draw);
    return pick ? [pick] : null;
  }
  // won games first, each group in its own order
  const pool = o.won ? [...ranked.filter(wonGame), ...ranked.filter((m) => !wonGame(m))] : ranked;
  if ((format === 'story' || format === 'saga') && !(o.won && pool.some(wonGame))) {
    // A LOST GAME FIRST, THEN A WON ONE, in turn (owner, 2026-12-02: "a bit more losing clips too"):
    // the first story of a batch is a loss, the next a win, and a re-roll moves on the same way.
    const turn = skip + (o.tale ?? 0);
    const wantLost = turn % 2 === 0;
    const nth = Math.floor(skip / 2);
    const of = (lost: boolean): Moment[] => pool.filter((m) => lostStory(m) === lost);
    for (const list of [of(wantLost), of(!wantLost)]) {
      const pick = list.filter(offBoard)[nth] ?? list[nth] ?? list[0];
      if (pick) return [pick];
    }
    return null;
  }
  const fresh = pool.filter(offBoard);
  const pick = (fresh.length > skip ? fresh : pool)[skip % Math.max(1, (fresh.length > skip ? fresh : pool).length)];
  return pick ? [pick] : null;
};

// ---- new moments every time -------------------------------------------------------------------
//
// OWNER, 2026-12-11: "the clips generate the same moments all the time - make it very easy to refresh
// the moments for completely new scenarios". A pick used to pass over only the moments KEPT in the
// plan, so until a clip was kept every press dealt the same best-ranked moments. The page now also
// remembers what it has SHOWN, oldest first, and a pick passes over those too. When every moment a
// format can use has been shown, the one shown longest ago comes round again (and the page says so);
// a kept moment never does.

/** The most moments the shown-list holds (the library is a few thousand; this only stops endless growth). */
export const SEEN_CAP = 12_000;

/** Add moments just shown: each id is in the list once, the newest at the end. */
export const markSeen = (seen: readonly string[], ids: readonly string[]): string[] => {
  // an id given twice counts where it was given last
  const now = [...new Set([...ids].reverse())].reverse();
  const again = new Set(now);
  return [...seen.filter((id) => !again.has(id)), ...now].slice(-SEEN_CAP);
};

/** Read a stored shown-list back; anything that is not a moment id is dropped. */
export const parseSeen = (raw: unknown): string[] =>
  Array.isArray(raw) ? markSeen([], raw.filter((v): v is string => typeof v === 'string' && v.length > 0 && v.length <= 16)) : [];

/** How many of the library's moments are neither kept nor shown yet. */
export const unseenCount = (library: readonly Moment[], used: ReadonlySet<string>, seen: readonly string[]): number => {
  const shown = new Set(seen);
  return library.filter((m) => !used.has(m.id) && !shown.has(m.id)).length;
};

export type FreshOptions = PickOptions & {
  /** Boards of the press before: a new press moves to other boards where the library has them. */
  avoid?: ReadonlySet<string> | undefined;
};

export type FreshPick = {
  moments: Moment[] | null;
  /** Every moment that fits had been shown, so the one shown longest ago came round again. */
  recycled: boolean;
};

/** One pick that hides `hidden`, on a board other than the last press's where there is one. */
const pickAway = (format: FormatId, library: readonly Moment[], hidden: ReadonlySet<string>, skip: number, o: FreshOptions): Moment[] | null => {
  if (o.avoid?.size) {
    const away = momentsFor(format, library, hidden, skip, { ...o, boards: new Set([...(o.boards ?? []), ...o.avoid]) });
    // a pick that still landed on one of those boards means no other board was left: the usual rule decides
    if (away && !away.some((m) => o.avoid!.has(boardOf(m)))) return away;
  }
  return momentsFor(format, library, hidden, skip, o);
};

/**
 * Pick the moment(s) for one clip, never one kept in the plan (`used`) and, while any other fits,
 * never one already shown (`seen`, oldest first).
 */
export const freshMomentsFor = (format: FormatId, library: readonly Moment[], used: ReadonlySet<string>, seen: readonly string[], skip = 0, o: FreshOptions = {}): FreshPick => {
  /** The pick when only the newest `n` shown moments are hidden. Hiding fewer never loses a pick. */
  const hiding = (n: number): Moment[] | null => pickAway(format, library, new Set([...used, ...seen.slice(seen.length - n)]), skip, o);
  const unseen = hiding(seen.length);
  if (unseen || seen.length === 0) return { moments: unseen, recycled: false };
  if (!hiding(0)) return { moments: null, recycled: false };
  // hide as many of the newest as still leaves a pick: what is left is what was shown longest ago
  let can = 0;
  let cannot = seen.length;
  while (cannot - can > 1) {
    const mid = (can + cannot) >> 1;
    if (hiding(mid)) can = mid;
    else cannot = mid;
  }
  return { moments: hiding(can), recycled: true };
};

// ---- what's working -------------------------------------------------------------------------

export type GroupStats = {
  key: string;
  label: string;
  posts: number;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  visits: number;
  /** Per 1,000 views. */
  likeRate: number;
  commentRate: number;
  shareRate: number;
  visitRate: number;
};

const rate = (n: number, views: number): number => (views > 0 ? Math.round((n / views) * 10_000) / 10 : 0);

const groupOf = (clip: PlannedClip, by: 'format' | 'hook' | 'difficulty'): { key: string; label: string } | null => {
  if (by === 'format') return { key: clip.format, label: FORMAT_INFO[clip.format].name };
  if (by === 'hook') return clip.hookText ? { key: `${clip.format}:${clip.hookText}`, label: `"${clip.hookText}"` } : null;
  return clip.difficulty ? { key: clip.difficulty, label: `${clip.difficulty[0]!.toUpperCase()}${clip.difficulty.slice(1)} positions` } : null;
};

/** Totals and per-1,000-view rates for each format, hook line or difficulty that has been posted. */
export const statsBy = (state: StudioState, by: 'format' | 'hook' | 'difficulty'): GroupStats[] => {
  const groups = new Map<string, GroupStats>();
  for (const post of state.posts) {
    const clip = state.clips.find((c) => c.id === post.clipId);
    const g = clip ? groupOf(clip, by) : null;
    if (!g) continue;
    const s = groups.get(g.key) ?? { ...g, posts: 0, views: 0, likes: 0, comments: 0, shares: 0, visits: 0, likeRate: 0, commentRate: 0, shareRate: 0, visitRate: 0 };
    s.posts++;
    s.views += post.views;
    s.likes += post.likes;
    s.comments += post.comments;
    s.shares += post.shares;
    s.visits += post.visits;
    groups.set(g.key, s);
  }
  return [...groups.values()]
    .map((s) => ({ ...s, likeRate: rate(s.likes, s.views), commentRate: rate(s.comments, s.views), shareRate: rate(s.shares, s.views), visitRate: rate(s.visits, s.views) }))
    .sort((a, b) => b.views - a.views || a.key.localeCompare(b.key));
};

const times = (a: number, b: number): string => {
  const x = a / b;
  return x >= 1.95 ? `${Math.round(x)}×` : `${Math.round((x - 1) * 100)}% more`;
};

/** How many posts with views a group needs before its numbers are believed. */
export const ENOUGH_POSTS = 2;

/**
 * The one line at the top of "What's working": the clearest real difference in the log, in plain
 * English. It only speaks when there is enough to compare; otherwise it says what to log next.
 */
export const recommend = (state: StudioState): string => {
  const logged = state.posts.filter((p) => p.views > 0).length;
  if (logged < 3) return `Log views, comments and visits for at least 3 posts to see what is working (${logged} so far).`;
  type Finding = { ratio: number; text: string };
  const findings: Finding[] = [];
  const look = (by: 'format' | 'hook' | 'difficulty', metric: 'commentRate' | 'visitRate' | 'shareRate', word: string): void => {
    const groups = statsBy(state, by).filter((g) => g.posts >= ENOUGH_POSTS && g.views > 0);
    if (groups.length < 2) return;
    const best = [...groups].sort((a, b) => b[metric] - a[metric])[0]!;
    const rest = groups.filter((g) => g.key !== best.key);
    const restViews = rest.reduce((n, g) => n + g.views, 0);
    const restCount = rest.reduce((n, g) => n + (metric === 'commentRate' ? g.comments : metric === 'visitRate' ? g.visits : g.shares), 0);
    const other = rate(restCount, restViews);
    if (best[metric] <= 0 || other <= 0 || best[metric] / other < 1.3) return;
    const subject = by === 'hook' ? `The hook ${best.label}` : by === 'format' ? `${best.label} clips` : best.label;
    const verb = by === 'hook' ? 'gets' : 'get';
    findings.push({ ratio: best[metric] / other, text: `${subject} ${verb} ${times(best[metric], other)} the ${word}. Make more of those.` });
  };
  look('difficulty', 'commentRate', 'comments');
  look('format', 'visitRate', 'visits to the game');
  look('format', 'commentRate', 'comments');
  look('format', 'shareRate', 'shares');
  look('hook', 'commentRate', 'comments');
  look('hook', 'visitRate', 'visits to the game');
  if (!findings.length) return 'Nothing stands out yet: the formats are performing about the same. Keep the mix and log a few more posts.';
  return findings.sort((a, b) => b.ratio - a.ratio)[0]!.text;
};

/**
 * How much of next week each format deserves, from the log: 1 is "the usual share", up to 2.5 for
 * a format doing far better than the rest, down to 0.5 for one doing far worse. Comments, shares
 * and visits count for more than likes, because they are what the clips are for.
 */
export const formatWeights = (state: StudioState): Record<FormatId, number> => {
  const out = Object.fromEntries(FORMATS.map((f) => [f, 1])) as Record<FormatId, number>;
  const groups = statsBy(state, 'format').filter((g) => g.posts >= ENOUGH_POSTS && g.views > 0);
  if (groups.length < 2) return out;
  const worth = (g: Pick<GroupStats, 'likes' | 'comments' | 'shares' | 'visits' | 'views'>): number => (g.likes + g.comments * 4 + g.shares * 4 + g.visits * 8) / g.views;
  const all = worth(groups.reduce((a, g) => ({ likes: a.likes + g.likes, comments: a.comments + g.comments, shares: a.shares + g.shares, visits: a.visits + g.visits, views: a.views + g.views }), { likes: 0, comments: 0, shares: 0, visits: 0, views: 0 }));
  if (all <= 0) return out;
  for (const g of groups) out[g.key as FormatId] = Math.max(0.5, Math.min(2.5, Math.round((worth(g) / all) * 100) / 100));
  return out;
};

/** The same idea for puzzle difficulty: which of easy / medium / hard to make more of. */
export const difficultyWeights = (state: StudioState): Record<MomentDifficulty, number> => {
  const out: Record<MomentDifficulty, number> = { easy: 1, medium: 1, hard: 1 };
  const groups = statsBy(state, 'difficulty').filter((g) => g.posts >= ENOUGH_POSTS && g.views > 0);
  if (groups.length < 2) return out;
  const total = groups.reduce((n, g) => n + g.comments + g.visits * 2, 0) / groups.reduce((n, g) => n + g.views, 0);
  if (total <= 0) return out;
  for (const g of groups) out[g.key as MomentDifficulty] = Math.max(0.5, Math.min(2.5, (g.comments + g.visits * 2) / g.views / total));
  return out;
};

// ---- which hook line opens a clip ------------------------------------------------------------

/**
 * THE PLANNER LEARNS WHICH HOOKS WIN (owner, 2026-12-06). A format has two or three hook lines for
 * a moment. They used to take turns for ever. Now the posting log decides, three rules in order:
 *
 *   1. A line nobody has numbers for yet cannot be judged. While any line of the set has fewer
 *      than `ENOUGH_POSTS` posts with views, the lines not yet judged take the next turns, the
 *      least tried first.
 *   2. Once all are judged and one clearly wins (30% or more ahead of the rest together, the same
 *      bar as "What's working"), it opens two of every three new clips of the format.
 *   3. Every third clip (`HOOK_TEST_EVERY`) still opens with one of the others, in turn: a line that
 *      lost on four posts may win on forty, and the log only stays honest while it is tested.
 *
 * What "wins" means: visits to the game per view, because that is what a clip is for. Where no
 * visit has been logged for any line of the set, comments and shares per view decide instead.
 * With nothing logged, the lines take turns by series number exactly as before.
 */
export const HOOK_TEST_EVERY = 3;
export const HOOK_CLEAR_LEAD = 1.3;

export type HookChoice = { variant: number; why: 'turn' | 'untested' | 'winner' | 'test' };

/** A hook line's name in the log: its format and words, with any number written `#` ("DOWN #. LAST TURN."). */
export const hookKey = (format: FormatId, line: readonly string[]): string => `${format}:${line.join(' ').replace(/\d+/g, '#')}`;

type LineStats = { tried: number; views: number; visits: number; talk: number; latest: string };
type Verdict = { stats: LineStats[]; winner: number; ratio: number; metric: 'visits' | 'talk' } | { stats: LineStats[]; winner: null };

/** Read the log for one set of lines and say whether one of them clearly wins. */
const judgeHooks = (state: StudioState, format: FormatId, lines: readonly (readonly string[])[]): Verdict => {
  const at = new Map(lines.map((line, i) => [hookKey(format, line), i]));
  const stats: LineStats[] = lines.map(() => ({ tried: 0, views: 0, visits: 0, talk: 0, latest: '' }));
  const clipOf = new Map(state.clips.map((c) => [c.id, c]));
  for (const post of state.posts) {
    const clip = clipOf.get(post.clipId);
    if (!clip || clip.format !== format || post.views <= 0) continue;
    const i = at.get(hookKey(format, [clip.hookText]));
    if (i === undefined) continue;
    const s = stats[i]!;
    s.tried++;
    s.views += post.views;
    s.visits += post.visits;
    s.talk += post.comments + post.shares;
    s.latest = clip.hookText;
  }
  if (lines.length < 2 || stats.some((s) => s.tried < ENOUGH_POSTS)) return { stats, winner: null };
  const metric = stats.some((s) => s.visits > 0) ? 'visits' : 'talk';
  const per = (s: Pick<LineStats, 'views' | 'visits' | 'talk'>): number => (metric === 'visits' ? s.visits : s.talk) / s.views;
  let winner = 0;
  stats.forEach((s, i) => {
    if (per(s) > per(stats[winner]!)) winner = i;
  });
  const rest = stats.filter((_, i) => i !== winner).reduce((a, s) => ({ views: a.views + s.views, visits: a.visits + s.visits, talk: a.talk + s.talk }), { views: 0, visits: 0, talk: 0 });
  const best = per(stats[winner]!);
  const other = per(rest);
  if (best <= 0 || (other > 0 && best / other < HOOK_CLEAR_LEAD)) return { stats, winner: null };
  return { stats, winner, ratio: other > 0 ? best / other : Infinity, metric };
};

/** The hook line clip No. `number` of a format opens with, and why. Pure: the same log, the same answer. */
export const chooseHook = (state: StudioState, format: FormatId, lines: readonly (readonly string[])[], number: number): HookChoice => {
  const n = lines.length;
  const turn = (((number - 1) % n) + n) % n;
  if (n < 2) return { variant: 0, why: 'turn' };
  const verdict = judgeHooks(state, format, lines);
  if (verdict.winner !== null) {
    if (number % HOOK_TEST_EVERY !== 0) return { variant: verdict.winner, why: 'winner' };
    const others = lines.map((_, i) => i).filter((i) => i !== verdict.winner);
    return { variant: others[(number / HOOK_TEST_EVERY - 1) % others.length]!, why: 'test' };
  }
  const untested = verdict.stats.map((s, i) => ({ i, tried: s.tried })).filter((x) => x.tried < ENOUGH_POSTS);
  if (untested.length === 0 || verdict.stats.every((s) => s.tried === 0)) return { variant: turn, why: 'turn' };
  untested.sort((a, b) => a.tried - b.tried || a.i - b.i);
  return { variant: untested[(((number - 1) % untested.length) + untested.length) % untested.length]!.i, why: 'untested' };
};

/** What the Planner has learned about hooks, one plain line per set of lines with a clear winner. */
export const hookReport = (state: StudioState): string[] => {
  const out: string[] = [];
  for (const format of FORMATS) {
    for (const lines of Object.values(HOOK_SETS[format])) {
      const verdict = judgeHooks(state, format, lines);
      if (verdict.winner === null) continue;
      const what = verdict.metric === 'visits' ? 'visits to the game' : 'comments and shares';
      const lead = verdict.ratio === Infinity ? `brings ${what} where the other lines bring none` : `brings ${times(verdict.ratio, 1)} the ${what} of the other lines`;
      out.push(`${FORMAT_INFO[format].name}: "${verdict.stats[verdict.winner]!.latest}" ${lead}. Two of every three new clips open with it; the third keeps testing the others.`);
    }
  }
  return out;
};

// ---- generate a week ------------------------------------------------------------------------

/** How many moves in a row a clip of a format shows: Two Turns two, Three Turns three, every other one. */
export const movesOf = (format: FormatId): 1 | 2 | 3 => (format === 'saga' ? 3 : format === 'story' ? 2 : 1);

/**
 * The rotation for `count` clips (7-14): puzzles on most days, one satisfying loop, one comeback,
 * one explainer, and the rest shared out by `weights`. Deterministic.
 *
 * `moves` (owner, 2026-12-03: "an option in studio to generate 1, 2 or 3 moves clips") makes every
 * clip of the week one of that many moves: 2 is a week of Two Turns, 3 a week of Three Turns, and
 * 1 the usual mixed week without those two. Left out, the week is the usual one.
 */
export const weekRotation = (count: number, weights: Record<FormatId, number>, diff: Record<MomentDifficulty, number> = { easy: 1, medium: 1, hard: 1 }, moves?: 1 | 2 | 3, rand?: () => number): { format: FormatId; difficulty?: MomentDifficulty }[] => {
  const n = Math.max(1, Math.min(14, Math.floor(count)));
  if (moves === 2 || moves === 3) return Array.from({ length: n }, () => ({ format: (moves === 2 ? 'story' : 'saga') as FormatId }));
  // (the seventh day was a fourth Spot the Move; it is a Two Turns clip now, so every week tells one
  // story, and the first story a week takes is a lost game: owner, 2026-12-02, "a bit more losing clips")
  const fixed: FormatId[] = ['spot', 'flip', 'spot', 'comeback', 'spot', 'howto', moves === 1 ? 'spot' : 'story'].slice(0, n) as FormatId[];
  const flex = n - fixed.length;
  const share = new Map<FormatId, number>();
  const others = FORMATS.filter((f) => f !== 'howto' && (moves === undefined || movesOf(f) === moves));
  const totalWeight = others.reduce((sum, f) => sum + weights[f], 0);
  // largest-remainder shares of the flexible slots; every format gets its turn before any repeats
  const exact = others.map((f) => ({ f, want: (flex * weights[f]) / totalWeight }));
  for (const e of exact) share.set(e.f, Math.floor(e.want));
  let left = flex - [...share.values()].reduce((a, b) => a + b, 0);
  // with the usual weights, the extra slots go to the formats the fixed days do not have yet, the
  // longer Two Turns clip first, then Three Turns: a week of eight or more always has the first,
  // a week of nine or more both
  const order: FormatId[] = ['story', 'saga', 'ab', 'emh', 'close', 'blitz', 'flip', 'spot', 'comeback'];
  for (const e of [...exact].sort((a, b) => (b.want % 1) - (a.want % 1) || weights[b.f] - weights[a.f] || order.indexOf(a.f) - order.indexOf(b.f))) {
    if (left <= 0) break;
    share.set(e.f, (share.get(e.f) ?? 0) + 1);
    left--;
  }
  const extra: FormatId[] = [];
  for (let round = 0; extra.length < flex && round < 14; round++) {
    for (const f of order) {
      if (extra.length >= flex) break;
      if ((share.get(f) ?? 0) > 0) {
        extra.push(f);
        share.set(f, share.get(f)! - 1);
      }
    }
  }
  // interleave: never the same format two days running where it can be helped
  const days: FormatId[] = [];
  const queue = [...extra];
  for (const f of fixed) {
    days.push(f);
    if (queue.length && days.length < n && queue[0] !== f) days.push(queue.shift()!);
  }
  while (queue.length && days.length < n) days.push(queue.shift()!);
  // puzzle difficulty: walk easy / medium / hard, repeating the ones the log likes
  const cycle: MomentDifficulty[] = [];
  const ranked = (['easy', 'medium', 'hard'] as MomentDifficulty[]).sort((a, b) => diff[b] - diff[a] || 0);
  for (const d of ['easy', 'medium', 'hard'] as MomentDifficulty[]) cycle.push(d);
  if (diff[ranked[0]!] >= 1.3) cycle.push(ranked[0]!);
  let week = days.slice(0, n);
  let spot = 0;
  if (rand) {
    week = shuffledWeek(week, weights, moves, rand);
    // (the walk through easy / medium / hard starts somewhere else each time)
    spot = Math.floor(rand() * cycle.length);
  }
  return week.map((format) => (format === 'spot' ? { format, difficulty: cycle[spot++ % cycle.length]! } : { format }));
};

/** The formats a wild card may be: anything but another puzzle and the explainer (one of those is plenty). */
const WILD: readonly FormatId[] = ['flip', 'ab', 'close', 'blitz', 'emh', 'comeback', 'story', 'saga'];

/**
 * A ROLLED WEEK (owner, 2026-12-11: "they always should be random"). The week holds what it always
 * held, with two changes that make no two presses alike:
 *   - ONE WILD CARD: where the week has three or more Spot the Move clips, one of them becomes
 *     another kind of clip, chosen by chance (by the log's weights);
 *   - THE ORDER is shuffled, never the same kind twice running where that can be helped.
 */
const shuffledWeek = (days: readonly FormatId[], weights: Record<FormatId, number>, moves: 1 | 2 | 3 | undefined, rand: () => number): FormatId[] => {
  const week = [...days];
  if (week.filter((f) => f === 'spot').length >= 3) {
    const wild = WILD.filter((f) => moves === undefined || movesOf(f) === moves);
    const total = wild.reduce((sum, f) => sum + weights[f], 0);
    let at = rand() * total;
    let pick = wild[wild.length - 1]!;
    for (const f of wild) {
      at -= weights[f];
      if (at < 0) {
        pick = f;
        break;
      }
    }
    week[week.lastIndexOf('spot')] = pick;
  }
  const shuffle = (): FormatId[] => {
    const out = [...week];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  };
  const repeats = (list: readonly FormatId[]): number => list.filter((f, i) => i > 0 && f === list[i - 1]).length;
  let best = shuffle();
  for (let tries = 0; tries < 40 && repeats(best) > 0; tries++) {
    const next = shuffle();
    if (repeats(next) < repeats(best)) best = next;
  }
  return best;
};

export type WeekPlan = { clips: PlannedClip[]; moments: Map<string, Moment[]>; skipped: string[]; /** How many clips hold a moment that came round again (everything of its kind had been shown). */ recycled: number };

/**
 * "Generate a week": 7-14 clips in a sensible rotation, mixed difficulty, no moment used before
 * and no board twice in the week. The state is not changed; `acceptPlan` records the result.
 */
export const planWeek = (library: readonly Moment[], state: StudioState, count: number, today: string, o: {
  won?: boolean;
  moves?: 1 | 2 | 3;
  exciting?: boolean;
  /** Dress every third clip of a series in an earned set (src/studio/sets.ts). */
  sets?: boolean;
  /** Moments the page has already shown, oldest first: passed over while anything else fits. */
  seen?: readonly string[];
  /** Boards of the press before. */
  avoid?: ReadonlySet<string>;
  /**
   * THE ROLL OF THIS PRESS (owner, 2026-12-11: "they always should be random"): any number. With
   * it the week's order, its wild card and every moment are chosen by chance from that number
   * (`roller`, `rolled`); the same number gives the same week. Left out, the week is the fixed one.
   */
  roll?: number;
} = {}): WeekPlan => {
  const rand = o.roll === undefined ? undefined : roller(o.roll);
  const rotation = weekRotation(count, formatWeights(state), difficultyWeights(state), o.moves, rand);
  const used = usedMomentIds(state);
  const boards = new Set<string>();
  const counters = { ...state.counters };
  const clips: PlannedClip[] = [];
  const moments = new Map<string, Moment[]>();
  const skipped: string[] = [];
  const seen = o.seen ?? [];
  let recycled = 0;
  let tales = 0;
  rotation.forEach((slot, i) => {
    const tale = slot.format === 'story' || slot.format === 'saga' ? tales++ : 0;
    const won = !!o.won;
    const only = !!o.exciting;
    const base: FreshOptions = { boards, tale, won, exciting: only, avoid: o.avoid, rand };
    // not shown before, of the wanted difficulty or else of any; only then one that comes round again
    const hidden = new Set([...used, ...seen]);
    let picks = pickAway(slot.format, library, hidden, 0, { ...base, difficulty: slot.difficulty }) ?? pickAway(slot.format, library, hidden, 0, base);
    if (!picks && seen.length) {
      picks = freshMomentsFor(slot.format, library, used, seen, 0, { ...base, difficulty: slot.difficulty }).moments ?? freshMomentsFor(slot.format, library, used, seen, 0, base).moments;
      if (picks) recycled++;
    }
    if (!picks) {
      skipped.push(`${FORMAT_INFO[slot.format].name}: no unused ${only ? 'exciting ' : ''}moment left (${FORMAT_INFO[slot.format].needs}). ${only ? 'Turn off "Exciting moves only", or find more moments.' : 'Find more moments.'}`);
      return;
    }
    const number = counters[slot.format]++;
    const id = `${FORMAT_INFO[slot.format].code}${String(number).padStart(3, '0')}`;
    const hooks = hooksFor(slot.format, picks);
    // the log chooses the line (chooseHook); with nothing logged the lines take turns
    const hookVariant = chooseHook(state, slot.format, hooks, number).variant;
    for (const m of picks) {
      used.add(m.id);
      boards.add(boardOf(m));
    }
    clips.push({
      id, format: slot.format, number, momentIds: picks.map((m) => m.id), hookVariant, hookText: hooks[hookVariant]!.join(' '),
      difficulty: slot.format === 'spot' || slot.format === 'blitz' ? picks[0]!.difficulty : null, day: i + 1, made: today,
      ...(o.sets && clipSet(number) ? { set: clipSet(number)! } : {}),
    });
    moments.set(id, picks);
  });
  return { clips, moments, skipped, recycled };
};

/** Record made clips: they join the list and their series numbers are spent. */
export const acceptPlan = (state: StudioState, clips: readonly PlannedClip[]): StudioState => {
  const next: StudioState = { ...state, counters: { ...state.counters }, clips: [...state.clips] };
  for (const clip of clips) {
    const at = next.clips.findIndex((c) => c.id === clip.id);
    if (at === -1) next.clips.push(clip);
    else next.clips[at] = clip;
    next.counters[clip.format] = Math.max(next.counters[clip.format], clip.number + 1);
  }
  return next;
};

/** Add or update the log line for a clip on a platform. */
export const logPost = (state: StudioState, post: Post): StudioState => {
  const posts = state.posts.filter((p) => !(p.clipId === post.clipId && p.platform === post.platform));
  return { ...state, posts: [...posts, post].sort((a, b) => a.date.localeCompare(b.date) || a.clipId.localeCompare(b.clipId)) };
};

export const removePost = (state: StudioState, clipId: string, platform: Platform): StudioState => ({ ...state, posts: state.posts.filter((p) => !(p.clipId === clipId && p.platform === platform)) });
