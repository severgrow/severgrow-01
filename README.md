# FUTASAKU

![FUTASAKU](web/public/og.jpg)

A quiet, sharp strategy game on hexagons. Every turn: Draw, Grow, Throw. Grow a connected network, cut
the tiles that hold your opponent's together, and win on points or by surrounding their home. Two players or
one against the computer, 100 levels, online games, and a shared Planet the winners settle.

**Play: [futasaku.com](https://futasaku.com/)** · next version: [futasaku.com/test/](https://futasaku.com/test/)

Everything follows from one deterministic engine: the page, the bots, the server, replays and the clip maker
all run the same rules, so a game can be replayed move by move anywhere.

## The repository

| Folder | What is in it |
| --- | --- |
| [`src/`](src) | Pure TypeScript with no browser in it: the engine, bots, levels, music, clip planning |
| [`web/`](web) | The game in the browser: no framework, no runtime dependency |
| [`server/`](server), [`supabase/`](supabase) | The online game: API, database migrations, the deployed function |
| [`admin/`](admin) | The owner's dashboard |
| [`apps/`](apps) | The iPhone and Android shells |
| [`art/`](art) | Masters of pictures and sounds; the game carries only what it shows |
| [`tests/`](tests), `web/tests/`, `server/tests/`, `web/e2e/` | Unit tests; the last folder is whole games in real browsers |
| [`scripts/`](scripts) | Building, publishing, and making art and sound |
| [`docs/`](docs/README.md) | Every document, grouped |

**[AGENTS.md](AGENTS.md)** holds the working rules for every person and tool. Read it before changing anything;
then [Architecture](docs/ARCHITECTURE.md) for where code goes, and the [rules](docs/SPEC.md).

## Run it

Node 22.12 or newer.

```sh
npm ci
CHANNEL=futa04 npm run web:dev
```

That is the whole offline game. The online build (`CHANNEL=futa05`) also needs its three `VITE_*` addresses:
[Online](docs/ONLINE.md) shows how to run a server beside it.

```sh
npm run check
```

runs the type checks and all unit tests (about ten minutes). Browser suites run one at a time:
`node --import tsx web/e2e/<suite>.ts`; [the list](docs/RELEASE-FLOW.md) says which ones guard a release.

## Ship it

A push to `futa0.5-online` reaches `/test/` once every check has passed. The live game moves only when the
owner says "promote". [Release flow](docs/RELEASE-FLOW.md) has the steps, the checks and the way back.
