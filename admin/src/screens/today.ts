// TODAY (launch readiness, 2026-11-23): the page the owner opens most days, phone first, ONE request
// (`GET /v1/admin/today`, shaped by server/src/admin/today.ts). Top to bottom:
//   the health line -> four big numbers against yesterday -> new players by source -> the
//   first-session funnel with the biggest drop in words -> day-1 / day-7 return by source (complete
//   days only) -> the latest feedback and new error types (tap for detail on PROBLEMS).
import type { AdminToday, TodayNumber } from '../../../server/src/admin/today.js';
import { formatDateTime } from '../format.js';
import { button, card, el, errorBox, loading, type Ctx } from '../ui.js';

type TodayResponse = AdminToday & { ok: true; serverNow: number };

const delta = (n: TodayNumber): string => {
  const d = n.today - n.yesterday;
  return d === 0 ? `same as yesterday (${n.yesterday})` : `${d > 0 ? '+' : ''}${d} vs yesterday (${n.yesterday})`;
};

const bigNumber = (label: string, n: TodayNumber, note?: string): HTMLElement =>
  el('div', { class: 'today-num' },
    el('span', { class: 'today-num-value num', text: String(n.today) }),
    el('span', { class: 'today-num-label', text: label }),
    el('span', { class: 'today-num-delta muted small', text: note ?? delta(n) }),
  );

const sourceList = (rows: { label: string; count: number }[], empty: string): HTMLElement =>
  rows.length
    ? el('ul', { class: 'today-list' }, ...rows.map((r) => el('li', {}, el('span', { text: r.label }), el('strong', { class: 'num', text: String(r.count) }))))
    : el('p', { class: 'muted small', text: empty });

export const renderToday = async (host: HTMLElement, ctx: Ctx): Promise<void> => {
  host.replaceChildren(loading('today'));
  const started = performance.now();
  const result = await ctx.api.get<TodayResponse>('/v1/admin/today');
  if (!result.ok) {
    if (result.status === 401 || result.status === 403) return ctx.denied();
    host.replaceChildren(
      el('p', { class: 'today-health bad', text: `The server did not answer: ${result.message}` }),
      errorBox(result.message, () => void renderToday(host, ctx)),
    );
    return;
  }
  const t = result.data;
  const ms = Math.round(performance.now() - started);
  const maxStep = Math.max(1, ...t.funnel.steps.map((s) => s.count));

  host.replaceChildren(
    el('p', { class: `today-health ${t.health.ok ? 'good' : 'bad'}`, role: 'status' }, el('span', { 'aria-hidden': 'true', text: t.health.ok ? '● ' : '▲ ' }), t.health.line),
    t.openReports > 0
      ? el('p', {}, button(`${t.openReports} player report${t.openReports === 1 ? '' : 's'} to look at`, () => ctx.navigate('#/problems'), { primary: true }))
      : el('span', {}),

    el('div', { class: 'today-nums' },
      bigNumber('new players', t.numbers.newPlayers),
      bigNumber('players today', t.numbers.playersToday),
      bigNumber('online games', t.numbers.onlineGames),
      bigNumber('came back from yesterday', t.numbers.cameBack, t.numbers.cameBackLine),
    ),

    card('Where new players came from', [
      el('div', { class: 'today-two' },
        el('div', {}, el('h3', { class: 'today-sub', text: 'Today' }), sourceList(t.sources.today, 'No new players yet today.')),
        el('div', {}, el('h3', { class: 'today-sub', text: 'Last 7 days' }), sourceList(t.sources.week, 'No new players in the last 7 days.')),
      ),
      el('p', { class: 'muted small', text: 'From the ?from= tag in the link they followed, else the site that sent them; "Direct" means neither.' }),
    ]),

    card('How far new players get', [
      el('p', { class: 'muted small', text: `${t.funnel.window}. Each bar is how many of them reached that step.` }),
      el('div', { class: 'today-funnel' }, ...t.funnel.steps.map((s) =>
        el('div', { class: 'today-step' },
          el('span', { class: 'today-step-bar', style: `height:${Math.max(4, Math.round((s.count / maxStep) * 100))}%`, 'aria-hidden': 'true' }),
          el('strong', { class: 'num', text: String(s.count) }),
          el('span', { class: 'small', text: s.label }),
        ))),
      t.funnel.biggestDrop ? el('p', { class: 'today-drop', text: t.funnel.biggestDrop }) : el('p', { class: 'muted small', text: 'Not enough new players yet to see where they stop.' }),
      t.funnel.leftFast ? el('p', { class: 'muted', text: t.funnel.leftFast }) : el('span', {}),
    ]),

    card('Did they come back?', [
      t.returns.length
        ? el('ul', { class: 'today-returns' }, ...t.returns.map((r) => el('li', {},
          el('strong', { text: r.label }),
          el('span', { text: r.day1?.line ?? '' }),
          el('span', { class: 'muted', text: r.day7?.line ?? 'a week later: not a full week yet' }),
        )))
        : el('p', { class: 'muted small', text: 'Shown once a full day has passed after someone joins.' }),
      el('p', { class: 'muted small', text: 'Only complete days are counted: a player who joined yesterday is not in "the next day" until tomorrow.' }),
    ]),

    card('Latest feedback (24 h)', [
      t.feedback.length
        ? el('ul', { class: 'today-lines' }, ...t.feedback.map((f) => el('li', {},
          el('a', { href: '#/problems', text: f.line }),
          el('span', { class: 'muted small', text: formatDateTime(f.at) }),
        )))
        : el('p', { class: 'muted small', text: 'No feedback in the last 24 hours.' }),
    ]),

    card('New errors (24 h)', [
      t.errors.length
        ? el('ul', { class: 'today-lines' }, ...t.errors.map((e) => el('li', {},
          el('a', { href: '#/problems', text: e.line }),
          el('span', { class: 'muted small', text: `${e.count} time${e.count === 1 ? '' : 's'}, first ${formatDateTime(e.firstAt)}` }),
        )))
        : el('p', { class: 'muted small', text: 'No new kind of error in the last 24 hours.' }),
    ]),

    el('p', { class: 'muted small', text: `Updated ${formatDateTime(t.serverNow)} (UTC days) · loaded in ${ms} ms · test accounts left out.` }),
  );
};
