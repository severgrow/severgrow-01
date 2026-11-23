# Spores (experimental, futasaku.com/test only)

Source: the owner's brief (2026-11-23) and their answers the same day, built on Beta 0.86
(`futa0.5-online` at `7c4be692`). Numbers the brief left
open are marked *(default)*; they are tuning, not rules, and live in `SPORES_CONFIG`.
`docs/SPEC.md` is unchanged by this mode.

## Scope

- A solo roguelike deck-builder on the 37-hex board with 1-9 cards in 4 suits.
- Pure, deterministic engine in `src/spores/`; nothing else imports it.
- Hidden from normal players: PLAY → **Experimental** exists only on futasaku.com/test/ (or with
  `?experimental` on any address), so a promote never shows it at the root. It lists the poker duel
  and Spores. Test links open a mode directly: `?experimental=poker`, `?experimental=spores`.
- Both modes draw on the match's own board (`DefaultArtBoardView`: the default skin, number stones,
  ground, gold frames) and the game's card faces, without homes. Code: `web/src/experimental/`
  (wired into `main.ts` by a few lines); browser suite: `web/e2e/experimental.ts`.
- Rich soil is the board's gold frame; damp (≈) and rot (✕) are small marks on the hex.
- The run in progress is saved after every move (this browser only), so a reload continues it.

## Run

- 8 seasons, each with 3 challenges: small, big, boss.
- Targets *(default)*: season base 360, 600, 960, 1440, 2160, 3120, 4320, 6000; small = base,
  big = 1.5 × base, boss = 2 × base. (Raised 20% with the home and network, 2026-11-23: growing
  from home makes clusters, so hands score more; the auto-player's win rate stayed where it was.)
- Per challenge: 4 hands, 3 discards, hand size 8. The board starts empty, with 3-5 random
  terrain hexes.
- Reaching the target wins the challenge at once. Using the last hand without reaching it ends
  the run (a short summary). So does a board with no empty hex left (only possible against the
  shrinking-board boss).
- A win pays Seeds *(default)*: small 3, big 4, boss 5, plus 1 per hand left. Then the shop.
  These are the run's own Seeds, shown with the game's Seeds icon; they are never the account's
  Seeds and never leave the run. (Engine field: `spores`.)
- Winning the season-8 boss wins the run.

## Deck

- Starts as 36 cards (1-9 in 4 suits). It is the run's deck: upgrades, duplicates and
  destroyed cards last for the whole run.
- Each challenge shuffles the whole deck and draws 8. After a play or a discard, draw back up
  to 8 (fewer if the draw pile is empty).

## Home, network and Sever (owner, 2026-11-23: first batch of the Futasaku pass)

- Every challenge starts with **my home** on the match's own home hex (ring 2, `-2,2`), drawn
  with the game's home art. It is not a board hex, holds no terrain and is never a card.
- **Grow from the network:** every card played must join my home through my tiles, counting the
  other cards played in the same hand (`NOT_CONNECTED` otherwise), as a Grow does in a match.
- The home counts as a touching tile for connections, lines, Mycorrhiza's groups and Lone cap.
  It never adds a value, and Deep network counts played tiles only.
- **Sever:** after a hand (Rot, the bosses), any tile no longer joined to home withers and leaves
  the board. Its card stays in the deck (only a destroyed card leaves the run).
- The shrinking-board boss never removes the home's hex.
- A challenge with no hex left to grow on (only the shrinking board can do this) ends the run.

## Playing a hand

- Pick 1-5 cards from the hand and an empty hex for each that grows from the network. Played
  tiles stay on the board for the rest of the challenge.
- **Discard:** 1-5 cards go away for this challenge; draw back up to 8.
- **Hand type** from the played cards (a Twin counts as two cards of its number and suit):
  straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, pair,
  high card. A straight is 5 numbers in a row (1-5 up to 5-9), no wrap; a flush is 5 of one suit.
- **Score = (card values + hand bonus) × multiplier**, rounded down.

  | Hand | Bonus | Base multiplier |
  | --- | --- | --- |
  | High card | 0 | 1 |
  | Pair | 10 | 2 |
  | Two pair | 20 | 2 |
  | Three of a kind | 30 | 3 |
  | Straight | 30 | 4 |
  | Flush | 35 | 4 |
  | Full house | 40 | 4 |
  | Four of a kind | 60 | 7 |
  | Straight flush | 100 | 8 |

- **Card value**, in this order: its number + its permanent bonus (Decay) + Spore burst;
  Odd bloom doubles an odd number; +3 on rich soil; +5 if Glowing; ×2 on damp; ×3 with Lone cap
  if it touches no other tile. Every placed card adds its value (a Twin adds it once).
- **Multiplier** = hand base + 1 per connection + 2 per line + Even root + Deep network.
  - A connection is a pair of touching tiles where at least one was placed this hand (older
    tiles count).
  - A line is a straight run of 3 or more tiles along one of the 3 hex axes, as long as it goes,
    containing at least one tile placed this hand.
- Then Mycorrhiza (×2) and Fruiting (×2) multiply the total.

## Terrain (3-5 hexes per challenge, random)

- **Damp:** that card's value ×2. **Rich soil:** +3. **Rot:** the card is destroyed after
  scoring: its tile leaves the board and the card leaves the deck for the run.

## Mutations (5 slots, bought in the shop)

| Mutation | Effect |
| --- | --- |
| Mycorrhiza | ×2 if a played tile ends in a connected group of 5 or more tiles |
| Odd bloom | odd numbers count double (in the card value) |
| Even root | +2 multiplier per even card played |
| Spore burst | each played 9 gives +1 to every card played this hand that touches it |
| Decay | when a card is destroyed, every card numbered 1 gets +1 value for the run |
| Deep network | +1 multiplier per tile already on the board before this hand |
| Lone cap | a played card touching no other tile scores ×3 |
| Fruiting | the last hand of a challenge scores ×2 |

## Shop (after each won challenge)

- Offers: 2 random mutations (not owned), 2 card upgrades (each on a named random card),
  1 one-use item. Re-roll replaces all offers.
- Prices *(default)*: mutation 6, upgrade 4, item 3, re-roll 2 (+1 for each re-roll in the same
  shop). A bought offer is gone. With 5 mutations, more cannot be bought.
- **Upgrades:** Glowing (+5 value), Twin (counts as two cards of its number for hand types).
  A card has at most one of each.
- **Items:** Duplicate (a named card gets an exact copy in the deck, at once), Extra hand and
  Change terrain (kept, up to 2; used during a challenge: +1 hand now, or set one empty hex to
  damp, rich soil or plain).

## Bosses (one per season, random, shown before the boss challenge)

- **Evens score nothing:** even cards have value 0 (they still count for hand types and the board).
- **The board shrinks:** after each hand, the outer ring is removed with its tiles (radius 3, 2,
  1, then only the centre).
- **Your highest card is destroyed:** after each hand, the highest played card is destroyed
  (ties: the first placed).

## Tuning check

The engine's auto-player (greedy: the best 5-card pick placed in a row that grows from the
network) over 60 runs, as of 2026-11-23 with the home: 8 won, most runs end in seasons 5-8,
about 28 hands per run (before the home, with the old targets: 7 won). How long a person takes
was not measured.

## Engine notes

- Actions: `Play { cards: { id, hex }[] }`, `Discard { ids }`, `UseItem { index, hex?, terrain? }`,
  `Buy { offer }`, `Reroll`, `Leave`. Illegal actions throw `SporesError` with a code.
- The state holds its generator position, so a run is a seed plus a list of actions.
