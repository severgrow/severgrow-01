# Clip Studio — the hidden "Spot the move" maker

A marketing tool, not a game mode. It finds real positions where one move clearly wins, rebuilds
them with the real engine, and films a 14-second vertical clip with the game's own board, cards, LED
lettering and recorded sounds.

It is **hidden and staging-only**: the page has no link in the game, and only the `/test/` channel
(`CHANNEL=futa05`) and the local experiment copy (`CHANNEL=futa-test`) build it. The live root and
the locked 0.4 line never contain its page or its puzzle data (`scripts/check-channel-assets.mjs`
fails if they do).

## The page

```
/test/clip/?p=p001          # the staging copy (futa05, once deployed)
/futa-test/clip/?p=p001     # a local futa-test build
```

Query flags:

| Flag | What it does |
| --- | --- |
| `?p=p001` | which puzzle (the 3-digit number also works) |
| `?autoplay=1` | starts without a tap (a tap still unlocks the sound) |
| `?loop=1` | starts again after the end card, for a long screen recording |
| `?record=1` | stops the clock; the exporter steps time with `window.__clip.seek(ms)` |
| `?sheet=1` | shows a small id/difficulty/level plate (the contact sheet) |

The 14-second timeline is one constant (`src/clip/timeline.ts`):

| Time | What happens |
| --- | --- |
| 0-2 s | the board is frozen; the LED reads "ONE MOVE WINS / THIS. SEE IT?" |
| 2-6 s | the answer's cards light up and the rest of the hand steps back |
| 6-7 s | the LED counts 3 · 2 · 1 |
| 7-12 s | the answer plays: cards fly to their hexes, the tiles land, a Bomb/Blast uses the replay's own strike curve, cuts fade |
| 12-14 s | the end card: the real wordmark, "Small board. Big decisions.", futasaku.com |

The content sits inside a safe area: it keeps clear of TikTok's right-hand buttons and the caption
band at the bottom.

## Find the puzzles

```sh
npx tsx scripts/clip-find.ts                 # 110 games, top 50
npx tsx scripts/clip-find.ts --games=200 --limit=50 --seed=12345
```

The finder plays Hard bots (levels 9 and 8) on mixed campaign boards and the classic board with the
real engine and deterministic seeds. At every Grow step for seat 0 it scores every legal move:

- points gained + the opponent's points lost;
- 0.6 per tile placed, 1.4 per captured tile;
- a win is decisive; losing one's own tiles is a small penalty.

It keeps only positions where the best move is at least 2.5 value ahead of the next **genuinely
different** move, the move reads on screen (Blast, Bloom, gold, cut, a big swing or a Strangle), and
the hand and board are readable. Two moves that produce the same board count once.

The chosen 50 are split into easy / medium / hard by how easily they read (the top third by gap,
hand size and number of distracting moves is easy). They are written as one small JSON per puzzle
plus `index.json` under `web/public/clip-puzzles/`. The live build deletes that folder.

A puzzle is only a seed, the exact actions that reached the position, and the answer:

```json
{
  "version": 1,
  "id": "p001",
  "difficulty": "easy",
  "level": 15,
  "seed": 2532482028,
  "actions": [ { "t": "Draw", "from": "deck" }, "..." ],
  "answer": { "t": "Bloom", "cards": [26, 45, 62], "hexes": ["..."] },
  "metrics": { "best": 54.8, "second": 5.8, "margin": 49, "hand": 5, "tiles": 11, "visual": ["bloom", "strangle"] }
}
```

`level: null` means the classic 37-hex board. Everything else is rebuilt by `newMatch` / the
campaign's own deal, so a puzzle can never drift from the rules.

## Export videos

The exporter needs `ffmpeg` with `libx264` and AAC. It looks for `CLIP_FFMPEG`, then `ffmpeg` on
`PATH`, then `~/.cache/futasaku-clip/ffmpeg`. It is not a game dependency.

```sh
CHANNEL=futa-test npm run web:build
npx tsx scripts/clip-export.ts                 # 5 example videos + the contact sheet
npx tsx scripts/clip-export.ts --all           # all 50
npx tsx scripts/clip-export.ts --ids=p003,p011 # chosen puzzles
```

Output (outside the repo, default `../severgrow-clip-output`):

```
videos/p001.mp4 … p005.mp4   1080x1920, 30 fps, AAC stereo, 14 s
contact-sheet.jpg            5 x 10 pictures of all 50 puzzles
sheets/                      the individual contact-sheet pictures
```

Each video is rendered headlessly frame by frame from the same page (`record=1`, `seek(ms)`) and
then encoded. The sound is mixed by ffmpeg from the SAME plan the page plays
(`window.__clip.plan().sounds`), using the game's own recorded takes from `web/public/audio/sfx/`.

## Tests

```sh
npx vitest run tests/clip
npx tsx web/e2e/clip-studio.ts     # after CHANNEL=futa-test npm run web:build
```

- Every saved puzzle rebuilds twice to the same position.
- Its answer is in `legalActions`, applies cleanly, and is still the top move with the saved margin.
- The timeline's five beats, the three countdown ticks, the 7-12 s answer and the strike-curve pin
  are checked.
- The browser suite walks the real page: 9:16 stage, hint cards, countdown canvas, spent cards,
  end card words and the real wordmark.

The unit tests read `web/public/clip-puzzles/`. If that folder is empty they fail: the puzzle set is
part of the tool.

## Boundaries

No engine, rules, bot or player-facing code changes. The clip page is a second Vite entry built only
on staging; `web/src/main.ts` never imports it. Videos, screenshots and contact sheets are never
committed — they are written outside the repo.
