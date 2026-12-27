// RANKED — its four requests (server/src/ranked/router.ts), through the live routes' one sender.
import type { RankedMatchWire, SearchWire, StandingWire } from '../../../server/src/ranked/service.js';
import { browserStorage } from '../../../server/src/client.js';
import { readAccountIdentity } from '../logic/account-progress.js';
import { duelApiUrl, duelRegion } from '../online/config.js';
import { createSend } from '../online/live/api.js';
import type { ApiOptions } from '../online/live/api.js';

export type { RankedMatchWire, SearchWire, StandingWire };

export type RankedApi = {
  search(): Promise<SearchWire>;
  stop(): Promise<{ stopped: boolean; matchId: string | null }>;
  me(): Promise<StandingWire>;
  match(matchId: string): Promise<RankedMatchWire>;
};

export const createRankedApi = (options: ApiOptions): RankedApi => {
  const send = createSend(options);
  return {
    search: () => send('POST', '/v1/ranked/search', {}),
    stop: () => send('POST', '/v1/ranked/stop', {}),
    me: () => send('GET', '/v1/ranked/me'),
    match: (id) => send('GET', `/v1/ranked/matches/${encodeURIComponent(id)}`),
  };
};

/** The page's own: whoever is signed in at the moment of each request. */
export const pageRankedApi = (): RankedApi | null => {
  const baseUrl = duelApiUrl();
  return baseUrl ? createRankedApi({ baseUrl, region: duelRegion(), token: () => readAccountIdentity(browserStorage())?.token ?? null }) : null;
};
