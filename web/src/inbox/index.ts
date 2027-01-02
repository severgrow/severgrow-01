// THE INBOX (owner, 2027-01-01: "On main menu create a simple icon for inbox where we send notifications and messages ...
// Futasaku execution - only for logged in players"). docs/online/INBOX.md.
//
// This is the doorway, the only part every visit loads: a small envelope in the menu's corner, lit when something is new. The
// window (./window.ts) is fetched when it is pressed.
//
// IT NEVER TICKS. It asks at three moments and only while the menu is on screen: once the online layer is up, when the player comes
// back to the menu, and when the page is looked at again; at most once in ASK_MS. A server without an inbox is never asked.
import './key.css';
import type { KeyValue } from '../../../server/src/client.js';
import { INBOX_COPY } from '../../../src/strings.js';
import { fetchServerFeatures, readAccountIdentity } from '../logic/account-progress.js';
import { ICONS } from '../ui/icons.js';
import type { InboxApi, InboxWire } from './api.js';

/** `<player id>:<new messages>`: the key is there, and lit, at once on the next visit. */
export const INBOX_KEY = 'severgrow.inbox.v1';
export const ASK_MS = 180_000;

export type InboxHooks = {
  readonly storage: KeyValue | null;
  readonly api?: () => Promise<InboxApi | null>;
  readonly features?: () => Promise<readonly string[]>;
  readonly now?: () => number;
};

export type Inbox = {
  /** The online layer is up: how a match is opened, and the first look. */
  online(open: (matchId: string) => void): void;
};

export const readInboxCount = (storage: Pick<KeyValue, 'get'> | null, playerId: string): number | null => {
  try {
    const [id, n] = (storage?.get(INBOX_KEY) ?? '').split(':');
    return id === playerId ? Math.max(0, Math.floor(Number(n)) || 0) : null;
  } catch { return null; }
};

export const mountInbox = (hooks: InboxHooks): Inbox => {
  const menu = document.getElementById('menu'), login = document.getElementById('menu-login'), now = hooks.now ?? Date.now;
  if (!menu) return { online: () => undefined };
  const api = hooks.api ?? (() => import('./api.js').then((m) => m.pageInboxApi(hooks.storage), () => null));
  const me = (): string | null => { const id = readAccountIdentity(hooks.storage); return id?.kind === 'account' ? id.playerId : null; };
  const key = Object.assign(document.createElement('button'), { id: 'menu-inbox', type: 'button', hidden: true });
  key.innerHTML = ICONS.mail!;
  key.append(document.createElement('i'));
  menu.append(key);

  let up = false, has: boolean | null = null, asked = -Infinity, askedFor: string | null = null, busy = false, opening = false;
  let open: (matchId: string) => void = () => {};
  /** The last answer, for the window to open with at once. */
  let last: { for: string; at: number; view: InboxWire } | null = null;
  const paint = (): void => {
    const id = me(), fresh = id ? readInboxCount(hooks.storage, id) : null, label = INBOX_COPY.key(fresh ?? 0);
    key.hidden = fresh === null;
    key.classList.toggle('is-new', !!fresh);
    if (key.title !== label) { key.title = label; key.setAttribute('aria-label', label); }
  };
  const keep = (playerId: string, fresh: number | null): void => {
    if (me() !== playerId) return; // (signed out, or somebody else, while the answer was on its way)
    try { if (fresh === null) hooks.storage?.remove(INBOX_KEY); else hooks.storage?.set(INBOX_KEY, `${playerId}:${fresh}`); } catch { /* asked again next visit */ }
    paint();
  };
  const read = async (): Promise<InboxWire> => {
    const id = me(), a = await api();
    if (!id || !a) throw new Error('no inbox');
    const view = await a.view();
    last = { for: id, at: now(), view };
    keep(id, view.unread);
    return view;
  };
  const ask = async (): Promise<void> => {
    const id = me();
    if (!up || busy || !id || menu.hidden || document.visibilityState === 'hidden' || navigator.onLine === false) return;
    if (askedFor === id && now() - asked < ASK_MS) return;
    busy = true; asked = now(); askedFor = id;
    try {
      has ??= (await (hooks.features ?? fetchServerFeatures)()).includes('inbox');
      if (has) await read(); else keep(id, null);
    } catch { /* no connection: what was known stays, and it is asked again later */ } finally { busy = false; }
  };
  const look = (): void => { paint(); void ask(); };

  key.addEventListener('click', () => {
    if (opening) return;
    opening = true;
    void import('./window.js').then((w) => w.openInbox({
      from: key, read,
      ready: last && last.for === me() && now() - last.at < ASK_MS ? last.view : null,
      seen: async (at) => { const id = me(); await (await api())?.seen(at); if (last) last = { ...last, view: { ...last.view, unread: 0, messages: last.view.messages.map((m) => ({ ...m, unread: false })) } }; if (id) keep(id, 0); },
      open: (to) => { if (to === 'planet') document.getElementById('menu-world')?.click(); else open(to.slice('match:'.length)); },
      planet: () => { const world = document.getElementById('menu-world') as HTMLButtonElement | null; return !!world && !world.hidden && !world.disabled; },
    }), () => undefined).finally(() => { opening = false; });
  });
  const watch = new MutationObserver(look);
  watch.observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  if (login) watch.observe(login, { attributes: true, attributeFilter: ['aria-label'] }); // (signed in, or out)
  document.addEventListener('visibilitychange', look);
  paint();
  return { online(to) { open = to; up = true; void ask(); } };
};
