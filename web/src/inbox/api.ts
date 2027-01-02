// THE INBOX — its two requests (server/src/inbox/router.ts), through the live routes' one sender.
import type { InboxView } from '../../../server/src/inbox/service.js';
import type { KeyValue } from '../../../server/src/client.js';
import { readAccountIdentity } from '../logic/account-progress.js';
import { duelApiUrl, duelRegion } from '../online/config.js';
import { createSend } from '../online/live/api.js';
import type { ApiOptions } from '../online/live/api.js';

export type InboxWire = InboxView & { serverNow: number };
export type InboxApi = { view(): Promise<InboxWire>; seen(at: number): Promise<unknown> };

export const createInboxApi = (options: ApiOptions): InboxApi => {
  const send = createSend(options);
  return { view: () => send('GET', '/v1/inbox'), seen: (at) => send('POST', '/v1/inbox/seen', { at }) };
};

/** The page's own: whoever is signed in at the moment of each request. */
export const pageInboxApi = (storage: KeyValue | null): InboxApi | null => {
  const baseUrl = duelApiUrl();
  return baseUrl ? createInboxApi({ baseUrl, region: duelRegion(), token: () => readAccountIdentity(storage)?.token ?? null }) : null;
};
