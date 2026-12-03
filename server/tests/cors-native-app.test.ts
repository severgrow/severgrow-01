// THE APP (Android and iOS, docs/NATIVE-APPS.md) calls the same duel API as the website, but its
// page does not live at futasaku.com: the native shell serves it from the phone, so every request
// arrives with the shell's own origin: `https://localhost` on Android, `capacitor://localhost` on
// iOS. A browser-enforced allow-list that does not know them blocks every online call the app makes.
//
// They are fixed facts of the product, not deployment settings, so they are allowed whatever
// `CORS_ORIGINS` says: an owner who sets that secret to move the WEBSITE must not silently cut the
// apps off. A foreign origin is still never echoed.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DEFAULT_PRODUCTION_CORS_ORIGINS, DEFAULT_SERVER_CONFIG, PRODUCTION_CORS_ORIGIN } from '../src/config.js';
import { NATIVE_APP_CORS_ORIGINS, corsOriginFor } from '../src/cors.js';
import { createHttpServer } from '../src/http.js';
import { MatchService } from '../src/service.js';
import { MemoryStorage } from '../src/storage/memory.js';

const ANDROID = 'https://localhost';
const IOS = 'capacitor://localhost';

describe('the app\'s origins', () => {
  it('are exactly the two the native shell uses', () => {
    expect([...NATIVE_APP_CORS_ORIGINS]).toEqual([ANDROID, IOS]);
  });

  it('are echoed back with the production allow-list, and with any CORS_ORIGINS override', () => {
    for (const allowed of [[...DEFAULT_PRODUCTION_CORS_ORIGINS], ['https://www.futasaku.com'], ['https://game.example.com']]) {
      expect(corsOriginFor(allowed, ANDROID)).toBe(ANDROID);
      expect(corsOriginFor(allowed, IOS)).toBe(IOS);
    }
  });

  it('do not open the door to look-alikes: another port, another scheme, another host', () => {
    const allowed = [...DEFAULT_PRODUCTION_CORS_ORIGINS];
    for (const foreign of ['http://localhost', 'https://localhost:8443', 'capacitor://evil', 'ionic://localhost', 'https://localhost.evil.example', 'null'])
      expect(corsOriginFor(allowed, foreign)).toBe(PRODUCTION_CORS_ORIGIN);
  });

  it('leave the website list itself untouched (it is still the three web addresses)', () => {
    expect([...DEFAULT_PRODUCTION_CORS_ORIGINS]).toEqual([PRODUCTION_CORS_ORIGIN, 'https://www.futasaku.com', 'https://futasaku.com']);
  });
});

describe('the app over real HTTP, with the exact production allow-list', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const config = { ...DEFAULT_SERVER_CONFIG, corsOrigins: [...DEFAULT_PRODUCTION_CORS_ORIGINS] };
    const service = new MatchService({ storage: new MemoryStorage(), config });
    server = createHttpServer({ service, config });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  for (const origin of [ANDROID, IOS]) {
    it(`${origin} preflights and can create a guest`, async () => {
      const preflight = await fetch(`${baseUrl}/v1/guests`, {
        method: 'OPTIONS',
        headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type, x-futasaku-client-version' },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('access-control-allow-origin')).toBe(origin);
      expect(preflight.headers.get('vary')).toBe('origin');
      const created = await fetch(`${baseUrl}/v1/guests`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
      expect(created.status).toBeLessThan(300);
      expect(created.headers.get('access-control-allow-origin')).toBe(origin);
    });
  }

  it('a foreign origin still only ever sees the production origin', async () => {
    const res = await fetch(`${baseUrl}/v1/guests`, { method: 'OPTIONS', headers: { origin: 'https://not-our-site.example', 'access-control-request-method': 'POST' } });
    expect(res.headers.get('access-control-allow-origin')).toBe(PRODUCTION_CORS_ORIGIN);
  });
});
