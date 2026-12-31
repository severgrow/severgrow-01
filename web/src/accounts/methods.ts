// Which ways in are open: the email code, Google, both or neither. Two services are asked; when neither can be
// reached that is NO ANSWER, never "no": the key stays on the menu and the question is asked again (mount.ts).
import type { KeyValue } from '../../../server/src/client.js';
import { probeGoogle } from './api.js';
import type { authJson } from './email-auth.js';
import { EMAIL_ON_KEY, GOOGLE_ON_KEY } from './menu-key.js';

type Reply = ReturnType<typeof authJson>;
export type Methods = { google: boolean; email: boolean; answered: boolean };

const remembered = (kv: KeyValue | null, key: string): string | null => {
  try { return kv?.get(key) ?? null; } catch { return null; }
};
/** What the device was told last time about the email code. */
export const emailRemembered = (kv: KeyValue | null): boolean => remembered(kv, EMAIL_ON_KEY) === '1';

/** true / false, or null when nobody answered (no connection, a busy server, a Wi-Fi login page). */
const read = async (reply: Reply, yes: (json: Record<string, unknown>) => boolean): Promise<boolean | null> => {
  try {
    const r = await reply;
    return r.ok ? yes(r.json) : r.status === 404 ? false : null;
  } catch { return null; }
};

export const askMethods = async (settings: Reply, server: Reply, kv: KeyValue | null): Promise<Methods> => {
  const [google, serverSays, projectSays] = await Promise.all([
    probeGoogle(settings, kv),
    read(server, (j) => j.email === true),
    read(settings, (j) => (j.external as Record<string, unknown> | undefined)?.email === true),
  ]);
  const email = serverSays === false || projectSays === false ? false : serverSays === null || projectSays === null ? null : true;
  if (email !== null) try { kv?.set(EMAIL_ON_KEY, email ? '1' : '0'); } catch { /* blocked storage */ }
  return { google, email: email ?? emailRemembered(kv), answered: email !== null && (projectSays !== null || remembered(kv, GOOGLE_ON_KEY) !== null) };
};

/** Resolves once at the next good moment to ask again. Nothing ticks meanwhile. */
export const nextTry = ({ key, win, doc }: { key: HTMLElement | null; win: Window; doc: Document }): Promise<'online' | 'shown' | 'press'> =>
  new Promise((resolve) => {
    const done = (why: 'online' | 'shown' | 'press') => {
      win.removeEventListener('online', online);
      doc.removeEventListener('visibilitychange', shown);
      key?.removeEventListener('click', press);
      resolve(why);
    };
    const online = () => done('online'), press = () => done('press'), shown = () => { if (doc.visibilityState === 'visible') done('shown'); };
    win.addEventListener('online', online);
    doc.addEventListener('visibilitychange', shown);
    key?.addEventListener('click', press);
  });
