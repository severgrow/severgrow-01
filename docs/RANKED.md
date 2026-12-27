# Ranked: the plan (2026-12-27)

Owner: "plan how face down and ranked would be unlocked gradually". This is the plan. **Not live, and no
player can see it.** Built so far: the rating rules (`src/ranked/rating.ts`, tested) and the unlock rule
(`web/src/logic/unlocks.ts`). Everything below "Needs the owner's word" changes the live server and database.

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
| Nobody there | Say so, and offer Play online | Never a computer dressed up as a person |
| Two friends feeding each other wins | Only 2 rated games a day between the same two | Further games are played, not rated |

**Does it sort people correctly?** 200 simulated players, 30 games each: 95% end within one rank of their
true strength (`tests/ranked/rating.test.ts`).

## The order things open

New device → three games → **Practice, Play online** (level 3) → **Planet** (level 10) → **Face Down**
(level 20) → **Ranked** (5 finished online games). Details: docs/SHORT-COURSE.md.

Face Down stays outside ranked: it is played against the computer only today.

## Needs the owner's word

1. **Database** (additive; nothing existing changes):

   ```sql
   -- DRAFT. Not in server/migrations/, because everything there is applied to the live database.
   create table if not exists ranked_players (
     player_id uuid primary key references players(id) on delete cascade,
     rating int not null, games int not null, rank smallint check (rank between 1 and 9),
     updated_at bigint not null
   );
   create table if not exists ranked_results (
     match_id uuid primary key references matches(id) on delete cascade,
     day date not null, low_player uuid not null, high_player uuid not null,
     winner smallint check (winner in (0, 1)), rated boolean not null, created_at bigint not null
   );
   create index if not exists ranked_results_pair_idx on ranked_results (low_player, high_player, day);
   alter table matches add column if not exists ranked boolean not null default false;
   -- Row security on, every right taken from anon and authenticated, as for every other table.
   ```

2. **Server:** a ranked search beside Find Opponent (same locked step, `pickOpponent` in place of "oldest
   first"), and the rating written in the same transaction that finishes the match, once per match
   (`ranked_results.match_id` is the lock). An erased account's row goes with it.
3. **Page:** a RANKED key in PLAY, the search screen we have, the rank on the result card and in Profile.
4. **The repacked server file** (`supabase/functions/duel/bundle.ts`), which is already waiting for a yes.

Before it opens to everyone it also needs enough people online at the same time. With only a handful,
ranked is an empty room; the honest first step is a small group of testers.
