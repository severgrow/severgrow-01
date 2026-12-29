# Face Down

Owner, 2026-12-25: "Yeah face down sounds good let's try", then "Yeah build it nicely so it's close to what it'd be in game
finally". **Playable against the computer on `/test` only** (`FACE_DOWN_LIVE` in `web/src/test-route.ts`). Before it:
[`MODE-IDEAS.md`](../history/MODE-IDEAS.md).

## The rule

- Every tile you place lies face down. You see your own numbers; the other player sees only whose land it is.
- A card landing on an enemy tile fights it: the higher number wins. If it is not higher, the attacker loses the card.
- A tile that has fought lies face up. Strengthening turns it down again.
- Everything else is FUTASAKU as it is: Draw, Grow, Bloom, Bomb, Blast, cuts, Surround, the score.

In a Bloom each card fights for its own tile, nearest your home first. **A lost fight stops the Bloom there** (owner,
2026-12-27): the cards that would have grown through that tile never land, start no fight and stay in your hand.

A tile of theirs taken by a Bomb is never turned up. When the match ends every tile is.

## On the page

- **PLAY → Face Down.** The first press shows four short rules; afterwards they are under the menu's Rules. An unfinished
  match comes back with the same key. No Practice streak, no Seeds, no undo once a tile has been turned up.
- **A fight:** the attacking stone waits beside the tile, the other stone turns over, both are read, then one of them wins.
  The dot display says `7>4` or `4<5`. About a second; a Bloom's later fights are quicker; Reduce motion only shows the numbers.
- **A Bloom through a face-down tile:** while it is being planned, the tiles that grow only if that fight is won are fainter.
  If the fight is lost, the cards that stay in the hand give a small lift.
- **The result** says how the fights went: `Face Down match · 5 of 8 fights won`.
- **My own face-down tiles** show their number on a shaded stone; theirs show the back of a stone, the same for every number.
- **Nothing hidden is ever promised.** Tips, previews, the history, the spoken board and the match record speak only of what the
  player can see. `Session.state` is what the player may know; `Session.truth` is the whole match and never reaches the page's drawing.

| Part | Where |
| --- | --- |
| The rules (pure; the engine is untouched) | `src/facedown/` |
| The opponent (pure; answers from its own view only) | `src/bots/facedown.ts` |
| Which rules a match plays by | `web/src/logic/match-rules.ts` |
| The key, the start, the words | `web/src/face-down/index.ts`, `words.ts`, `steps.ts` |
| The fight, the last wave, the rules window (fetched with the first match) | `web/src/face-down/stage.ts`, `face-down.css` |
| The back of a stone | `scripts/build-stone-back.py` → `web/src/assets/futasaku-stone-back.webp` |
| Checks | `tests/facedown/`, `tests/bots/facedown.test.ts`, `web/tests/face-down-*.test.ts`, `web/e2e/face-down.ts` (and `-ios`) |

A link may name the first deal: `/test/?faceseed=123`.

## The opponent (160 matches each, 2026-12-27, with a Bloom stopping at a lost fight; ±8 in 100)

| | Wins in 100 |
| --- | --- |
| Looks one reply ahead, against the same without | 54 |
| At its best, against itself making a slip half the time | 58 |
| Mixes honest and bluffing tiles, against one that always bluffs / never does | 54 / 56 |
| Remembers how you laid the tiles it has seen, against one that does not | 51 |

All lean the right way; none alone is far outside chance. Remembering your habits makes no measurable difference between
bots; it is kept because it costs nothing and a person has stronger habits than a bot. It answers in about 0.1 s (0.5 s at worst).

Against itself: 20 turns, a Surround in 14 matches of 100, 7.8 fights a match, 67 of 100 won, one in five a true coin toss.

## Before it: does bluffing pay? How it was tried (2026-12-26)

One bot (level 7's judgement, no look-ahead) plays every seat. It never uses a number it cannot see: it weighs the
unseen cards, how the tile was laid, and what the other player usually does. Two things vary:

- **How it lays tiles near the enemy:** honest (a high card), bluff (a low card that looks the same), or half and half.
- **Whom it expects to face:** someone honest, or someone who bluffs.

### A little, and only against a player who trusts you

1,200 matches in each square, the same deals, against a player who mixes. Wins in 100:

| | The other player expects bluffs | The other player trusts you |
| --- | --- | --- |
| You bluff | 48.7 | **51.0** |
| You are honest | **53.2** | 48.2 |

No answer is best every time. Honest beats a suspicious player by 4.6 (95%: 1.5 to 7.8); bluffing beats a trusting one by 2.8
(−0.4 to 5.8, so not certain on its own). Together the circle is worth 7.4 (4.2 to 10.8): real, and small. The raise had none.

### What it does to a match

| | Face down | Open numbers, same bot |
| --- | --- | --- |
| Turns, typical | 20 | 20 |
| Ended by a Surround | 5% | 6–7% |
| Attacks on a hidden tile | 10.5 a match, 66% win | – |
| Turns where attacking or not is within a point | 4 a match | – |
| Careful player beats a sloppy one (400 matches) | 60 in 100 | 64 in 100 |

- Seeing every number is worth 57 wins in 100 (400 matches). The hiding matters, and does not decide the match alone.
- About one attack in six is close to a coin toss (40–60%); more than half are safe (over 80%).
- Not better than the open game: comebacks, lead changes, and how often a weak link is spared (about a third both ways).

### What bots cannot say

Whether it is fun. These bots do not remember how this opponent has played, which is what a person would do. They
also cannot say whether people mind losing a card to a tile they could not read. A person has to play it.

## Verdict

Passed the test it was given, modestly, so it was built. Online it needs a server that keeps the numbers secret: a server
change, and the owner's go.
