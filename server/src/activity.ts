// COUNTING EVERY NEW PLAYER (launch readiness, 2026-11-23).
//
// Before this, the admin only saw a player when they created an account, finished an online duel or
// claimed a Planet tile, so a visitor who only played lessons, Practice or the campaign was invisible.
// A page now reports, for the player it already is (its guest or account id):
//   * the UTC days it was open (one row per player per day: "here today");
//   * a fixed set of first-session milestones, each recorded once, the first time;
//   * where the FIRST visit came from: a `?from=` tag from the link and the referring site's DOMAIN.
// Nothing personal: no URLs, no device data, no IP (the rate limiter keeps hashing IPs as before).
// The player can switch it off in Settings ("Share anonymous usage stats"); the privacy page says so.
// First party only: these rows live in our own database next to the player row, read by the admin.

export const ACTIVITY_MILESTONES = [
  'opened', 'stayed_60s', 'lesson1_started', 'lesson1_done', 'lesson3_done', 'lesson10_done',
  'practice_done', 'online_done', 'signed_in',
] as const;
export type ActivityMilestone = (typeof ACTIVITY_MILESTONES)[number];

export type ActivityInput = {
  days: string[];
  milestones: { name: ActivityMilestone; at: number }[];
  source: string | null;
  referrer: string | null;
};

const DAY_MS = 86_400_000;
/** How far back a queued day or milestone may be reported (a device offline for a while). */
export const ACTIVITY_LOOKBACK_DAYS = 14;

export const utcDayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** A link's `?from=` tag as a short lowercase slug, or null. */
export const sourceTag = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const slug = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '');
  return slug || null;
};

/** The referring site's domain only (never a path or query), without `www.`; our own site is none. */
export const referrerDomain = (raw: unknown): string | null => {
  if (typeof raw !== 'string' || !raw) return null;
  let host: string;
  try {
    host = new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
  host = host.replace(/^www\./, '');
  if (!/^[a-z0-9.-]{1,253}$/.test(host) || !host.includes('.')) return null;
  if (host === 'futasaku.com' || host.endsWith('.futasaku.com')) return null;
  return host;
};

/** What a page sent, reduced to what may be stored. Malformed parts become empty, never an error. */
export const parseActivity = (raw: unknown, now: number): ActivityInput => {
  const body = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const today = utcDayOf(now);
  const oldest = utcDayOf(now - ACTIVITY_LOOKBACK_DAYS * DAY_MS);
  const days = Array.isArray(body.days)
    ? [...new Set(body.days.filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= oldest && d <= today))].sort()
    : [];
  const firstAt = new Map<ActivityMilestone, number>();
  if (Array.isArray(body.milestones)) {
    for (const entry of body.milestones) {
      if (!entry || typeof entry !== 'object') continue;
      const { name, at } = entry as { name?: unknown; at?: unknown };
      if (typeof name !== 'string' || !(ACTIVITY_MILESTONES as readonly string[]).includes(name)) continue;
      const when = typeof at === 'number' && Number.isFinite(at) ? Math.min(Math.max(at, now - ACTIVITY_LOOKBACK_DAYS * DAY_MS), now) : now;
      const prev = firstAt.get(name as ActivityMilestone);
      if (prev === undefined || when < prev) firstAt.set(name as ActivityMilestone, when);
    }
  }
  const milestones = ACTIVITY_MILESTONES.filter((m) => firstAt.has(m)).map((name) => ({ name, at: firstAt.get(name)! }));
  return { days, milestones, source: sourceTag(body.source), referrer: referrerDomain(body.referrer) };
};
