# The apps: FUTASAKU on Android and iOS

Started 2026-12-03 (owner: "we will start getting ready to release FUTASAKU on Android and iOS as
apps"). This is the one guide for it: what exists, how it is built, what the owner still has to do,
and what has never been checked on a real phone.

## In one paragraph

The app is **the same game**, not a second one. `npm run native:build` builds the live game
(`CHANNEL=futa05`) with one extra switch (`NATIVE_APP=1`) into `web/dist-native`; a native shell
([Capacitor](https://capacitorjs.com) 8) packs that folder into an Android app (`android/`) and an
iOS app (`ios/`). The game's files travel inside the app, so it starts without the network and the
stores do not see a bare website wrapper. Online play talks to the same server as futasaku.com.
The website build is unchanged: with the switch off, none of the app's code is in it.

## What is in the repository

| Piece | Where | Notes |
| --- | --- | --- |
| The switch and the app's few facts | `web/src/native/shell.ts` | Pure functions: app id, return link, public address. |
| The shell wired to the page | `web/src/native/mount.ts` | Launch picture, Android Back, sign-in return, sharing. Loaded only in an app build. |
| The app build | `scripts/native-build.mjs` (`npm run native:build`) | Refuses to finish if a website-only file is left in, or the shell's code is missing. |
| The shell's settings | `capacitor.config.json` | JSON on purpose: the tool cannot read a `.ts` config with this repository's TypeScript 7. |
| Android project | `android/` | Committed. `android/app/src/main/assets/public` (the copied game) is not. |
| iOS project | `ios/` | Committed. `ios/App/App/public` is not. Packages come through Swift Package Manager. |
| Icons and launch pictures | `scripts/build-native-icons.mjs` (`npm run native:icons`) | Drawn from `web/public/brand/hex-emblem.svg`. |
| Building both in GitHub | `.github/workflows/native-apps.yml` | Runs when the shell changes. Never publishes anything. |
| Store material | `docs/store/` | The Play Store's 512 icon; listing text is at the end of this file. |
| Tests | `web/tests/native-shell.test.ts`, `web/tests/native-config.test.ts`, `server/tests/cors-native-app.test.ts` | |

## What the app does differently from the website (and why)

Each line is a thing that would have been broken, or refused by a store, without it.

- **Server access.** The app's page is served from the phone, so its requests come from
  `https://localhost` (Android) and `capacitor://localhost` (iOS), not futasaku.com. The server now
  accepts those two (`server/src/cors.ts`, `NATIVE_APP_CORS_ORIGINS`) whatever `CORS_ORIGINS` is set
  to. **The app cannot go online until this server change is deployed** (it deploys by itself when
  this work reaches `futa0.5-online`).
- **Google sign-in.** Google refuses to sign in inside an app's web view. The app opens the sign-in
  in the phone's browser and comes back through its own link, `com.futasaku.app://signin`; the page
  then finishes sign-in with the same code it always used. Needs one Supabase setting (owner list, 4).
- **No Google key in the iOS app, for now.** Apple's rule 4.8: an app that offers Google sign-in must
  also offer Sign in with Apple. Until that is built, the iOS app signs in by **email code** (already
  switched on on the live server) or plays as a guest. Someone who used Google on the web and types
  the same address should reach the same account (Supabase joins identities that share a confirmed
  email; the server follows Supabase's user id) — **check this once on a real account**.
- **Invite links.** A link made in the app always points at `https://www.futasaku.com/#/join/CODE`.
  (Made from the app's own address it would open nothing for a friend.)
- **Sharing a result or a replay.** A web view cannot download a file, and Android's cannot share
  one, so the app hands the picture or video to the phone's own share sheet.
- **Android Back.** Closes whatever is open (the same as Escape); on the bare menu it puts the app
  away. Without this, Back did nothing or closed the game.
- **No "add to home screen" invitation, no service worker.** The app is already installed and
  carries its own files.
- **No "Open Beta", no tester guide.** The App Store does not accept an app that calls itself a beta
  (rule 2.2). The app's menu line reads **"Version 0.87 · Feedback"**; the website keeps "Open Beta".
- **Privacy and Terms links** open the public pages in the phone's browser.
- **iPhone only at first** (`TARGETED_DEVICE_FAMILY = 1`). Apple lets an app ADD iPad later but never
  remove it, and an iPad app needs its own screenshots and review. iPads can still run the iPhone app.

## Building

```sh
npm ci
VITE_DUEL_API_URL=… VITE_SUPABASE_URL=… VITE_SUPABASE_ANON_KEY=… npm run native:build
npx cap sync            # copies web/dist-native into android/ and ios/  (needs Node 22+)
cd android && ./gradlew assembleDebug        # android/app/build/outputs/apk/debug/app-debug.apk
npx cap open ios        # on a Mac: opens Xcode
```

The three values are the website's own public ones (GitHub → Settings → Variables). The game's
checks (`npm run check`) still run on Node 20; only the shell's tool needs Node 22.

Normally nobody builds by hand: the workflow **Build the apps (Android + iOS)** does it and leaves
the files under the run's **Artifacts**.

## What has been checked, and what has not

Checked on 2026-12-03, in a Linux container:

- the unit tests for everything above, and the full `npm run check`;
- the app build, and that the website build contains none of the app's code;
- the Android project compiles: `assembleDebug` made a 13.9 MB `app-debug.apk` whose own manifest
  says `com.futasaku.app`, version 0.87, name FUTASAKU, with the game's 500 files, the sign-in
  return link and the invite-link filter inside. It was built, not installed or opened;
- the file Google Play takes also builds (`bundleRelease`, a 12.4 MB `app-release.aab`), unsigned,
  because no upload key exists yet.

Checked the same day on GitHub (the first run of **Build the apps**, on the work's own branch):

- Android: the `.apk` and the unsigned `.aab` were built against the real game server;
- iOS: the project **compiles** on a Mac, for the iPhone simulator, without signing.

**Never checked — no phone, no Mac, no store account was available:**

- the app has **not been run on any phone or emulator**: launch picture, safe areas, sound, touch,
  the Planet's graphics, Back, sharing and the sign-in round trip are all untested on a device;
- the iOS app has never been built **for a real iPhone**: that build needs Apple signing, and the
  simulator build above proves only that the project compiles;
- the signing and TestFlight steps in the workflow have never run (they need the secrets below).

Treat the first builds as test builds. [`DEVICE-AND-QUALITY-CHECKS.md`](DEVICE-AND-QUALITY-CHECKS.md)
is the list to walk through with a phone in hand.

## The owner's list

In this order. Items 1 and 2 have waiting time, so start them first.

1. **Google Play developer account** — <https://play.google.com/console/signup>, 25 USD once.
   A *personal* account created after November 2023 must first run a **closed test with at least 12
   testers for 14 days** before Google allows a public release. An *organisation* account skips that
   but needs a D-U-N-S number. Decide which; the 14 days are the longest wait in this whole list.
2. **Apple Developer Program** — <https://developer.apple.com/programs/enroll/>, 99 USD a year.
   Approval takes from a day to a couple of weeks.
3. **Say "push"** so this work reaches `futa0.5-online`. That deploys the server change (the app
   cannot go online without it) and puts the build workflow where it can run.
4. **Supabase** → project FUTASAKU → Authentication → URL Configuration → Redirect URLs → **Add URL**:
   `com.futasaku.app://signin` → Save. (Without it, Google sign-in in the Android app ends on the
   website instead of returning to the app.)
5. **Google sign-in must be public.** Google Cloud console → OAuth consent screen → Audience: if it
   still says **Testing**, only listed test users can sign in, and a store reviewer is not one.
6. **Android upload key** (once; keep the file and its password somewhere safe — losing them means
   asking Google to reset the key). On a computer with Java:
   ```sh
   keytool -genkeypair -v -keystore futasaku-upload.jks -alias futasaku -keyalg RSA -keysize 2048 -validity 10000
   ```
   ```sh
   base64 -i futasaku-upload.jks | pbcopy
   ```
   Then GitHub → Settings → Secrets and variables → Actions → **Secrets**:
   `ANDROID_KEYSTORE_BASE64` (the pasted text), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`
   (`futasaku`), `ANDROID_KEY_PASSWORD`.
7. **Apple key for the workflow** (after 2): App Store Connect → Users and Access → Integrations →
   App Store Connect API → generate a key with the **App Manager** role. GitHub secrets:
   `APPLE_API_KEY_ID`, `APPLE_API_ISSUER_ID`, `APPLE_API_KEY_P8` (the whole text of the downloaded
   `.p8` file) and `APPLE_TEAM_ID` (developer.apple.com → Membership). Also create the app record:
   App Store Connect → Apps → **+** → bundle id `com.futasaku.app`.
8. **Try it on real phones.** Android: download `futasaku-android-try-on-a-phone` from the workflow
   run and install the `.apk`. iPhone: the build appears in TestFlight after the workflow's iOS job.
9. **Store pages.** Both stores need: screenshots taken on a phone, the texts below, the privacy
   address `https://www.futasaku.com/privacy/`, a support address (`info@futasaku.com`), and the
   questionnaires answered (prepared answers below). Upload the `.aab` to Google Play by hand
   (Testing → Closed testing → Create release).

**The app id `com.futasaku.app` is permanent once either store has it.** If another one is wanted,
say so before step 6: it is one line in four places and `web/tests/native-config.test.ts` keeps them
in step.

## Still to build (each needs something from the list above first)

| What | Why it waits | Blocks a release? |
| --- | --- | --- |
| **Sign in with Apple** | Needs the Apple account (a Services ID and key), then Supabase's Apple provider and a server route beside `/v1/auth/google`. | No: the iOS app signs in by email until then. Yes, before the Google key may appear on iOS. |
| **Invite links open the app** | Android needs the site to publish `/.well-known/assetlinks.json` with the signing fingerprint (Play Console → App integrity); iOS needs `apple-app-site-association` with the Team ID and the Associated Domains capability. The Android side of the app is already prepared. | No: until then a link opens the website, which works. |
| **Notifications** ("your turn") | The web version's are not live either (`feat/match-notifications`). The apps need Firebase (Android) and an Apple push key (iOS). | No. |
| **iPad layout as a real iPad app** | Owner decision; needs iPad screenshots. | No. |
| **Store upload from the workflow for Android** | Needs a Google Play service account. Uploading the `.aab` by hand works. | No. |

## Things a reviewer or a store form will ask (prepared answers)

Facts taken from the code on 2026-12-03. The owner signs the forms; correct anything that is no
longer true.

- **Price / purchases / ads:** free; no purchases of any kind; no ads. Seeds cannot be bought
  (`web/src/terms.ts`).
- **Account needed?** No. The game plays as a guest; a reviewer needs no login. An account is optional.
- **Account deletion:** in the app, Settings → "Delete my account". Google Play also asks for a web
  address that explains deletion: the privacy page says how; a dedicated page may be asked for.
- **Chat and names (user-generated content):** there is a word filter, a rate limit, "Report
  message", "Block chat with opponent", an admin page that can silence a player, a switch that turns
  global chat off, published rules (Terms) and a contact address. That is the list Apple's rule 1.2
  and Google's policy ask for.
- **Age:** the Terms say 13 and over for online play, chat and accounts. Answer the age-rating
  questions with "users can communicate" = yes. Do not tick "designed for children".
- **Data collected** (Google "Data safety", Apple "App Privacy"). Nothing is sold; nothing is used
  for advertising or tracking; everything travels encrypted.
  - Email address — only when signing in; used for the account.
  - Name and Google profile — only with Google sign-in (Android).
  - User id, display name, matches, Seeds, tiles — game function.
  - Chat messages (kept 90 days) and problem reports — game function, moderation, support.
  - Usage (days opened, milestones) — own analytics; the player can switch it off.
  - Crash and problem reports with device model and screen size — diagnostics.
  - **Country**, read from the network address and shown as a flag on the profile. Declare it as
    approximate location. **The privacy policy does not mention it yet** (`PRIVACY` in
    `src/strings.ts`): add a line before submitting, because the forms and the policy must agree.
- **Encryption question (Apple):** the app only uses ordinary HTTPS; `ITSAppUsesNonExemptEncryption`
  is already set to "no" in `ios/App/App/Info.plist`.
- **EU trader status:** both stores ask whether the publisher is a trader under the EU's Digital
  Services Act; a trader's address and phone number are shown on the store page.

### Listing text (draft, from the game's own words)

- **Name:** FUTASAKU
- **Short description (Google, 80 characters):** A strategy card game for two. One board. Only one
  keeps growing.
- **Full description:** FUTASAKU is a minimalist hex strategy game. Grow a connected network, cut
  your opponent's links, and protect your home. Learn it in the campaign, practise against the
  computer, then duel friends and strangers online, turn by turn or in 30-second Blitz. Claim tiles
  on the shared Planet, watch your replays, and share them. Free, no ads, no purchases.
- **Category:** Games → Board or Strategy.

## Rules for whoever works on this next

- Never change the app id, `https://localhost` or `capacitor://localhost`: players' saved games live
  under them, and the server's allow-list names them.
- After adding or updating a `@capacitor/*` package run `npx cap sync` and commit what it changes in
  `android/` and `ios/` (`web/tests/native-config.test.ts` notices when the iOS side was forgotten).
  Keep the versions pinned exactly.
- App-only behaviour goes behind `IS_NATIVE` and into `web/src/native/`; plugins are loaded with
  `import()` inside `native/mount.ts` only, so the website never ships them.
- A sign-in change must keep `web/tests/accounts-standalone.test.ts` green: the browser flow is
  untouched, the app only swaps where the provider returns to.
- Nothing here is promoted or published by pushing. Store releases are the owner's call.
