# The live release of 2027-01-01

Owner: "double check everything again when done - if all good - promote to live .com"; asked which of the four features that
were on `/test/` only go with it: "All four on". The steps are in [`../RELEASE-FLOW.md`](../RELEASE-FLOW.md).

## What it is

The live game before it was `806edd83`. Everything since then is page work: **no server code, no database change, the server
bundle is byte for byte the same.** So it can go live, and back, on its own.

| | |
|---|---|
| New for everybody | the guided first games and the keys that open as you play (`NEW_START_LIVE`), the bulb that answers on the board (`BULB_LIVE`), the new music (`BAND_LIVE`) |
| Comes with the version | the one-lamp room, one win card (board beside the words on a wide screen), the big-screen table, lights that fit the card, the shorter wait before the win card, one skin for Planet and game, sorted hand, a cockpit with room for the Bloom, "Your move" on PLAY, how a duel ended under its score |
| Asked for on the day | lesson words in clear sight (above the cards, or above the cockpit on a computer) that breathe slowly; a display that drops an instruction the moment it is done; music without long gaps; the sorting key back; the board going straight to what the result card shows, and onto your own tiles when it shows the Planet; no "tilt to light the cards", no made-up green planet, no "?" key (the bulb answers) |
| Fixed | a tap on the wrong pile, a lost Google trip, a double click in Practice, SIGN IN vanishing without a connection, Escape in Report a problem |
| Stays hidden (owner, 2026-12-29) | `FACE_DOWN_LIVE`, `RANKED_LIVE`, the readable-moves trial, the Experimental modes |

**Nobody loses a key.** The version before opened Play online after level 3; this one opens it after level 10. A device that
already had it is asked once, on its first visit, and keeps it (`severgrow.unlocks.online.v1`).

## What was checked for it

- **Live players' phones.** The live build and this one answered at the same address in turn, on the same device: a new
  player in level 1, a player at level 7, and a player at level 24 with a practice match open. Each opened the new version,
  found the same game move for move, played on, and then opened the live version again and went on there too.
- **Two signed-in players on the whole real server**, on a throwaway local database, in both browser engines: sign in by
  email, join a friend by code, a whole match played by hand to the end, Seeds for both, "Your move", the Planet, five
  games and Ranked, and an account erased (its key refused, its name gone, the opponent's games kept).
  Only the sending of the email was pretended. Google's own sign-in page was not part of it.

## The way back

If anything is wrong: `npm run promote -- 806edd835a5d378ca04b428192d831f4b4ecf807`, then run Publish from the `/test`
branch. Saves go back with it (checked above).
