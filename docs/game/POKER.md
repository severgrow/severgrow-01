# Poker duel (experimental, futasaku.com/test only)

Source: the owner's doc "Futasaku Poker — Experimental Rules" (2026-11-22), with the owner's
answers to the open questions (same day). Built on Beta 0.86 (`futa0.5-online` at `7c4be692`). This file is the source of truth
for the poker mode; `docs/SPEC.md` (the main game) is unchanged by it.

## Scope

- A separate engine in `src/poker/` (pure and deterministic, like `src/engine/`) and bots in
  `src/poker/bots.ts`. Nothing in the main engine imports it, so it can be removed in one go.
- Hidden from normal players: PLAY → **Experimental** exists only on futasaku.com/test/ (or with
  `?experimental` on any address), so a promote never shows it at the root. It lists the poker duel
  and Spores. Test links open a mode directly: `?experimental=poker`, `?experimental=spores`.
- Both modes draw on the match's own board (`DefaultArtBoardView`: the default skin, number stones,
  ground, gold frames) and the game's card faces, without homes. Code: `web/src/experimental/`
  (wired into `main.ts` by a few lines); browser suite: `web/e2e/experimental.ts`.
- You vs one bot. No online play, no visible seeds, no rewards, no stats, no money.
- The page picks a hidden random seed per duel; the engine shuffles from it (spec section 2).

## Setup

- **Deck:** 36 cards, numbers 1-9 in 4 suits. Shuffled fresh (from the seed) every round.
- **Board:** the 37-hex board (radius 3). Every hex shows a number 1-9. The 18 pairs of hexes
  mirrored through the centre each get one number; each number goes to exactly 2 pairs (so it
  appears 4 times), shuffled every duel. The centre gets one random number (its 5th copy).
- **Start:** one of the 6 corners is picked at random, plus one of its 2 rim neighbours. The
  player owns those 2 hexes; the bot owns their mirror images (the opposite corner). By the
  mirroring, both start with the same numbers.
- **First to act** in round 1 is random; it alternates each round.

## Rounds

A duel is 3 rounds. Each round:

1. **Deal:** 2 private cards each.
2. **Flop:** 3 shared cards face up, then a **Grow**.
3. **Turn:** a 4th shared card, then a Grow.
4. **River:** a 5th shared card, then a final Grow.
5. **Showdown:** each player's best 5 cards from their 2 + the 5 shared.

**Grow** (one stake, no raises):
- The first player **stakes** one of their unstaked tiles (worth its number) or **checks**.
- After a stake, the other player **matches** with any set of their unstaked tiles whose
  numbers add up to at least the stake, or **folds**. Matching with more is allowed and needs
  no answer. The Grow ends.
- After a check, the other player may stake (the first player must then match or fold) or check
  (the Grow ends).
- A player with no unstaked tiles can only check, and must fold to a stake they cannot match.
- Staked tiles stay on the board, marked at risk, until the round ends.

**Hand ranking**, highest first: straight flush, four of a kind, full house, flush, straight,
three of a kind, two pair, pair, high card. A straight is five numbers in a row, 1-2-3-4-5 up to
5-6-7-8-9, with no wrapping. Equal hand types are compared as in normal poker (the cards that
make the hand, then the kickers). Only exactly equal hands tie.

## End of a round

- **Fold:** the folder's staked tiles go to the other player; the other player's stakes stay
  theirs. Nobody claims.
- **Tie at showdown:** all stakes stay with their owners. Nobody claims.
- **Win at showdown:** the winner keeps their stakes and takes the loser's. Then the winner
  claims one empty hex per scoring card, with that card's number:

  | Hand | Scoring cards | Hexes claimed |
  | --- | --- | --- |
  | High card | the highest card | 1 |
  | Pair | the pair | 2 |
  | Two pair | both pairs | 4 |
  | Three of a kind | the three | 3 |
  | Straight, flush, full house, straight flush | all five | 5 |
  | Four of a kind | the four | 4 |

  Each claimed hex must touch a hex the winner owns, counting hexes claimed earlier in the same
  showdown (claims chain). The winner picks the card and the hex, in any order. A card with no
  legal hex claims nothing; claiming ends when no remaining card has a legal hex.

## Winning the duel

After 3 rounds: the higher total of numbers on owned hexes wins; if equal, more hexes wins; if
still equal, a draw.

## Bots

Easy, Medium and Hard (`src/poker/bots.ts`). The bot never sees the player's cards; its
randomness comes from a seeded generator passed in. The page waits a short, slightly random
moment before each bot move.

| Level | How it bets | How it claims |
| --- | --- | --- |
| Easy | Stakes its lowest tile with a pair or better; matches only two pair or better, so it folds to most stakes; never bluffs | A legal hex at random |
| Medium | Judges its hand against the shared cards; stakes on the river, a higher tile with a stronger hand; bluffs about 1 time in 10 | Highest numbers first |
| Hard | Simulates the unseen cards (24 deals per move), plays the rest of the round out for each move it could make (check, or a stake of its lowest, middle or highest tile; match or fold), and keeps the move that most often leaves it ahead in the duel. Bluffs and stake sizes come out of that search | Keeps its claims chaining, then high numbers, then hexes touching the player |

Why Hard searches: a showdown win claims about 12 points on average, a moved stake about 5, and
a fold costs only the folder's own stakes. Simple rules ("stake when strong") made the other
player fold and lost the claims; Hard won only about half its duels against Easy that way.

Measured over 600 bot duels each (seats alternate), as of 2026-11-22:

| Match-up | Wins | Losses | Draws |
| --- | --- | --- | --- |
| Hard vs Easy | 60% | 27% | 13% |
| Hard vs Medium | 61% | 30% | 9% |
| Medium vs Easy | 42% | 37% | 21% |
| Easy vs Easy | 18% | 15% | 67% |

## Engine notes

- Actions: `Stake { hex }`, `Check`, `Match { hexes }`, `Fold`, `Claim { card, hex }` (`card` is
  the index into the remaining scoring cards). Illegal actions throw `PokerError` with a code.
- `legalActions` lists every Stake, Check, Fold and Claim, and, when a match is possible, one
  Match: the cheapest (`cheapestMatch`: the smallest sum reaching the stake, then the fewest
  tiles). Any other set of unstaked own tiles reaching the stake is also legal; listing every
  set could run to millions.
