# The next live release

Prepared 2027-01-01. **Nothing here has been promoted**: that waits for the owner's word. The steps are in
[`../RELEASE-FLOW.md`](../RELEASE-FLOW.md).

## What it is

The live game is `806edd83`. Everything since then is page work: **no server code, no database change, the server bundle
is byte for byte the same.** So it can go live, and back, on its own.

| | |
|---|---|
| Comes with the version | the one-lamp room, one win card (board beside the words on a wide screen), the big-screen table, lights that fit the card, the shorter wait before the win card, one skin for Planet and game, sorted hand, "Your move" on PLAY, how a duel ended under its score, and these fixes: a tap on the wrong pile, a lost Google trip, a double click in Practice, SIGN IN vanishing without a connection, Escape in Report a problem |
| Still only on `/test/` until its switch is turned (`web/src/switches.ts`) | `NEW_START_LIVE` (the staged first games and the shut doors), `BULB_LIVE` (the answering bulb and the two-key cockpit), `WIN_GLOBE_LIVE` (the win that lands on the planet), `BAND_LIVE` (the new music) |
| Stays hidden (owner, 2026-12-29) | `FACE_DOWN_LIVE`, `RANKED_LIVE`, the readable-moves trial |

The first four were approved for `/test/` only ("Test first", 2026-12-31). Opening one is one line and the owner's word.

## What was checked for it

- **Live players' phones.** The live build and this one answered at the same address in turn, on the same device: a new
  player in level 1, a player at level 7, and a player at level 24 with a practice match open. Each opened the new version,
  found the same game move for move, played on, and then opened the live version again and went on there too.
- **Two signed-in players on the whole real server**, on a throwaway local database, in both browser engines: sign in by
  email, join a friend by code, a whole match played by hand to the end, Seeds for both, "Your move", the Planet, five
  games and Ranked, and an account erased (its key refused, its name gone, the opponent's games kept).
  Only the sending of the email was pretended. Google's own sign-in page was not part of it.

## The way back

Before promoting, note the live commit. If anything is wrong: `npm run promote -- 806edd835a5d378ca04b428192d831f4b4ecf807`,
then run Publish from the `/test` branch. Saves go back with it (checked above).
