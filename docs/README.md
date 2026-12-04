# FUTASAKU docs: start here

Read [`../AGENTS.md`](../AGENTS.md) first (the working rules), then the doc for the area you touch.
Older notes (handoffs, version passes, QA dumps) were retired in 0.9 to keep this folder current.
They are all in git history: `git show 515fbc6c:docs/history/<file>` (the last commit before 0.9).

## The game
| Doc | What it holds |
| --- | --- |
| [SPEC.md](SPEC.md) | The rules. Source of truth. |
| [ENGINE-UI-BOUNDARY.md](ENGINE-UI-BOUNDARY.md) | What the pure engine owns, what the page owns |
| [CAMPAIGN.md](CAMPAIGN.md), [CAMPAIGN-31-70.md](CAMPAIGN-31-70.md), [CAMPAIGN-71-100.md](CAMPAIGN-71-100.md) | The 100-level campaign |
| [LESSON-SCRIPTS.md](LESSON-SCRIPTS.md), [TUTORIAL-PLAN.md](TUTORIAL-PLAN.md) | Lessons 1-10 (read by tests) |
| [LADDER.md](LADDER.md), [BOT-TACTICS.md](BOT-TACTICS.md) | Bots and their levels |
| [MISTAKES.md](MISTAKES.md) | The undo nudge |
| [SKINS.md](SKINS.md), [SKINS-SALES-TERMS-DRAFT.md](SKINS-SALES-TERMS-DRAFT.md) | The eight picture sets, who owns what, selling them |

## Look and feel
| Doc | What it holds |
| --- | --- |
| [VISUAL-CONVENTIONS.md](VISUAL-CONVENTIONS.md) | Read before changing any game UI |
| [INTERFACE-MOTION.md](INTERFACE-MOTION.md) | Motion timings (read by tests) |
| [UX.md](UX.md), [ART.md](ART.md), [BRAND.md](BRAND.md), [DISPLAY-GLOW.md](DISPLAY-GLOW.md), [CARD-SKIN-PERSPECTIVE.md](CARD-SKIN-PERSPECTIVE.md) | Art direction, brand pack, details |
| [audio/](audio/) | Sound audit and sound board |

## Code and builds
| Doc | What it holds |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Where things live and the patterns to copy |
| [FOUNDATION-0.9.md](FOUNDATION-0.9.md) | The 0.9 foundation pass: what changed, measurements, the way back |
| [APPS.md](APPS.md) | The iPhone and Android apps: the plan and what is ready |
| [RELEASE-FLOW.md](RELEASE-FLOW.md), [RELEASES.md](RELEASES.md) | Push to /test, promote to live |
| [PERFORMANCE-RELIABILITY-2026-11.md](PERFORMANCE-RELIABILITY-2026-11.md) | Binding performance rules and measurements |
| [LOAD-PERFORMANCE.md](LOAD-PERFORMANCE.md), [PERF-COLDSTART.md](PERF-COLDSTART.md), [PERF-THERMAL.md](PERF-THERMAL.md), [STARTUP-GROUND.md](STARTUP-GROUND.md) | Earlier performance passes |
| [DEVICE-AND-QUALITY-CHECKS.md](DEVICE-AND-QUALITY-CHECKS.md) | Checks still owed on real devices |
| [LAB.md](LAB.md), [ART-LAB.md](ART-LAB.md), [CONTENT-STUDIO.md](CONTENT-STUDIO.md), [CLIP-STUDIO.md](CLIP-STUDIO.md) | Tools: the lab, the art lab, video makers |

## Online, server and accounts
| Doc | What it holds |
| --- | --- |
| [ONLINE.md](ONLINE.md) | Online duels: start here |
| [BACKEND.md](BACKEND.md), [SERVER-CORE.md](SERVER-CORE.md), [NETWORK-CONTRACT.md](NETWORK-CONTRACT.md) | The server and its contract |
| [DEPLOY-ONLINE.md](DEPLOY-ONLINE.md), [DATABASE-VERIFICATION.md](DATABASE-VERIFICATION.md), [ops/](ops/) | Deploying the server and migrations |
| [ACCOUNTS.md](ACCOUNTS.md), [EMAIL-ACCOUNTS.md](EMAIL-ACCOUNTS.md) | Sign-in |
| [ADMIN.md](ADMIN.md) | The admin dashboard |
| [LIVE.md](LIVE.md), [FIND-OPPONENT.md](FIND-OPPONENT.md), [INVITE-FLOW.md](INVITE-FLOW.md), [MATCH-CHAT.md](MATCH-CHAT.md) | Blitz, matchmaking, invites, chat |
| [WORLD-MAP.md](WORLD-MAP.md), [PLANET.md](PLANET.md), [LIVING-TERRITORY-MENU.md](LIVING-TERRITORY-MENU.md), [TERRITORY-CHALLENGES.md](TERRITORY-CHALLENGES.md), [TERRITORY-MARKERS.md](TERRITORY-MARKERS.md) | Seeds, the planet, Territory |
| [ONLINE-PLAN.md](ONLINE-PLAN.md), [ONLINE-POLISH.md](ONLINE-POLISH.md), [ONLINE-SIMULATION.md](ONLINE-SIMULATION.md), [ONLINE-SMOOTHNESS.md](ONLINE-SMOOTHNESS.md), [ONLINE-SOAK-200.md](ONLINE-SOAK-200.md), [ONLINE-DEVICE-MATRIX.md](ONLINE-DEVICE-MATRIX.md), [ONLINE-BUILD-GUARDS.md](ONLINE-BUILD-GUARDS.md) | How online play was built and measured |
| [BLAST-PLANET-INPUT-POLISH.md](BLAST-PLANET-INPUT-POLISH.md) | Blast and Planet input details |

## Experiments and business
| Doc | What it holds |
| --- | --- |
| [POKER.md](POKER.md), [SPORES.md](SPORES.md) | Experiments (/test only, never promoted by default) |
| [BETA.md](BETA.md), [PLAYTEST.md](PLAYTEST.md), [WAITLIST.md](WAITLIST.md), [SHARE-READINESS.md](SHARE-READINESS.md) | Testers and sharing |
| [CUSTOM-DOMAIN.md](CUSTOM-DOMAIN.md), [REPO-PRIVATE.md](REPO-PRIVATE.md) | Domain and repository settings |
