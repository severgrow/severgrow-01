// ALERTS (launch readiness, 2026-11-23; owner chose EMAIL). Problems reach the owner fast, without
// spamming them: a database job calls POST /v1/alerts/check every 5 minutes (migration 0034); the
// server gathers a few cheap facts, decides here (pure) what is worth an email, and sends AT MOST ONE
// EMAIL PER KIND PER HOUR (the `alert_log` row of migration 0033 is the gate, claimed atomically).
//
// Kinds:
//   * db_down       the database did not answer the check (the Edge function itself being down is
//                   caught by the outside uptime monitor in docs/RELEASE-FLOW.md "HOTFIX"; a server
//                   that is down cannot email anyone);
//   * error_spike   10+ crash reports in the last hour AND more than 5x the usual hourly rate;
//   * player_report a player reported a chat message (Planet or duel) since the last such email;
//   * feedback      a player sent "Report a problem" since the last such email.
// Test accounts are left out by the store, like every admin figure.

export const ALERT_KINDS = ['db_down', 'error_spike', 'player_report', 'feedback'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export type AlertFacts = {
  /** The database round trip in ms, or null when it failed. */
  dbMs: number | null;
  crashesLastHour: number;
  crashesLastWeek: number;
  /** The most common crash line of the last hour, for the email. */
  topCrash: string | null;
  /** Chat messages reported by players, newest first (only those after `since`). */
  chatReports: { at: number; where: 'Planet chat' | 'Duel chat'; text: string; sender: string | null }[];
  /** "Report a problem" messages, newest first (only those after `since`). */
  feedback: { at: number; message: string; player: string | null }[];
};

export type Alert = { kind: AlertKind; subject: string; text: string };

const HOUR_MS = 3_600_000;
export const ALERT_GAP_MS = HOUR_MS;
const ADMIN_URL = 'https://futasaku.com/admin/';

const quote = (s: string, max = 140): string => {
  const line = (s.split('\n')[0] ?? '').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

/** True when the hourly crash count is a spike: 10 or more, and over 5x the week's hourly average. */
export const isErrorSpike = (lastHour: number, lastWeek: number): boolean =>
  lastHour >= 10 && lastHour > (lastWeek / (7 * 24)) * 5;

/** What is worth an email right now, in plain words. The hourly gate is applied by the caller. */
export const decideAlerts = (f: AlertFacts): Alert[] => {
  const out: Alert[] = [];
  if (f.dbMs === null) {
    out.push({
      kind: 'db_down',
      subject: 'FUTASAKU: the database is not answering',
      text: `The server could not reach its database just now. Online play, sign-in and the Planet will fail until it is back.\n\nWhat to do: open the Supabase dashboard (project status), then the admin page ${ADMIN_URL}#/problems.\nThe steps are in docs/RELEASE-FLOW.md, "HOTFIX".`,
    });
  }
  if (isErrorSpike(f.crashesLastHour, f.crashesLastWeek)) {
    const usual = Math.max(1, Math.round(f.crashesLastWeek / (7 * 24)));
    out.push({
      kind: 'error_spike',
      subject: `FUTASAKU: error spike (${f.crashesLastHour} in the last hour)`,
      text: `Players' games reported ${f.crashesLastHour} errors in the last hour (usually about ${usual}).${f.topCrash ? `\nMost common: ${quote(f.topCrash)}` : ''}\n\nSee them grouped on ${ADMIN_URL}#/problems. If a new release caused it, roll back with the steps in docs/RELEASE-FLOW.md, "HOTFIX".`,
    });
  }
  if (f.chatReports.length) {
    const n = f.chatReports.length;
    out.push({
      kind: 'player_report',
      subject: `FUTASAKU: ${n} chat message${n === 1 ? '' : 's'} reported by players`,
      text: `${f.chatReports.slice(0, 5).map((r) => `- ${r.where}, ${r.sender ?? 'a player'}: "${quote(r.text, 100)}"`).join('\n')}${n > 5 ? `\n…and ${n - 5} more` : ''}\n\nLook and mark them handled on ${ADMIN_URL}#/problems.`,
    });
  }
  if (f.feedback.length) {
    const n = f.feedback.length;
    out.push({
      kind: 'feedback',
      subject: `FUTASAKU: ${n} new problem report${n === 1 ? '' : 's'} from players`,
      text: `${f.feedback.slice(0, 5).map((r) => `- ${r.player ?? 'Anonymous'}: "${quote(r.message, 120)}"`).join('\n')}${n > 5 ? `\n…and ${n - 5} more` : ''}\n\nRead them on ${ADMIN_URL}#/problems.`,
    });
  }
  return out;
};

export type AlertEmail = { to: string; from: string; subject: string; text: string };
export type SendEmail = (msg: AlertEmail) => Promise<void>;

/**
 * Sends one email through Resend's HTTP API (https://resend.com/docs/api-reference/emails/send-email).
 * The key is the Supabase function secret ALERT_EMAIL_KEY; it is never logged.
 */
export const resendSender = (apiKey: string, fetcher: typeof fetch = fetch): SendEmail => async (msg) => {
  const res = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: msg.from, to: [msg.to], subject: msg.subject, text: msg.text }),
  });
  if (!res.ok) throw new Error(`email provider answered ${res.status}`);
};
