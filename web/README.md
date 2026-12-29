# The game in the browser

Plain TypeScript, SVG, CSS and a little WebGL around the engine in [`../src/engine`](../src/engine).

| Folder | What is in it |
| --- | --- |
| `src/main.ts`, `src/app/` | Starts the page and wires the screens; no feature code |
| `src/switches.ts` | What is live and what only `/test/` shows |
| `src/logic/` | Input, saves, settings, layout maths, motion values: no pictures |
| `src/ui/`, `src/player/` | The board, cards, effects, sound; the cockpit and its glass |
| `src/online/`, `src/accounts/` | Online games, the Planet, chat; signing in |
| `src/<feature>/` | One folder a feature, each with a `mountX(hooks)` |
| `tests/` | Unit tests |
| `e2e/` | Browser suites, in Chromium and in the iPhone's engine (`-ios`) |
| `clip/`, `content/`, `art/` | The owner's tools: clips, Content Studio, Art Lab |

How to add to it: [Architecture](../docs/ARCHITECTURE.md). How it must look:
[Visual conventions](../docs/VISUAL-CONVENTIONS.md). What must stay fast:
[Performance and reliability](../docs/PERFORMANCE-RELIABILITY-2026-11.md).
