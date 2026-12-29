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
| The music steps aside for the player's own | `otherAudioPlaying()`, `web/src/music/other-audio.ts`, `apps/futasaku-audio/` | Web side done (2026-12-13): in a shell the game asks the phone whether it is already playing something, and its music waits while it is (docs/look/MUSIC-ENGINE.md). Native plugin written (2026-12-14) as a local Capacitor 9 plugin in `apps/futasaku-audio/`: the Android half compiles and passes its unit tests, the iPhone half is written but has never been compiled (needs a Mac), and neither has run on a phone. Until an app installs it the answer is "cannot know" and nothing changes. `web/tests/app-audio-plugin.test.ts` keeps the names in step. |
| Page code without Node | `web/tsconfig.browser.json` | Done: a stray `process`/`Buffer` in page code fails the type check, not the app. |
| Launch screens | `web/build/splash.ts`, `web/public/splash/` | Reusable as the app's launch images. |
| Account deletion, report and block in chat | Settings, chat | Already built. Both stores require these for apps with accounts and chat. |

## Where this stands (2026-12-14, official launch)

- **`apps/shell/`** is the Capacitor project for both apps (README there says how to build). App id
  `com.futasaku.app`, name FUTASAKU, version 1.0.0, Capacitor 9.2.0 pinned, the music plugin
  installed, icons and launch screens made from the HEX emblem.
- **Android** builds here (`assembleDebug`, SDK 37); it has not been opened on a phone or emulator yet.
- **iPhone**: the Xcode project is generated but never compiled (needs a Mac).
- **`npm run app:build`** makes the app's copy of the game: the live `futa05` build with the website's
  three public online values, without the website's marketing tools. No separate channel: what
  differs in an app is decided while it runs (`web/src/platform/platform.ts`).
- **Sign-in in the apps is the email code only** (`googleSignInAllowed()`); the website keeps Google.
- **No "add to Home Screen" invitation** inside an app.
- **Delete my account** really erases the player now, and guests have **Delete my data**; the page
  futasaku.com/delete-account explains both (Google Play asks for that page).
- Still the owner's: the two developer accounts, `CORS_ORIGINS` gaining `capacitor://localhost` and
  `https://localhost`, signing keys, store listings, and trying both apps on real phones.

## Steps (in order)

1. **Accounts (owner).** Apple Developer Program (about £79 a year) and Google Play Console (about
   £20 once). App name, bundle id `com.futasaku.app`.
2. **The app build.** Done 2026-12-14: `npm run app:build` and `apps/shell/` (see above). An app's
   WebView keeps its own storage, so no separate save prefix was needed.
3. **Sign-in.** Google blocks sign-in inside app WebViews. Two choices:
   - email code only inside the apps (simplest; it already works; Apple then needs no "Sign in with
     Apple"), or
   - Google and Apple sign-in through the system browser, returning to the app by a deep link
     (Apple requires "Sign in with Apple" whenever Google sign-in is offered in an iPhone app).
   Recommended: email code first, add the others later. Done 2026-12-14: email code only in the apps.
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
   and its rules are built and tested. The native part is written as a local Capacitor 9 plugin in
   `apps/futasaku-audio/` (2026-12-14; its README says how an app adds it). The Android half
   compiles against Capacitor 9.2.0, passes its 25 unit tests, and a throwaway Capacitor app built
   with it inside. The iPhone half has only been syntax-checked, never compiled against Apple's
   SDK. Nothing has been tried on a phone. On Android the plugin reads `isMusicActive()` at launch
   and on the way back from a real stop (not after a mere pause, nor a stop under 2 seconds) and
   answers from memory in between, so music started while the game stays on screen is noticed on
   the next return. On iPhone the event is also sent each time the app comes back to the front
   (the system's own notice may not reach a WebView app; only a phone can show).
8. **Builds.** Android builds on Linux CI. iPhone builds need a Mac: GitHub Actions' macOS runners
   (or a cloud Mac service) build, sign and upload to TestFlight.
9. **Store listing:** privacy labels (what PRIVACY already says), age rating 13+, screenshots (the
   Content Studio can make them), review notes explaining chat moderation.

## Where the apps stand (2026-12-24)

Built and opened automatically by GitHub on an Android 15 emulator and an iPhone Simulator. Found and
fixed on the way, all by the checks: Share and Save did nothing on Android (no share sheet in its page:
`web/src/platform/shell-share.ts`); "Save Image" would have closed the iPhone app (a missing sentence in
`Info.plist`); Android throwing the page away closed the app (`MainActivity.java` opens the game again); Back
did nothing in a lesson; a strip of the board's stones was missing (a brightness filter on each empty hex together
with the stones' hex clips; the hexes are lit by their colour now, and `stones.mjs` reads the stones off the screen).

Known and not settled: Android's log on the emulator says "tile memory limits exceeded, some content may not draw",
mostly while the screen is turned (48 and 85 times in the two passing runs). Nothing was seen missing. Look for it on
the first real phone. The emulator draws with `swangle_indirect`: its other software driver died as a lesson was turned.

Only the owner can do: the two developer accounts; a try on real phones; and the server secret
`CORS_ORIGINS`, which on 2026-12-24 did NOT yet list `capacitor://localhost` and `https://localhost`
(read-only check of the live server): until then the apps play offline but cannot go online. After the
accounts exist: signing, invite links that open the app (they need the Apple team id and the Play signing
fingerprint), and the store pages (`docs/publish/STORE-LISTING.md`).

## Updates

The game's files ship inside the app, so a change reaches app players when a new app version is
approved (usually a day). Apple and Google allow updating the web content without a store release
(a "live update"), as long as the app does not change what it is; that can be added later.

## Open decisions for the owner

- Email-code-only sign-in in the apps at first? (Recommended.)
- Skins in the apps at the same £5.99, through Apple and Google payments.
- App name on the stores: "FUTASAKU" or "Futasaku: hex strategy".
