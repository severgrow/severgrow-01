# "Your move" notifications — plan (Final-20 item 14)

Status (2026-12-20): **the parts that need no keys are built and tested, all switched off.** Nothing
reaches players: no build carries the public key, the database change is a draft that is not applied,
and no server route sends anything. What is left needs the owner's keys and a "go" (below).

| Part | Where | State |
| --- | --- | --- |
| Encryption + signing (RFC 8291 / 8292, WebCrypto only) | `server/src/push/web-push.ts` | Built; matches the RFC 8291 example byte for byte |
| Send rules (10 min per match, not while looking, 12 h expiry, 5 devices, 404/410 deletes) | `server/src/push/your-move.ts` | Built, tested; not called by any route |
| Database tables | `server/drafts/push_subscriptions.sql` | Draft: applied cleanly (twice) to a throwaway local Postgres. NOT in `server/migrations/`, because everything there is applied to the LIVE database by the next deploy |
| Service worker: show the alert, open the game on tap | `web/public/futa04-sw.js` | Built, tested; inert (no subscription can exist yet) |
| Page: offer, subscribe, unsubscribe, the one ask | `web/src/platform/your-move-push.ts` | Built, tested; mounted by `main.ts` but returns at once without a key, off the /test/ copy, or in the store apps |
| Routes `POST/DELETE /v1/push/subscribe` + sending on a move | server | **Not built until the "go"** (they need the tables) |
| Settings switch + the one-time ask | page | **Not built until the "go"** (they need the routes) |
| Privacy line | privacy page | Added with the promote, not before |

The owner's open questions keep the recommended answers until they say otherwise: off until the
player turns it on; only "your move"; no quiet hours (the device's own Do Not Disturb covers it).

## In plain words

When it is your move in an online match (not a live Blitz duel, which is played in real time) and
FUTASAKU is closed or in the background, your phone or computer shows one quiet notification:

> **FUTASAKU** — Your move against Fern-428.

Tapping it opens that match. One notification per match at a time (a newer one replaces the older);
nothing at all while you are already looking at the game.

It is **off until the player turns it on**. The game asks once, at a sensible moment (right after
you send your first move in an online match: "Tell me when it's my move?"), never on page load.
Settings gets a switch: **Your move alerts**.

Where it works:

| Where | Works? |
| --- | --- |
| Chrome, Edge, Firefox, Opera on a computer | Yes |
| Chrome / Samsung Internet on Android | Yes |
| iPhone / iPad | Only when FUTASAKU is added to the Home Screen (iOS 16.4+); not in a Safari tab |
| The store apps (Capacitor) | Not with this plan: apps need Apple/Google push (APNs/FCM). Separate small project. |

## What the owner does (about 10 minutes)

1. Make the key pair once (any computer with Node):
   `npx web-push generate-vapid-keys`
2. Supabase → Edge Functions → Secrets: add `PUSH_VAPID_PRIVATE` (the private key),
   `PUSH_VAPID_PUBLIC` (the public key; the server signs with the pair) and `PUSH_VAPID_SUBJECT`
   (`mailto:` plus an address you are happy for browser push services to see).
3. GitHub → repository → Settings → Variables: add `VITE_PUSH_VAPID_PUBLIC` (the public key).
4. Say "go" for the database change (one new table, below).

Keys never go into the repository. The public key is public by design, but it still lives in a
GitHub variable so the build picks it up per channel.

## What gets built

**Database** (one additive migration, `push_subscriptions`): account, endpoint, the two browser keys,
created / last-sent / failure count. No player can read it (row security denies all); only the
server touches it. Erasing an account erases its rows (same path as `accounts/erase.ts`).

**Server** (`server/src/push/`):

- `POST /v1/push/subscribe`, `DELETE /v1/push/subscribe` — signed-in players only, at most 5
  devices per account, rate-limited like the other account routes.
- Sending: when a move hands the turn to the other seat (`turnBoundaryAdvanced` in
  `turn-boundary.ts`) in a match that is **not** live-managed, the server queues one push for that
  seat's account. Rules: at most one per match per 10 minutes; none if that player made a request in
  the last 60 seconds (they are looking at the game); the message carries only the match id and the
  opponent's public name; TTL 12 hours; a 404/410 from the push service deletes the subscription.
- Web Push itself (VAPID ES256 signature + `aes128gcm` payload encryption, RFC 8291/8292) is done
  with the Edge runtime's WebCrypto: no new dependency. Tested against the RFC's own test vectors.

**Page:**

- `web/src/platform/your-move-push.ts` (`mountYourMovePush(hooks)`): the Settings switch, the one-time
  ask, subscribe/unsubscribe through the existing service worker's `pushManager`.
- Service worker (`public/futa04-sw.js`): a `push` handler (`showNotification`, tag = match id,
  the existing app icon, `renotify: false`) and `notificationclick` (focus an open FUTASAKU window or
  open `/?match=<id>`). It also sets the app-icon badge, which `platform/app-badge.ts` already clears.
- Privacy page: one line — "If you turn on Your move alerts, your browser's push address is stored
  so we can tell you when it's your move. Turn the switch off to delete it."

**Checks:** unit tests (payload encryption vectors, the 10-minute and 60-second rules, subscription
cleanup), a server test with a fake push service, a browser suite that grants permission, plays a
move from the other seat and sees the notification, and the perf doc's rules (nothing new ticks:
sending happens on the move request, not on a timer).

## Order and timing

1. Migration + server behind a server flag (off) → deploy (docs/DEPLOY-ONLINE.md).
2. Page on /test only, switch hidden on the live site.
3. Owner tries it on a phone and a computer; then promote on the owner's word.

About one focused day of work once the keys exist.

## Questions for the owner (when this is picked up)

1. Off until asked (recommended), or on by default for signed-in players?
2. Only "your move", or also "a friend challenged you" and "match finished"?
3. Quiet hours at night (by the device's clock), or not?
