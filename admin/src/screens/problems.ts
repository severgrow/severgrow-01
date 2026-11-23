// PROBLEMS (launch readiness, 2026-11-23): everything that may need the owner, in one place, phone first.
//   1. Player reports about chat messages (Planet and duel chat), unhandled first, "Mark as handled".
//   2. Problem reports from "Report a problem", newest first, "Mark as handled" (= triage resolved).
//   3. Errors, grouped by type with counts, newest first.
//   4. Server health (the same checks as before, in plain words).
// At the top: the one switch that turns the Planet's global chat off for everyone (and back on).
// The full report explorer with filters and CSV, and the full status panel, are still on MORE.
import type { AdminChatReport, AdminReportRow } from '../../../server/src/admin/types.js';
import type { StatusCheck } from '../../../server/src/admin/status.js';
import { formatDateTime } from '../format.js';
import { button, card, el, errorBox, loading, type Ctx } from '../ui.js';

type ProblemsResponse = { ok: true; serverNow: number; chatReports: AdminChatReport[]; errors: { id: string; line: string; count: number; firstAt: number; lastAt: number; builds: string[] }[] };
type ReportsResponse = { ok: true; rows: AdminReportRow[] };
type StatusResponse = { ok: true; checks: StatusCheck[] };
type FlagsResponse = { ok: true; globalChatOff: boolean };

const WHERE: Record<AdminChatReport['kind'], string> = { planet: 'Planet chat', duel: 'Duel chat' };
const REASON: Record<string, string> = { abuse: 'abuse', spam: 'spam', other: 'other', reported: 'reported' };
const LEVEL: Record<string, string> = { ok: 'OK', warn: 'Check', bad: 'Problem', unknown: 'Unknown' };

export const renderProblems = async (host: HTMLElement, ctx: Ctx): Promise<void> => {
  host.replaceChildren(loading('problems'));
  const [problems, reports, status, flags] = await Promise.all([
    ctx.api.get<ProblemsResponse>('/v1/admin/problems'),
    ctx.api.get<ReportsResponse>('/v1/admin/reports', { kind: 'report', limit: '25' }),
    ctx.api.get<StatusResponse>('/v1/admin/status'),
    ctx.api.get<FlagsResponse>('/v1/admin/flags'),
  ]);
  for (const r of [problems, reports, status]) if (!r.ok && (r.status === 401 || r.status === 403)) return ctx.denied();
  if (!problems.ok) {
    host.replaceChildren(errorBox(problems.message, () => void renderProblems(host, ctx)));
    return;
  }
  const chat = problems.data.chatReports;
  const open = chat.filter((r) => r.handledAt === null);
  const handled = chat.filter((r) => r.handledAt !== null);

  const chatRow = (r: AdminChatReport): HTMLElement => {
    const mark = button('Mark as handled', () => {
      void (async () => {
        mark.disabled = true;
        const res = await ctx.api.post<{ ok: true; changed: boolean }>('/v1/admin/chat-reports/handle', { kind: r.kind, messageId: r.messageId });
        if (res.ok) void renderProblems(host, ctx);
        else { mark.disabled = false; mark.textContent = `Could not save: ${res.message}`; }
      })();
    }, { small: true });
    return el('li', { class: 'problem' },
      el('p', { class: 'problem-quote', text: `“${r.text || '(empty)'}”` }),
      el('p', { class: 'muted small', text: `${WHERE[r.kind]} · by ${r.senderName ?? 'a player'} · reported by ${r.reporters.join(', ')} (${REASON[r.reason] ?? r.reason}) · ${formatDateTime(r.at)}` }),
      el('p', { class: 'problem-actions' },
        r.senderId ? button('Open this player', () => ctx.navigate(`#/player?q=${encodeURIComponent(r.senderId!)}`), { small: true }) : el('span', {}),
        r.handledAt === null ? mark : el('span', { class: 'muted small', text: `Handled ${formatDateTime(r.handledAt)}` }),
      ),
    );
  };

  const feedbackRows = reports.ok ? reports.data.rows : [];
  const feedbackRow = (row: AdminReportRow): HTMLElement => {
    const done = row.status === 'resolved';
    const mark = button('Mark as handled', () => {
      void (async () => {
        mark.disabled = true;
        const res = await ctx.api.post(`/v1/admin/reports/${encodeURIComponent(row.id)}/triage`, { status: 'resolved', note: row.note ?? '' });
        if (res.ok) void renderProblems(host, ctx);
        else { mark.disabled = false; mark.textContent = `Could not save: ${res.message}`; }
      })();
    }, { small: true });
    return el('li', { class: 'problem' },
      el('p', { class: 'problem-quote', text: row.message.split('\n')[0] || '(no message)' }),
      el('p', { class: 'muted small', text: `${row.playerName ?? 'Anonymous'}${row.playerTag ? ` #${row.playerTag}` : ''} · ${formatDateTime(row.createdAt)}` }),
      el('p', { class: 'problem-actions' },
        row.playerId ? button('Open this player', () => ctx.navigate(`#/player?q=${encodeURIComponent(row.playerId!)}`), { small: true }) : el('span', {}),
        button('Full report', () => ctx.navigate('#/reports'), { small: true }),
        done ? el('span', { class: 'muted small', text: 'Handled' }) : mark,
      ),
    );
  };

  const chatSwitch = (): HTMLElement => {
    if (!flags.ok) return card('Global chat', [el('p', { class: 'muted small', text: `The switch is not available: ${flags.message}` })]);
    const off = flags.data.globalChatOff;
    const toggle = button(off ? 'Turn global chat back on' : 'Turn global chat off', () => {
      void (async () => {
        toggle.disabled = true;
        const res = await ctx.api.post<FlagsResponse>('/v1/admin/flags', { globalChatOff: !off });
        if (res.ok) void renderProblems(host, ctx);
        else { toggle.disabled = false; toggle.textContent = `Could not save: ${res.message}`; }
      })();
    }, { primary: !off });
    toggle.id = 'global-chat-switch';
    return card(off ? 'Global chat: OFF' : 'Global chat: on', [
      el('p', { class: 'muted small', text: off
        ? 'Players see "Global chat is paused for now." and cannot send. Duel chat is not affected.'
        : 'One tap closes the Planet\'s global chat for everyone within 15 seconds. Duel chat is not affected.' }),
      el('p', {}, toggle),
    ]);
  };

  const checks = status.ok ? status.data.checks : [];
  const worst = checks.some((c) => c.level === 'bad') ? 'bad' : checks.some((c) => c.level === 'warn') ? 'warn' : 'ok';

  host.replaceChildren(
    chatSwitch(),
    card(open.length ? `Player reports: ${open.length} to look at` : 'Player reports: nothing waiting', [
      open.length ? el('ul', { class: 'problem-list' }, ...open.map(chatRow)) : el('p', { class: 'muted small', text: 'No reported chat message is waiting. Reports land here within a minute of a player pressing Report.' }),
      handled.length ? el('details', {}, el('summary', { class: 'muted small', text: `Handled (${handled.length}, last 30 days)` }), el('ul', { class: 'problem-list' }, ...handled.map(chatRow))) : el('span', {}),
    ]),
    card('Problem reports', [
      !reports.ok
        ? el('p', { class: 'bad small', text: `Could not load problem reports: ${reports.message}` })
        : feedbackRows.length
          ? el('ul', { class: 'problem-list' }, ...feedbackRows.filter((r) => r.status !== 'resolved').map(feedbackRow))
          : el('p', { class: 'muted small', text: 'No problem reports yet.' }),
      reports.ok && feedbackRows.some((r) => r.status === 'resolved')
        ? el('details', {}, el('summary', { class: 'muted small', text: 'Handled' }), el('ul', { class: 'problem-list' }, ...feedbackRows.filter((r) => r.status === 'resolved').map(feedbackRow)))
        : el('span', {}),
    ]),
    card('Errors (last 7 days)', [
      problems.data.errors.length
        ? el('ul', { class: 'problem-list' }, ...problems.data.errors.map((e) => el('li', { class: 'problem' },
          el('p', { class: 'problem-quote mono', text: e.line }),
          el('p', { class: 'muted small', text: `${e.count} time${e.count === 1 ? '' : 's'} · last ${formatDateTime(e.lastAt)} · first ${formatDateTime(e.firstAt)}${e.builds.length ? ` · ${e.builds.join(', ')}` : ''}` }),
        )))
        : el('p', { class: 'muted small', text: 'No errors in the last 7 days.' }),
    ]),
    card(worst === 'ok' ? 'Server health: OK' : worst === 'warn' ? 'Server health: something needs a look' : 'Server health: something is wrong', [
      status.ok
        ? el('ul', { class: 'today-lines' }, ...checks.map((c) => el('li', {},
          el('span', { class: c.level === 'ok' ? 'good' : c.level === 'bad' ? 'bad' : c.level === 'warn' ? 'warn' : 'muted', text: `${LEVEL[c.level]} · ${c.label}: ${c.value}` }),
          el('span', { class: 'muted small', text: c.note }),
        )))
        : el('p', { class: 'bad small', text: `The status check did not answer: ${status.message}` }),
    ]),
  );
};
