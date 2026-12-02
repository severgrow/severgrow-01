// COUNTING EVERY NEW PLAYER, the device half (launch readiness, 2026-11-23; server/src/activity.ts).
//
// A small queue in this device's storage of what to tell the server about the player it already is:
//   * the UTC days the game was open ("here today"), at most two weeks of them;
//   * first-session milestones, each queued once EVER (the `done` list remembers what was counted);
//   * where the FIRST visit came from: the link's `?from=` tag and the referring site's DOMAIN only
//     (`https://reddit.com/`, never the page that linked here).
// Pure: no clock, no network. online/activity-sync.ts sends a batch and confirms what landed, so an
// offline device keeps its queue for later. "Share anonymous usage stats" off clears the queue
// (clearActivity) and nothing new is queued (the caller checks the setting before noting anything).
import type { KeyValue } from '../../../server/src/client.js';

export const ACTIVITY_KEY = 'severgrow.activity.v1';
const MAX_DAYS = 14;

export type ActivityName =
  | 'opened' | 'stayed_60s' | 'lesson1_started' | 'lesson1_done' | 'lesson3_done' | 'lesson10_done'
  | 'practice_done' | 'online_done' | 'signed_in';

export type ActivityBatch = {
  days: string[];
  milestones: { name: ActivityName; at: number }[];
  source: string | null;
  referrer: string | null;
};

type Stored = {
  days: string[];
  marks: Partial<Record<ActivityName, number>>;
  /** Milestones ever queued on this device: never queued again. */
  done: ActivityName[];
  /** The first visit's source, until it is sent; `sourceKnown` once the first visit was seen. */
  source: { tag: string | null; ref: string | null } | null;
  sourceKnown: boolean;
};

const EMPTY: Stored = { days: [], marks: {}, done: [], source: null, sourceKnown: false };
const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const read = (kv: KeyValue): Stored => {
  try {
    const raw = JSON.parse(kv.get(ACTIVITY_KEY) ?? 'null') as Partial<Stored> | null;
    if (!raw || typeof raw !== 'object') return { ...EMPTY, marks: {}, done: [], days: [] };
    return {
      days: Array.isArray(raw.days) ? raw.days.filter((d) => typeof d === 'string') : [],
      marks: raw.marks && typeof raw.marks === 'object' ? { ...raw.marks } : {},
      done: Array.isArray(raw.done) ? (raw.done.filter((d) => typeof d === 'string') as ActivityName[]) : [],
      source: raw.source && typeof raw.source === 'object' ? raw.source : null,
      sourceKnown: raw.sourceKnown === true,
    };
  } catch {
    return { ...EMPTY, marks: {}, done: [], days: [] };
  }
};
const write = (kv: KeyValue, s: Stored): void => {
  try { kv.set(ACTIVITY_KEY, JSON.stringify(s)); } catch { /* storage full or blocked: not counted */ }
};

/** The referring site as `https://domain/`: never its path or query. Our own site and junk are none. */
const refDomain = (referrer: string): string | null => {
  try {
    const u = new URL(referrer);
    if (!/^https?:$/.test(u.protocol) && !u.protocol.endsWith('-app:')) return null;
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (!host || host === 'futasaku.com' || host.endsWith('.futasaku.com') || host === 'localhost' || /^[\d.]+$/.test(host)) return null;
    return `https://${host}/`;
  } catch {
    return null;
  }
};

/** A visit today; on the FIRST visit ever, also where it came from. */
export const noteVisit = (kv: KeyValue, now: number, where: { search: string; referrer: string }): void => {
  const s = read(kv);
  const today = dayOf(now);
  if (!s.days.includes(today)) s.days = [...s.days, today].sort().slice(-MAX_DAYS);
  if (!s.sourceKnown) {
    const params = new URLSearchParams(where.search);
    const tag = params.get('from');
    // A CLIP LINK (futasaku.com/?from=tiktok&c=p014): the clip's id rides on the source as one tag,
    // "tiktok-p014", so the admin page's sources show which clip a new player came from. Only with a
    // source, only letters and digits, and short: the server keeps 32 characters of [a-z0-9-].
    const clip = (params.get('c') ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
    const named = tag && tag.trim() ? tag.trim().slice(0, 64) : null;
    s.source = { tag: named && clip ? `${named}-${clip}` : named, ref: refDomain(where.referrer) };
    s.sourceKnown = true;
  }
  write(kv, s);
};

/** A first-session milestone, queued once ever on this device. */
export const noteMilestone = (kv: KeyValue, name: ActivityName, now: number): void => {
  const s = read(kv);
  if (s.done.includes(name)) return;
  s.done = [...s.done, name];
  s.marks = { ...s.marks, [name]: now };
  write(kv, s);
};

/** What to send now, or null when nothing is waiting. */
export const takeActivity = (kv: KeyValue): ActivityBatch | null => {
  const s = read(kv);
  const milestones = (Object.entries(s.marks) as [ActivityName, number][]).map(([name, at]) => ({ name, at }));
  const source = s.source && (s.source.tag || s.source.ref) ? s.source : null;
  if (!s.days.length && !milestones.length && !source) return null;
  return { days: [...s.days], milestones, source: source?.tag ?? null, referrer: source?.ref ?? null };
};

/** The server took `batch`: drop exactly what it held, keep anything queued since. */
export const confirmActivity = (kv: KeyValue, batch: ActivityBatch): void => {
  const s = read(kv);
  s.days = s.days.filter((d) => !batch.days.includes(d));
  for (const m of batch.milestones) if (s.marks[m.name] === m.at) delete s.marks[m.name];
  if (s.source && s.source.tag === batch.source && s.source.ref === batch.referrer) s.source = null;
  write(kv, s);
};

/** Stats switched off: nothing waiting is ever sent. What was already counted stays marked as done. */
export const clearActivity = (kv: KeyValue): void => {
  const s = read(kv);
  write(kv, { ...s, days: [], marks: {}, source: null, sourceKnown: true });
};

/** The address's query without `?from=` and its clip id `c` (read once, then taken out of the address bar). */
export const stripFromParam = (search: string): string => {
  const params = new URLSearchParams(search);
  if (!params.has('from')) return search;
  params.delete('from');
  params.delete('c');
  const rest = params.toString();
  return rest ? `?${rest}` : '';
};
