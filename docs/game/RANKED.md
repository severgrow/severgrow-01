# Ranked (2026-12-27)

Owner: "plan how face down and ranked would be unlocked gradually", then "Yes, on test". **Built, on /test only**
(`RANKED_LIVE` in `web/src/test-route.ts`). The server's half runs on the one server both addresses share; a page
on futasaku.com never asks it for anything.

## In plain words

- One number: your **rank, 1 to 9**, the same numbers the tiles carry. No points shown, no league names.
- It opens after **5 finished online games**, so nobody's first game against a person counts.
- It needs an **account**: a guest could throw a bad record away and start again.
- The first 5 ranked games show no rank yet. Then you get one, and every game can move it.
- **One game at a time**, live, with the Blitz clock. Leaving is a loss.
- A new rank is safe from one bad game: you fall only when you are clearly under it.
- No seasons, no resets, no daily anything, no penalty for being away, and no Seeds at stake.

## Decisions, and why

| Question | Answer | Why |
| --- | --- | --- |
| Luck of the cards | One game counts, but only a little | The better of two neighbouring computer players wins 63-72% of single games, so skill shows. Best of three lifts 65% only to 72% and takes three times as long |
| The same cards twice, sides swapped? | No | The second game would be played knowing every card |
| Who starts | Drawn, as now | The first player wins 47%: close to even |
| Who you meet | Nearest rating; the search widens at 5, 12 and 25 seconds | With few players, a game soon is better than a perfect game never |
| Nobody there | After 30 seconds say so, keep looking, and offer Play online | Never a computer dressed up as a person |
| Two friends feeding each other wins | Only 2 rated games a day between the same two | Further games are played, not rated |

**Does it sort people correctly?** 200 simulated players, 30 games each: 95% end within one rank of their
true strength (`tests/ranked/rating.test.ts`).

## The order things open

New device → three games → **Practice, Play online** (level 3) → **Planet** (level 10) → **Face Down**
(level 20) → **Ranked** (5 finished online games). Details: docs/game/SHORT-COURSE.md.

Face Down stays outside ranked: it is played against the computer only today.

## How it is built

- **Rules:** `src/ranked/rating.ts`, pure. **Server:** `server/src/ranked/` (`service.ts` says what happens; `memory.ts`
  and `postgres.ts` keep it). **Page:** `web/src/ranked/` (`index.ts` the doorway, `search.ts` the looking, `window.ts`).
- **Database:** `server/migrations/0039_ranked.sql`. Three new tables and `matches.ranked` (false everywhere else).
- **The search** has its own table and its own lock, so Find Opponent is untouched. The page asks every 3 seconds; a
  search that has been quiet for 10 is not there any more. Two people pressing at once: one step at a time, one match.
- **The match** is an ordinary live duel, live from its first turn: same clock, same reconnecting, same autoplay, same
  result card, same Seeds as any online game. Nothing extra is paid and nothing is at stake.
- **The result** is counted once per match, the first time anybody asks after it ends (the card, the Ranked window,
  or that player's next search), so the code that finishes matches did not change. `ranked_results.match_id` is what
  makes it once.
- **Not counted:** a third game of the same two in one day, and a game whose loser never made a move (they were not
  there). The card says "Ranked: not counted".
- **The hidden number** never leaves the server; the page gets the rank and how many games are left.
- **Deleting an account** removes its rank, its search and its numbers in past results. The opponent keeps theirs.
- **Rematch** after a ranked game is an ordinary live game.

## Requests

| Request | Answer |
| --- | --- |
| `POST /v1/ranked/search` | `waiting` + how long, or `matched` + the match |
| `POST /v1/ranked/stop` | stopped, or the match that was made at that very moment |
| `GET /v1/ranked/me` | rank, ranked games, games until a rank, online games finished |
| `GET /v1/ranked/matches/<id>` | both ranks and, once it is over, what the game did |

## Checks

`tests/ranked/rating.test.ts`, `server/tests/ranked.test.ts`, `server/tests/ranked-postgres.integration.test.ts` (racing
searches and results on a real database), `web/tests/ranked-*.test.ts`, and `web/e2e/ranked.ts` (two real pages, both engines).

## Before it opens to everyone

It needs enough people online at the same time. With only a handful, Ranked is an empty room; the honest first
step is a small group of testers playing at an agreed hour. Not built yet: the rank in Profile.
