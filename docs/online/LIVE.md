# Blitz: live duels on the same match

Two players in the same active online match can switch that match to a short clock: **30 seconds a turn**
instead of 24 hours. The board, cards, score and rules do not change. In code it is called "live"; players
only ever read **Blitz**. It ships in the `futa05` build (futasaku.com and `/test/`); the gate is
`web/src/online/live/flag.ts`. `futa04` never carries it.

Last read against the code: 2026-12-29. The rules live in `server/src/live/service.ts` and its tests; if
this page and they disagree, they are right.

## The rules

- **The server keeps the time.** A turn's clock starts the moment the turn before it was thrown. Draw,
  Grow and Throw inside a turn never reset it. The first turn gets exactly the same time.
- **Every move is sent as it is made.** No draft and no Undo. A refused move is rolled back on the page.
- **Time runs out while you are connected:** the server finishes the turn (draw, no Grow, throw the
  lowest number card; a Bomb only if there is nothing else) from the engine's own legal moves, and the
  match goes on. That never loses the match (owner, 2026-11-06).
- **Leave Blitz**, in the pause menu, asks first and then loses the match (`resigned`). Closing the page
  or going to the main menu does not end it: the clock keeps running.
- **Dropping out gets a grace ladder.** A player whose heartbeat has gone stale is *reconnecting*. The
  other player's dot display says **OPP AWAY** in place of WAIT and a screen reader hears "Opponent
  reconnecting" (`web/src/player/opponent-away.ts`). When the absent player's clock would run out:

  | step | what happens |
  | --- | --- |
  | 1 | the turn clock is **extended by 10 s** (`LIVE_RECONNECT_GRACE_MS`) — the grace is ADDED, it never burns the player's turn |
  | 2 | still gone: that ONE turn is **auto-played** by the server (draw, no Grow, throw the lowest number card) and the match continues |
  | 3 | the absent player's **next** turn gets only **5 s** (`LIVE_RECONNECT_SHORT_MS`) |
  | 4 | still gone: the match is **LOST** by the disconnected player, reason `timeout` |
  The ladder is per ABSENCE: a successful reconnect resets it, so every fresh drop gets the full 10 s
  again. It never accumulates inside one absence.
- **Both players drop at once** (within `LIVE_BOTH_OFFLINE_WINDOW_MS`, 3 s): no ladder starts.
  Instead the match is **held for up to a minute** (`LIVE_BOTH_OFFLINE_HOLD_MS`, counted from the
  moment the simultaneous drop is detected). If ONE player comes back inside that minute, the other
  gets the ordinary 10 s ladder. If NEITHER comes back, the normal dropout outcome applies: the seat
  that was on the clock times out and loses (`timeout`) — deterministic, no new rule.
- The other player is told "Match over" the moment it ends, by the same ping every ending sends.

## What a player sees

1. **The bolt**, right of the menu key: one icon, no words. Outline = not possible now (they are away,
   busy, or have Blitz switched off). Filled = they are here; a tap asks **Blitz duel?** with the real
   seconds, and only **Send challenge** sends it. Breathing = the invite waits; a tap cancels it.
2. **The challenge** reaches the other player anywhere in the app, in the shared dark glass: a name, the
   terms, the rule about leaving, **Accept** and **Not now**, and a ring counting down 45 seconds. It
   waits for a drag, a Bloom or an animation to finish (10 seconds at most) and never opens in the
   tutorial.
3. **Accept:** both homes pulse once and the clock starts. The cockpit's LED stopwatch counts the turn
   for whoever is moving (YOU / OPP). A soft tick plays in your own last five seconds; screen readers
   hear the seconds left only at 10, 8, 6, 4 and 2.
4. **The end** offers **Back to** what you were doing (a computer game is kept exactly as it was) and,
   after a finished match, **Rematch**, which starts already in Blitz when both press it.

Limits: one open challenge per match; 2 minutes between tries after a "Not now"; 30 minutes after three
of them; 30 challenges an hour. The Settings switch for challenges makes you "Not available".

## Presence and requests

- The page says it is here on entry, on returning to the foreground, when its socket joins and every
  20 seconds. A hint goes only to the real opponent and carries no game data. Heartbeats are not
  broadcast.
- One player channel (Realtime) invalidates the inbox and status reads; polling is the fallback: every
  second while live or waiting, every 10 seconds otherwise, never while the page is hidden.

## Tuning (no code change)

Environment variables on a local server, or Edge Function secrets on Supabase (Dashboard → Edge
Functions → Secrets). Milliseconds unless noted.

| Setting | Default | What it does |
| --- | --- | --- |
| `LIVE_TURN_MS` | `30000` | The live turn length. **This is the one to tune.** (`LIVE_TURN_MS_DEFAULT` in `server/src/live/config.ts` is the one source of truth; every number the client shows comes from the server's `limitMs`.) |
| `LIVE_REPLAY_ALLOWANCE_MS` | `0` | Time to watch the previous turn before the clock runs (was 6000; owner 2026-10-15: every turn exactly the limit) |
| `LIVE_ENTRY_ALLOWANCE_MS` | `0` | Extra time for the current player when both go live (was 15000) |
| `LIVE_CHALLENGE_TTL_MS` | `45000` | How long a challenge waits for an answer |
| `LIVE_PRESENCE_STALE_MS` | `45000` | No heartbeat for this long = offline (and therefore "dropped") |
| `LIVE_RECONNECT_GRACE_MS` | `10000` | First drop: the turn clock is extended by this, then the turn is auto-played |
| `LIVE_RECONNECT_SHORT_MS` | `5000` | The absent player's NEXT turn: this much grace, then the match is lost |
| `LIVE_BOTH_OFFLINE_WINDOW_MS` | `3000` | Two presences going stale this close together = a simultaneous drop |
| `LIVE_BOTH_OFFLINE_HOLD_MS` | `60000` | How long a simultaneous drop holds the match before the normal outcome |
| `LIVE_NOT_NOW_COOLDOWN_MS` | `120000` | Wait after a "Not now" |
| `LIVE_DECLINE_LIMIT` (count) / `LIVE_DECLINE_WINDOW_MS` | `3` / `1800000` | Declines per match before the long wait |
| `LIVE_CHALLENGES_PER_PLAYER_PER_HOUR` (count) | `30` | Abuse cap |

The database keeps two unused sets of columns, `live_strikes_*` and `live_cooldown_*`, from the first
rules. Nothing reads or writes them.

## Where the code is

- Server: `server/src/live/`, migrations `0006_live_duels.sql` and `0008_live_reconnect.sql`.
- Page: `web/src/online/live/`, mounted by `web/src/app/online-boot.ts`. The stopwatch is
  `web/src/blitz/timer.ts`, shared with Blitz against the computer.
- The three animated dots of every waiting state are one module, `web/src/online/live/wait-dots.ts`.
  Do not add a second one.
- Tests: `server/tests/live-*.test.ts`, `web/tests/live-*.test.ts`; in the browser
  `web/e2e/live-duels.ts` (`npm run e2e:live`) and `web/e2e/live-reconnect.ts` (the ladder, two real
  browsers).
- Deploying: [DEPLOY-ONLINE.md](../DEPLOY-ONLINE.md). Server first, then the page.

How it got here (45, 60 and 21 second turns, a header clock, a ring round the home, losing on time) is in
[DECISIONS.md](../DECISIONS.md) and in git.
