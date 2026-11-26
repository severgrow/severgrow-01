import type { AdminToday, ReturnFigure, TodayNumber } from '../../../server/src/admin/today.js';
import { formatDateTime, formatDelta, formatNumber } from '../format.js';
import { bars, button, card, el, errorBox, loading, type Ctx } from '../ui.js';

type TodayResponse = AdminToday & { ok: true; serverNow: number };

const metric = (label: string, n: TodayNumber, detail?: string): HTMLElement =>
  el('div', { class: 'today-num' },
    el('strong', { class: 'today-num-value num', text: formatNumber(n.today) }),
    el('span', { class: 'today-num-label', text: label }),
    el('span', { class: 'muted small', text: detail ?? `${formatDelta(n.today - n.yesterday)} vs yesterday` }),
  );

const sourceChart = (period: string, rows: AdminToday['sources']['today']): HTMLElement =>
  el('div', {},
    el('h3', { class: 'today-sub', text: period }),
    rows.length ? bars(rows.map(({ label, count }) => ({ label, value: count }))) : el('p', { class: 'muted small', text: 'No new players' }),
  );

const returnBar = (figure: ReturnFigure | null, label: string): HTMLElement => {
  if (!figure?.of) return el('span', { class: 'muted small', text: '—', 'aria-label': `${label}: cohort still forming` });
  const pct = Math.round(100 * figure.came / figure.of);
  return el('div', { class: 'today-return', title: figure.line },
    el('span', { class: 'bar-track', 'aria-hidden': 'true' }, el('span', { class: 'bar-fill', style: `width:${pct}%` })),
    el('span', { class: 'num small', text: `${pct}% · ${figure.came}/${figure.of}`, 'aria-label': `${label}: ${figure.came} of ${figure.of} returned (${pct}%)` }),
  );
};

const activity = (t: AdminToday): HTMLElement => card('Feedback and errors', [
  el('div', { class: 'today-two' },
    el('div', {},
      el('h3', { class: 'today-sub', text: 'Feedback' }),
      t.feedback.length ? el('ul', { class: 'today-lines' }, ...t.feedback.slice(0, 3).map((f) => el('li', {},
        el('a', { href: '#/problems', text: f.line }),
        el('span', { class: 'muted small', text: formatDateTime(f.at) }),
      ))) : el('p', { class: 'muted small', text: 'No feedback' }),
    ),
    el('div', {},
      el('h3', { class: 'today-sub', text: 'New errors' }),
      t.errors.length ? el('ul', { class: 'today-lines' }, ...t.errors.slice(0, 3).map((e) => el('li', {},
        el('a', { href: '#/problems', text: e.line }),
        el('span', { class: 'muted small', text: `${e.count}× · ${formatDateTime(e.firstAt)}` }),
      ))) : el('p', { class: 'muted small', text: 'No new errors' }),
    ),
  ),
], { sub: 'Last 24 hours', aside: el('a', { class: 'today-problems', href: '#/problems', text: 'Open Problems' }) });

export const renderToday = async (host: HTMLElement, ctx: Ctx): Promise<void> => {
  host.replaceChildren(loading('today'));
  const result = await ctx.api.get<TodayResponse>('/v1/admin/today');
  if (!result.ok) {
    if (result.status === 401 || result.status === 403) return ctx.denied();
    host.replaceChildren(errorBox(result.message, () => void renderToday(host, ctx)));
    return;
  }
  const t = result.data;
  host.replaceChildren(
    el('header', { class: 'today-head' },
      el('div', {},
        el('h2', { class: 'screen-title', text: 'Today' }),
        el('p', { class: 'muted small', text: `Real-player activity · UTC · updated ${formatDateTime(t.serverNow)}` }),
      ),
      el('div', { class: 'today-status' },
        el('p', { class: `today-health ${t.health.ok ? 'good' : 'bad'}`, role: 'status' }, t.health.line),
        t.openReports > 0 ? button(`${t.openReports} open report${t.openReports === 1 ? '' : 's'}`, () => ctx.navigate('#/problems'), { primary: true }) : null,
      ),
    ),
    el('div', { class: 'today-nums' },
      metric('New players', t.numbers.newPlayers),
      metric('Active players', t.numbers.playersToday),
      metric('Online games', t.numbers.onlineGames),
      metric('Returned today', t.numbers.cameBack, t.numbers.cameBackLine),
    ),
    el('div', { class: 'today-panels' },
      card('New-player sources', [
        sourceChart('Today', t.sources.today),
        sourceChart('Last 7 days', t.sources.week),
      ]),
      card('First-week milestones', [
        bars(t.funnel.steps.map((step) => ({ label: step.label, value: step.count }))),
        t.funnel.biggestDrop ? el('p', { class: 'today-drop small', text: t.funnel.biggestDrop }) : null,
        t.funnel.leftFast ? el('p', { class: 'muted small', text: t.funnel.leftFast }) : null,
      ], { sub: t.funnel.window }),
    ),
    card('Returning players', [
      t.returns.length ? el('div', { class: 'today-retention' },
        el('span', { class: 'muted small', text: 'Source' }),
        el('span', { class: 'muted small', text: 'Next day' }),
        el('span', { class: 'muted small', text: 'After 7 days' }),
        ...t.returns.flatMap((r) => [el('strong', { text: r.label }), returnBar(r.day1, 'Next day'), returnBar(r.day7, 'After 7 days')]),
      ) : el('p', { class: 'muted small', text: 'Waiting for the first full day of return data.' }),
    ], { sub: 'Complete cohorts only' }),
    activity(t),
  );
};
