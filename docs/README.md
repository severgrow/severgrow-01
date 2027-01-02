# FUTASAKU docs

Read [`../AGENTS.md`](../AGENTS.md) first: the working rules. Then the doc for the area you touch.
`tests/docs.test.ts` keeps this index complete and every link alive.

## Start here
| Doc | What it holds |
| --- | --- |
| [SPEC.md](SPEC.md) | The rules of the game. Source of truth. |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Where the code lives and the patterns to copy |
| [VISUAL-CONVENTIONS.md](VISUAL-CONVENTIONS.md) | Read before changing any game UI |
| [PERFORMANCE-RELIABILITY-2026-11.md](PERFORMANCE-RELIABILITY-2026-11.md) | Binding: what must stay fast and quiet, with every measurement |
| [RELEASE-FLOW.md](RELEASE-FLOW.md) | Push to `/test/`, promote to live |
| [ONLINE.md](ONLINE.md) | Online duels: start here |
| [DEPLOY-ONLINE.md](DEPLOY-ONLINE.md) | Deploying the server and the database |
| [DECISIONS.md](DECISIONS.md) | What was decided, when and why |

## game/: how it plays
| Doc | What it holds |
| --- | --- |
| [SHORT-COURSE.md](game/SHORT-COURSE.md) | The three lesson games, and modes that open as you play |
| [FIRST-GAMES.md](game/FIRST-GAMES.md) | `/test/`: games 1-3 without words, quick hints in 4-10, small surprises, the planet after a win |
| [BULB.md](game/BULB.md) | The bulb: one tap, one answer, on the board; the two-key cockpit |
| [LESSON-SCRIPTS.md](game/LESSON-SCRIPTS.md) | Every lesson sentence (read by tests) |
| [CAMPAIGN.md](game/CAMPAIGN.md), [31-70](game/CAMPAIGN-31-70.md), [71-100](game/CAMPAIGN-71-100.md) | The 100 levels |
| [LADDER.md](game/LADDER.md), [BOT-TACTICS.md](game/BOT-TACTICS.md) | The bots and their strength |
| [FACE-DOWN.md](game/FACE-DOWN.md), [RANKED.md](game/RANKED.md) | Built, in the live build, hidden there |
| [POKER.md](game/POKER.md), [SPORES.md](game/SPORES.md) | Experiments: `/test/` only, never promoted by default |
| [SKINS.md](game/SKINS.md), [SKINS-SALES-TERMS-DRAFT.md](game/SKINS-SALES-TERMS-DRAFT.md) | The eight picture sets, who owns what, selling them |
| [MISTAKES.md](game/MISTAKES.md) | The undo nudge |
| [ENGINE-UI-BOUNDARY.md](game/ENGINE-UI-BOUNDARY.md) | What the pure engine owns, what the page owns |

## look/: how it looks, moves and sounds
| Doc | What it holds |
| --- | --- |
| [INTERFACE-MOTION.md](look/INTERFACE-MOTION.md) | Motion timings (read by tests) |
| [MOMENTS.md](look/MOMENTS.md), [JUICE-PLUS.md](look/JUICE-PLUS.md) | The big moments; the small answers to a touch |
| [DESKTOP-STEAM.md](look/DESKTOP-STEAM.md) | Mouse, keyboard and big screens |
| [PLAN-2027-01.md](look/PLAN-2027-01.md) | The pass of January 2027: the light, waits, one win card, small and big screens |
| [UX.md](look/UX.md), [ART.md](look/ART.md), [BRAND.md](look/BRAND.md) | Design rules, art direction, the brand pack ([files](look/brand/)) |
| [DISPLAY-GLOW.md](look/DISPLAY-GLOW.md), [CARD-SKIN-PERSPECTIVE.md](look/CARD-SKIN-PERSPECTIVE.md) | Details: the display's light, card pictures |
| [MUSIC-ENGINE.md](look/MUSIC-ENGINE.md) | The generative score |
| [SOUND-AUDIT-2026-12.md](look/audio/SOUND-AUDIT-2026-12.md), [SFX-HANDOVER.md](look/audio/SFX-HANDOVER.md) | The sound effects |

## online/: server, accounts, planet
| Doc | What it holds |
| --- | --- |
| [BACKEND.md](online/BACKEND.md), [SERVER-CORE.md](online/SERVER-CORE.md), [NETWORK-CONTRACT.md](online/NETWORK-CONTRACT.md) | The server and its contract |
| [DATABASE-VERIFICATION.md](online/DATABASE-VERIFICATION.md), [ops/](online/ops/) | Checking the database; one-off repairs |
| [ACCOUNTS.md](online/ACCOUNTS.md), [EMAIL-ACCOUNTS.md](online/EMAIL-ACCOUNTS.md) | Sign-in |
| [ADMIN.md](online/ADMIN.md) | The admin dashboard |
| [LIVE.md](online/LIVE.md), [FIND-OPPONENT.md](online/FIND-OPPONENT.md), [INVITE-FLOW.md](online/INVITE-FLOW.md), [MATCH-CHAT.md](online/MATCH-CHAT.md) | Blitz, matchmaking, invites, chat |
| [WORLD-MAP.md](online/WORLD-MAP.md), [PLANET.md](online/PLANET.md), [LIVING-TERRITORY-MENU.md](online/LIVING-TERRITORY-MENU.md), [TERRITORY-CHALLENGES.md](online/TERRITORY-CHALLENGES.md) | Seeds, the Planet, Territory |
| [INBOX.md](online/INBOX.md) | The inbox on the main menu, and writing to players from /admin |
| [YOUR-MOVE-PUSH.md](online/YOUR-MOVE-PUSH.md) | "Your move" alerts: built, switched off, waiting for keys |
| [ONLINE-BUILD-GUARDS.md](online/ONLINE-BUILD-GUARDS.md) | A build without its server address must fail |

## publish/: stores, domain, repository
| Doc | What it holds |
| --- | --- |
| [APPS.md](publish/APPS.md), [STORE-LISTING.md](publish/STORE-LISTING.md) | The iPhone and Android apps; what the stores ask for |
| [PAYING-FOR-SKINS.md](publish/PAYING-FOR-SKINS.md) | The ways to take payment for the sold skins, with fees; the owner chooses |
| [DEVICE-AND-QUALITY-CHECKS.md](publish/DEVICE-AND-QUALITY-CHECKS.md) | Checks still owed on real devices |
| [TEN-MINUTES-ON-A-PHONE.md](publish/TEN-MINUTES-ON-A-PHONE.md) | The short list for one iPhone and one Android phone |
| [NEXT-RELEASE.md](publish/NEXT-RELEASE.md) | What the next live release holds, what was checked for it, the way back |
| [WATCHING-NEWCOMERS.md](publish/WATCHING-NEWCOMERS.md) | How to watch five people play for the first time, and the record the game keeps on the phone |
| [CUSTOM-DOMAIN.md](publish/CUSTOM-DOMAIN.md), [REPO-PRIVATE.md](publish/REPO-PRIVATE.md) | Domain and repository settings |

## tools/: pages and makers that are not the game
| Doc | What it holds |
| --- | --- |
| [CONTENT-STUDIO.md](tools/CONTENT-STUDIO.md), [CLIP-STUDIO.md](tools/CLIP-STUDIO.md) | Video makers |
| [LAB.md](tools/LAB.md), [ART-LAB.md](tools/ART-LAB.md) | The lab and the art lab |

## history/: finished work, kept for its reasons and numbers
Not kept up to date. Ideas that were tested and dropped are here, so nobody builds them twice.

| Doc | What it holds |
| --- | --- |
| [PACT-HISTORY.md](history/PACT-HISTORY.md), [RAISE.md](history/RAISE.md), [BOARD-GOALS.md](history/BOARD-GOALS.md), [MODE-IDEAS.md](history/MODE-IDEAS.md), [TERRITORY-MARKERS.md](history/TERRITORY-MARKERS.md) | Ideas tested; most were dropped |
| [TUTORIAL-PLAN.md](history/TUTORIAL-PLAN.md) | The ten lessons before the three games |
| [FOUNDATION-0.9.md](history/FOUNDATION-0.9.md), [RELEASES.md](history/RELEASES.md), [WAITLIST.md](history/WAITLIST.md) | Earlier versions |
| [LOAD-PERFORMANCE.md](history/LOAD-PERFORMANCE.md), [PERF-COLDSTART.md](history/PERF-COLDSTART.md), [PERF-THERMAL.md](history/PERF-THERMAL.md), [STARTUP-GROUND.md](history/STARTUP-GROUND.md) | Earlier speed passes |
| [ONLINE-PLAN.md](history/ONLINE-PLAN.md), [ONLINE-POLISH.md](history/ONLINE-POLISH.md), [ONLINE-SIMULATION.md](history/ONLINE-SIMULATION.md), [ONLINE-SMOOTHNESS.md](history/ONLINE-SMOOTHNESS.md), [ONLINE-SOAK-200.md](history/ONLINE-SOAK-200.md), [ONLINE-DEVICE-MATRIX.md](history/ONLINE-DEVICE-MATRIX.md) | How online play was built and measured |
| [BLAST-PLANET-INPUT-POLISH.md](history/BLAST-PLANET-INPUT-POLISH.md), [BETA.md](history/BETA.md), [PLAYTEST.md](history/PLAYTEST.md), [SHARE-READINESS.md](history/SHARE-READINESS.md) | One pass each: input, testers, sharing |

Older notes still were retired in 0.9: `git show 515fbc6c:docs/history/<file>`. A doc named in a comment that is not
listed here is one of those.
