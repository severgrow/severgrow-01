// THE INBOX — the window: what we sent and what happened, newest first. Fetched on the first press.
// Every word of a message is set as TEXT: a message can never carry markup into the page.
import type { InboxOpen } from '../../../server/src/inbox/words.js';
import { INBOX_COPY } from '../../../src/strings.js';
import { BACK_CLOSES } from '../platform/back-closes-sheet.js';
import { ICONS } from '../ui/icons.js';
import { enterSurface } from '../ui/interface-motion.js';
import { windowCss, windowHead } from '../ui/window-head.js';
import type { InboxWire } from './api.js';
import css from './inbox.css?inline';

export type InboxWindow = {
  readonly from: HTMLElement;
  readonly read: () => Promise<InboxWire>;
  /** An answer from a moment ago: shown at once, and nothing is asked. */
  readonly ready: InboxWire | null;
  /** Everything up to this moment has been on the player's screen. */
  readonly seen: (at: number) => Promise<void>;
  readonly open: (to: Exclude<InboxOpen, null>) => void;
  /** The Planet can be opened now. */
  readonly planet: () => boolean;
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const day = (at: number): string => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

let shut: (() => void) | null = null;

export const openInbox = (o: InboxWindow): void => {
  shut?.();
  if (!document.getElementById('inbox-css')) {
    const style = el('style', '', css + windowCss('#inbox-window').replace('overflow:auto;', ''));
    style.id = 'inbox-css';
    document.head.append(style);
  }
  const root = el('div', ''), veil = el('div', 'ib-veil'), card = el('section', '');
  let open = true;
  const close = (back = true): void => {
    if (!open) return;
    open = false;
    shut = null;
    root.remove();
    if (back) o.from.focus({ preventScroll: true });
  };
  shut = close;
  const { head, close: cross } = windowHead(INBOX_COPY.title, INBOX_COPY.close, () => close());

  const say = (text: string, again = false): void => {
    const line = el('p', 'ib-line', text);
    line.setAttribute('role', 'status');
    card.replaceChildren(head, line);
    if (!again) return;
    const key = el('button', 'btn ghost', INBOX_COPY.again);
    key.type = 'button';
    key.addEventListener('click', load);
    card.append(key);
  };
  const show = (view: InboxWire): void => {
    if (!view.messages.length) { say(INBOX_COPY.empty); return; }
    const list = el('ul', '');
    for (const m of view.messages) {
      const to = m.open === 'planet' && !o.planet() ? null : m.open, row = el('li', ''), note = to ? el('button', 'ib-note') : el('div', 'ib-note'), title = el('span', 'ib-title', m.title), when = el('span', 'ib-when', INBOX_COPY.when(view.serverNow - m.at, day(m.at)));
      if (m.unread) {
        const lamp = el('i', 'ib-new');
        lamp.setAttribute('role', 'img');
        lamp.setAttribute('aria-label', INBOX_COPY.fresh);
        when.prepend(lamp);
      }
      note.dataset.kind = m.kind;
      note.append(title, when);
      if (to) {
        (note as HTMLButtonElement).type = 'button';
        note.insertAdjacentHTML('beforeend', ICONS.back!);
        note.addEventListener('click', () => { close(false); o.open(to); });
      }
      if (m.body) note.append(el('span', 'ib-body', m.body));
      row.append(note);
      list.append(row);
    }
    card.replaceChildren(head, list);
    if (view.unread) void o.seen(view.serverNow).catch(() => undefined); // (not told: they are still new next time)
  };
  function load(): void {
    say(INBOX_COPY.loading);
    o.read().then((view) => { if (open) show(view); }, () => { if (open) say(INBOX_COPY.offline, true); });
  }

  root.id = 'inbox-screen';
  root.setAttribute(BACK_CLOSES, ''); // the phone's Back closes it, like Escape and the cross
  card.id = 'inbox-window';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-label', INBOX_COPY.title);
  root.append(veil, card);
  veil.addEventListener('click', () => close());
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key !== 'Tab') return;
    const keys = [...card.querySelectorAll<HTMLButtonElement>('button')], i = keys.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    keys[(i + (e.shiftKey ? keys.length - 1 : 1)) % keys.length]!.focus();
  });
  if (o.ready) show(o.ready); else load();
  document.body.append(root);
  enterSurface(veil, { travel: 0, scale: 1 });
  enterSurface(card);
  cross!.focus({ preventScroll: true });
};
