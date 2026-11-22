# Screenshots

Phone size (390×844), made in code by `npx tsx web/e2e/shots.ts --dir=docs/screens`
from real game positions (needs `npm run web:build` first).

| File | What it shows |
| --- | --- |
| `palette-soil.jpg`, `palette-moss.jpg`, `palette-ink.jpg` | the same mid-game board in each palette (Draw step) |
| `piles-draw.jpg` | Draw step: both piles glow with "Tap to draw" / "Tap to take" |
| `piles-grow.jpg` | Grow step: the piles are dimmed and cannot be tapped |
| `veins-weak-links.jpg` | veins thick near the roots; "Bot's weak links" on, with "−4" badges and flickering fragile links |
| `gold-empty.jpg`, `gold-with-tile.jpg` | a gold hex with its weave and "2" badge, empty and under a tile |
| `mid-cut.jpg` | a frame in the middle of a big cut ("Cut off 5!") |
| `levels.jpg` | the level screen: numbers, nature icons, names, win counts |
| `menu.jpg` | the main menu |

## Poker duel (test copy only, docs/POKER.md)

Made by `npx tsx web/e2e/poker.ts --shots=docs/screens/poker` (needs `CHANNEL=test npm run web:build`).

| File | What it shows |
| --- | --- |
| `poker/grow.png` | a Grow on the flop: your tiles glow to be staked, or check |
| `poker/claim.png` | after a showdown win: matching hexes next to your tiles glow to be claimed |
| `poker/round-end.png` | a round's result, both hands shown, with Continue |
