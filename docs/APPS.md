# The iPhone and Android apps

Owner, 2026-12-03: "See the backbone for iOS and android app." This is the plan, what 0.9 already
prepared, and what is still needed. Nothing here changes the website.

## The approach: one game, three wrappers

FUTASAKU stays ONE web game. The apps are thin native shells around the same build, made with
**Capacitor** (Ionic's open-source runtime: the game's files are bundled inside a native app and run
in the phone's own WebView). Why this and not a rewrite:

- the engine, bots, art and every screen are already web code with ~6,000 tests behind them;
- the game already works as a Home Screen app on iPhone (safe areas, audio unlock, touch gestures
  tuned on WebKit, offline cache), which is most of what an app needs;
- one codebase means a rule or art change reaches the website and both apps together.

Android could also ship as a Trusted Web Activity (the live site in a Chrome shell), but buying skins
inside a Play Store app needs Google's own payments either way, so Capacitor for both keeps one path.

## What 0.9 prepared

| Piece | Where | State |
| --- | --- | --- |
| One place where web and app differ | `web/src/platform/platform.ts` | Done: knows web / iOS / Android from the shell's own `Capacitor` global, with no dependency. |
| Invite and share links | `shareBase()` (used by `publicAppOrigin`) | Done: the website shares its own route; an app always shares `https://www.futasaku.com`. |
| Offline cache (service worker) | `serviceWorkerAllowed()` | Done (2026-12-13): the boot asks it before registering, so only the website over https gets a worker. An app shell never registers one, the Android shell's `https://localhost` included. |
| Server accepts the app | `server/src/config.ts` CORS parser | Done: `capacitor://localhost` is accepted when listed in `CORS_ORIGINS` (not by default). The Android shell uses an https origin, which already works the same way. |
| The music steps aside for the player's own | `otherAudioPlaying()`, `web/src/music/other-audio.ts` | Web side done (2026-12-13): in a shell the game asks the phone whether it is already playing something, and its music waits while it is (docs/MUSIC-ENGINE.md). Needs the small native plugin in step 7; without it the answer is "cannot know" and nothing changes. |
| Page code without Node | `web/tsconfig.browser.json` | Done: a stray `process`/`Buffer` in page code fails the type check, not the app. |
| Launch screens | `web/build/splash.ts`, `web/public/splash/` | Reusable as the app's launch images. |
| Account deletion, report and block in chat | Settings, chat | Already built. Both stores require these for apps with accounts and chat. |

## Where this stands (checked 2026-12-13)

There are **no app projects yet**: no `apps/` folder, no Xcode or Android Studio project, nothing
submitted to either store. Step 1 below (the two developer accounts) is the owner's and has not been
done, and every later step waits on it. What exists and is kept current is the web side of the
bridge (the table above, all covered by `web/tests/platform.test.ts`) and the **Home Screen app**
(the website installed from the browser's Share menu): its manifest, icons, 40 launch images
(every current iPhone size, 440x956 included) and offline worker ship with every release.

## Steps (in order)

1. **Accounts (owner).** Apple Developer Program (about £79 a year) and Google Play Console (about
   £20 once). App name, bundle id `com.futasaku.app`.
2. **`CHANNEL=app` build.** Same game, bundled files, no service worker, saves under their own prefix,
   links through `platform.ts`. Capacitor project in `apps/` (`ios/`, `android/`), versions pinned.
3. **Sign-in.** Google blocks sign-in inside app WebViews. Two choices:
   - email code only inside the apps (simplest; it already works; Apple then needs no "Sign in with
     Apple"), or
   - Google and Apple sign-in through the system browser, returning to the app by a deep link
     (Apple requires "Sign in with Apple" whenever Google sign-in is offered in an iPhone app).
   Recommended: email code first, add the others later.
4. **Deep links.** `apple-app-site-association` and `assetlinks.json` on futasaku.com, so an invite
   link opens the app when it is installed and the website when it is not.
5. **Buying skins in the apps.** Apple and Google require their own payment system for digital items
   bought inside an app in most countries (they take 15% from small developers). The server already
   records ownership per player (`player_skin_ownership`, source `purchase`), so the store receipt is
   checked on the server and writes the same row Paddle's web checkout will: a skin bought anywhere
   works everywhere. A service such as RevenueCat can handle both stores' receipts if we prefer not
   to write that part ourselves.
6. **Push notifications** for Blitz invitations and Territory challenges (APNs and Firebase). Today
   the page has to keep checking for invitations; a push wakes the app only when needed.
7. **Native touches:** haptics on Blast and Bomb, status bar colour, keep the screen awake during a
   match, Android back button closes sheets.
   **The player's own music** (owner, 2026-12-13): a plugin named `FutasakuAudio` with one method,
   `otherAudioPlaying()`, answering `{ playing: true | false }`, and a `futasaku:audio` event fired
   on `window` when the answer may have changed. iPhone: the answer is
   `AVAudioSession.sharedInstance().secondaryAudioShouldBeSilencedHint`, and the event follows
   `AVAudioSession.silenceSecondaryAudioHintNotification` (Apple's own rule for a game's
   soundtrack). Android: `AudioManager.isMusicActive()`, taken at launch and in `onResume` before
   the game's own sound restarts, because that call also counts the game's own sound. The page side
   and its rules are already built and tested; none of the native part exists or has been tried.
8. **Builds.** Android builds on Linux CI. iPhone builds need a Mac: GitHub Actions' macOS runners
   (or a cloud Mac service) build, sign and upload to TestFlight.
9. **Store listing:** privacy labels (what PRIVACY already says), age rating 13+, screenshots (the
   Content Studio can make them), review notes explaining chat moderation.

## Updates

The game's files ship inside the app, so a change reaches app players when a new app version is
approved (usually a day). Apple and Google allow updating the web content without a store release
(a "live update"), as long as the app does not change what it is; that can be added later.

## Open decisions for the owner

- Email-code-only sign-in in the apps at first? (Recommended.)
- Skins in the apps at the same £5.99, through Apple and Google payments.
- App name on the stores: "FUTASAKU" or "Futasaku: hex strategy".
