# The inbox

Owner, 2027-01-01: "On main menu create a simple icon for inbox where we send notifications and messages and that ... make sure
in /admin I can send messages to all or individual players and we have some automated ones for important actions ... only for
logged in players."

## What a player sees

A small envelope at the top right of the main menu, only when signed in. A lamp on it means something is unread. It opens one
window: newest first, a short title, one sentence, how long ago. News that leads somewhere (a tile, a match) is a key and goes
there; the rest is only to be read. Opening the window counts as reading it. At most 40 messages, none older than 60 days.

No sound, no count, no pop-up, nothing during a match: the page asks when the menu is shown, at most once in three minutes, and
never while hidden. A server without the inbox shows no key (`inbox` in `/v1/health` features).

## What is said

Every automatic message is worded in `server/src/inbox/words.ts`. Two kinds:

- **Read from the game's own records, never stored:** somebody wants your tile, said yes or no, won or kept it; a match that ended
  while you were away (not one you gave up yourself); the welcome. They cannot disagree with the game, and go once out of date.
- **Stored when the team does something** (`inbox_messages`): Seeds or a skin given, chat paused or back, a name reset, a problem
  report marked resolved, and whatever is written on /admin. Taking Seeds away sends nothing.

Each has a key that makes a repeat impossible (the admin's request id, or the event). A failed automatic message never stops the
action it tells of. All text is shown as plain text.

## Writing to players

`/admin/` > **Messages**: to everyone with an account, or to one player (also from the player's own page). A preview, one
confirmation, then it is in the inbox. The list shows how many have opened their inbox since, and **Take back** removes one.
Everyone means everyone who had an account at that moment. Guests have no inbox. Sending and taking back are in the audit log.

| route | |
|---|---|
| `GET /v1/inbox`, `POST /v1/inbox/seen {at}` | the player's own, accounts only |
| `GET /v1/admin/inbox` | the newest 100 sent, with read counts |
| `POST /v1/admin/inbox {to, title, body, requestId}` | `to`: `everyone` or a player id; title 80, message 1,000 characters |
| `POST /v1/admin/inbox/:id/remove` | takes one back |

## Where it lives

`server/src/inbox/` (words, service, the two stores, the admin routes), `server/migrations/0040_inbox.sql`, `web/src/inbox/`
(key, window, both loaded apart from the first download), `admin/src/screens/messages.ts`. Deleting an account deletes its
messages and its read mark (`server/src/accounts/erase.ts`).

Checks: `server/tests/inbox.test.ts`, `server/tests/inbox-postgres.integration.test.ts`, `web/tests/inbox.test.ts`,
`admin/tests/messages.test.ts`, and in a browser `web/e2e/inbox.ts` and `web/e2e/admin-dashboard.ts`.

Phone notifications are a separate thing: [YOUR-MOVE-PUSH.md](YOUR-MOVE-PUSH.md).
