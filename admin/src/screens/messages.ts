// MESSAGES (owner, 2027-01-01: "make sure in /admin I can send messages to all or individual players").
// One form, a preview of the row exactly as the player's inbox words it, one confirmation, and the
// list of what was sent with how many have opened it. Everything typed is plain text, here and in the game.
import { formatDateTime, formatNumber } from '../format.js';
import { button, card, el, emptyBox, load, screenTitle, type Ctx } from '../ui.js';
import type { AdminPlayerResult, InboxSentResponse } from '../types.js';

type Sent = InboxSentResponse['messages'][number];
type Found = { id: string; name: string };

/** What stops a message from going out, in words, or null when it is ready. */
export const messageProblem = (m: { everyone: boolean; player: Found | null; title: string; body: string }, limits: { title: number; body: number }): string | null => {
  if (!m.everyone && !m.player) return 'Find the player first.';
  if (!m.title.trim()) return 'Write a title.';
  if (m.title.trim().length > limits.title) return `The title can be ${limits.title} characters at most.`;
  if (m.body.trim().length > limits.body) return `The message can be ${limits.body} characters at most.`;
  return null;
};

/** One id per message, not per press: a lost answer can be sent again and still arrives once. */
const newRequestId = (): string => `note-${[...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;

const composer = (ctx: Ctx, limits: InboxSentResponse['limits'], start: { q: string }, sent: () => void): HTMLElement => {
  let everyone = !start.q, player: Found | null = null, requestId = newRequestId(), busy = false;
  const say = el('p', { class: 'muted small', role: 'status', 'aria-live': 'polite' });
  const to = el('select', { id: 'msg-to' },
    el('option', { value: 'everyone', text: 'Everyone with an account', selected: everyone }),
    el('option', { value: 'one', text: 'One player', selected: !everyone }));
  const who = el('input', { id: 'msg-who', type: 'search', value: start.q, placeholder: 'MapleFox, #7QK2, or a player id', autocomplete: 'off', spellcheck: 'false' });
  const whoSays = el('p', { class: 'muted small', role: 'status', 'aria-live': 'polite' });
  const title = el('input', { id: 'msg-title', type: 'text', maxlength: limits.title, autocomplete: 'off' });
  const body = el('textarea', { id: 'msg-body', rows: '5', maxlength: limits.body });
  const count = el('span', { class: 'muted small num' });
  const shownTitle = el('strong', {}), shownBody = el('p', {});
  const preview = el('div', { class: 'msg-preview', 'aria-label': 'How it looks in the inbox' }, shownTitle, shownBody);

  const find = async (): Promise<void> => {
    const q = who.value.trim();
    player = null;
    if (!q) { whoSays.textContent = 'Enter a nickname, a tag like #7QK2, or a player id.'; return; }
    whoSays.textContent = 'Looking…';
    const r = await ctx.api.get<AdminPlayerResult & { player: AdminPlayerResult['player'] | null }>('/v1/admin/player', { q });
    if (who.value.trim() !== q) return; // (typed on meanwhile: this answer is for another name)
    if (!r.ok) {
      if (r.status === 401 || r.status === 403) return ctx.denied();
      whoSays.textContent = r.message;
      return;
    }
    const p = r.data.player;
    if (!p) { whoSays.textContent = `No player matched “${q}”.`; return; }
    const name = `${p.displayName ?? '(no name)'} #${p.tag}`;
    if (p.kind !== 'account') { whoSays.textContent = `${name} plays as a guest, so there is no inbox to send to.`; return; }
    player = { id: p.id, name };
    whoSays.textContent = `To ${name}`;
  };
  const whoRow = el('div', {},
    el('div', { class: 'controls grant-controls' },
      el('label', { class: 'control wide', for: 'msg-who' }, el('span', { text: 'Player' }), who),
      button('Find', () => void find())),
    whoSays);

  const paint = (): void => {
    whoRow.hidden = everyone;
    shownTitle.textContent = title.value.trim() || 'Title';
    shownBody.textContent = body.value.trim();
    shownBody.hidden = !body.value.trim();
    count.textContent = `${body.value.length} / ${limits.body}`;
  };
  const lock = (on: boolean): void => { for (const c of [to, who, title, body]) c.disabled = on; };
  const fresh = (): void => { requestId = newRequestId(); };
  to.addEventListener('change', () => { everyone = to.value === 'everyone'; fresh(); paint(); if (!everyone) who.focus(); });
  who.addEventListener('input', () => { player = null; whoSays.textContent = ''; fresh(); });
  who.addEventListener('keydown', (e) => { if (e.key === 'Enter') void find(); });
  for (const c of [title, body]) c.addEventListener('input', () => { fresh(); say.textContent = ''; paint(); });

  const send = button('Send', () => {
    if (busy) return;
    const problem = messageProblem({ everyone, player, title: title.value, body: body.value }, limits);
    if (problem) { say.textContent = problem; (problem.includes('player') ? who : problem.includes('title') ? title : body).focus(); return; }
    const name = everyone ? 'EVERYONE with an account' : player!.name;
    if (!window.confirm(`Send this to ${name}?\n\n${title.value.trim()}\n${body.value.trim()}`)) return;
    busy = true; send.disabled = true; lock(true);
    say.textContent = 'Sending…';
    void ctx.api.post<{ ok: true; replayed: boolean }>('/v1/admin/inbox', { to: everyone ? 'everyone' : player!.id, title: title.value.trim(), body: body.value.trim(), requestId }).then((r) => {
      busy = false; send.disabled = false;
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) return ctx.denied();
        // A lost answer can hide a message that did go out: the same words and the same id go again.
        const unsure = r.status === 0 || r.status >= 500 || r.code === 'BAD_BODY';
        lock(unsure);
        send.textContent = unsure ? 'Send again' : 'Send';
        say.textContent = unsure ? 'No answer came back. Send again: it will only arrive once.' : r.message;
        return;
      }
      lock(false); fresh();
      send.textContent = 'Send';
      title.value = ''; body.value = '';
      say.textContent = `Sent to ${everyone ? 'everyone' : player!.name}.`;
      paint(); sent();
    });
  }, { primary: true, title: 'Send this message' });

  paint();
  if (start.q) void find();
  return card('New message', [
    el('div', { class: 'msg-form' },
      el('label', { class: 'control', for: 'msg-to' }, el('span', { text: 'To' }), to),
      whoRow,
      el('label', { class: 'control', for: 'msg-title' }, el('span', { text: 'Title' }), title),
      el('label', { class: 'control', for: 'msg-body' }, el('span', { text: 'Message' }), body),
      count,
      el('div', { class: 'msg-look' }, el('span', { class: 'muted small', text: 'In the inbox' }), preview),
      el('div', { class: 'controls' }, send),
      say),
  ], { sub: 'It waits behind the inbox key on the main menu. Players without an account have no inbox.' });
};

const row = (ctx: Ctx, m: Sent, again: () => void): HTMLElement => {
  const say = el('span', { class: 'muted small', role: 'status' });
  const take = button('Take back', () => {
    if (!window.confirm(`Take back “${m.title}”?\n\nIt disappears from the inbox. Whoever has read it has read it.`)) return;
    take.disabled = true;
    void ctx.api.post<{ ok: true }>(`/v1/admin/inbox/${encodeURIComponent(m.id)}/remove`, {}).then((r) => {
      if (r.ok) return again();
      if (r.status === 401 || r.status === 403) return ctx.denied();
      take.disabled = false;
      say.textContent = r.message;
    });
  }, { small: true, title: 'Take this message back' });
  return el('li', {},
    el('div', {}, el('strong', { text: m.title }), m.body ? el('p', { class: 'msg-text', text: m.body }) : null,
      el('span', { class: 'muted small', text: `${formatDateTime(m.createdAt)} · ${m.playerId === null ? 'Everyone' : m.playerName ?? 'One player'} · read by ${formatNumber(m.read)} of ${formatNumber(m.of)}${m.kind === 'note' ? '' : ' · automatic'}` }), say),
    take);
};

export const renderMessages = async (host: HTMLElement, ctx: Ctx, params: URLSearchParams): Promise<void> => {
  const list = el('div', {}), form = el('div', {});
  host.replaceChildren(screenTitle('Messages', 'Write to everyone, or to one player.'), form, list);
  const fill = (): Promise<void> => load(list, 'sent messages', () => ctx.api.get<InboxSentResponse>('/v1/admin/inbox'), (data) => {
    if (!form.firstChild) form.replaceChildren(composer(ctx, data.limits, { q: params.get('q') ?? '' }, () => void fill()));
    list.replaceChildren(card('Sent', [
      data.messages.length ? el('ul', { class: 'msg-sent' }, ...data.messages.map((m) => row(ctx, m, () => void fill()))) : emptyBox('Nothing sent yet.'),
    ], { sub: 'The newest 100, the automatic ones included.' }));
  }, ctx.denied);
  await fill();
};
