# Face Down: does bluffing pay? (2026-12-26)

Owner: "Yeah face down sounds good let's try". **Nothing here is in the game.** Code: `src/sim/facedown.ts`; the rule is
pinned in `tests/sim/facedown.test.ts`. Before it: [`MODE-IDEAS.md`](MODE-IDEAS.md).

## The rule

- Every tile you place lies face down. You see your own numbers; the other player sees only whose land it is.
- A card landing on an enemy tile fights it: the higher number wins. If it is not higher, the attacker loses the card.
- A tile that has fought lies face up. Strengthening turns it down again.
- Everything else is FUTASAKU as it is: Draw, Grow, Bloom, Bomb, Blast, cuts, Surround, the score.

In a Bloom each card fights for its own tile; new tiles left unjoined wither.

## How it was tried

One bot (level 7's judgement, no look-ahead) plays every seat. It never uses a number it cannot see: it weighs the
unseen cards, how the tile was laid, and what the other player usually does. Two things vary:

- **How it lays tiles near the enemy:** honest (a high card), bluff (a low card that looks the same), or half and half.
- **Whom it expects to face:** someone honest, or someone who bluffs.

## Does bluffing pay? A little, and only against a player who trusts you

1,200 matches in each square, the same deals, against a player who mixes. Wins in 100:

| | The other player expects bluffs | The other player trusts you |
| --- | --- | --- |
| You bluff | 48.7 | **51.0** |
| You are honest | **53.2** | 48.2 |

No answer is best every time. Honest beats a suspicious player by 4.6 (95%: 1.5 to 7.8); bluffing beats a trusting one by 2.8
(−0.4 to 5.8, so not certain on its own). Together the circle is worth 7.4 (4.2 to 10.8): real, and small. The raise had none.

## What it does to a match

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

## What bots cannot say

Whether it is fun. These bots do not remember how this opponent has played, which is what a person would do. They
also cannot say whether people mind losing a card to a tile they could not read. A person has to play it.

## Verdict

Passes the test it was given, modestly. Worth a small playable version against bots on `/test` before anything online: online
the server must keep the numbers secret, which is a server change and needs the owner's go.
