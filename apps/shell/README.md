# FUTASAKU for iPhone and Android

The store apps: the live web game inside a Capacitor 9.2.0 shell (docs/APPS.md says why and what
differs). App id `com.futasaku.app`, name **FUTASAKU**, version = the game's (`package.json`).

| Folder | What it is |
| --- | --- |
| `android/` | Android Studio project (Gradle). Builds on Linux. |
| `ios/` | Xcode project (Swift Package Manager, no CocoaPods). Needs a Mac. |
| `www/` | The game copy, made by `npm run app:build` at the repository root. Git-ignored. |
| `scripts/native-art.py` | Remakes the app icons and launch screens from the HEX emblem. |

The music plugin (`../futasaku-audio`, "is the phone already playing the player's own music?") and
Capacitor's Haptics plugin (`@capacitor/haptics` 9.0.0) are installed in both projects.

## Make a build

1. At the repository root, build the game copy with the website's three public online values (the
   GitHub Actions variables of the same names):

   ```bash
   VITE_DUEL_API_URL=https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel VITE_SUPABASE_URL=https://wbfrbeedlvjercrukngn.supabase.co VITE_SUPABASE_ANON_KEY=<the anon key> npm run app:build
   ```

   **A test app with the juice pass** (docs/JUICE-PLUS.md; the website has it on /test only, and an
   app has no /test address): add `VITE_JUICE_PLUS=1` in front of the same command. Among other
   things it makes every buzz the phone's own haptic tap (Capacitor's Haptics plugin, installed in
   both projects). Never upload a build made with it to the stores until the owner makes the pass live.

2. Copy it into both projects (Node 24, which the Capacitor CLI needs):

   ```bash
   cd apps/shell && npm ci && npx cap sync
   ```

   On iOS, `cap sync` points the music plugin's `apps/futasaku-audio/Package.swift` at the local
   Capacitor copy. That edit is for the local build only: don't commit it.

3. **Android:** `npm run android:debug` (a test APK in `android/app/build/outputs/apk/debug/`), or open
   `android/` in Android Studio. For Google Play: `npm run android:release` makes the `.aab` in
   `android/app/build/outputs/bundle/release/`, signed with your upload key (below).

4. **iPhone (on a Mac with Xcode):** `npx cap open ios`, choose the team (the Apple Developer account)
   under Signing & Capabilities, then Product, Archive, and upload to App Store Connect / TestFlight.

## Signing for Google Play (once)

Google Play holds the key that finally signs the app for phones ("Play App Signing", on by default).
You sign each upload with your own **upload key**. If it is ever lost, Play support can reset it, but
keep it safe anyway, and never put it in the repository (git ignores the files below).

1. Make the key, once. Any computer with Java or Android Studio has `keytool`:
   ```bash
   keytool -genkeypair -v -keystore futasaku-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```
   It asks for a password and a name. Keep the `.jks` file and the password together somewhere safe
   (a password manager), outside this repository.
2. Tell the build where it is: create `apps/shell/android/keystore.properties` with
   ```
   storeFile=/full/path/to/futasaku-upload.jks
   storePassword=YOUR_PASSWORD
   keyAlias=upload
   keyPassword=YOUR_PASSWORD
   ```
   (A build machine can set `FUTASAKU_UPLOAD_STORE_FILE`, `FUTASAKU_UPLOAD_STORE_PASSWORD`,
   `FUTASAKU_UPLOAD_KEY_ALIAS` and `FUTASAKU_UPLOAD_KEY_PASSWORD` instead.)
3. `npm run android:release`. Upload the `.aab` in Play Console. Without step 2 the build still
   works, but the `.aab` is unsigned and Play refuses it.

Every upload needs a higher `versionCode` (`android/app/build.gradle`): it follows the version,
major x 10000 + minor x 100 + patch, so 1.0.0 is 10000 and 1.0.1 is 10001.
`web/tests/app-shell.test.ts` keeps the two in step.

## Before the apps can talk to the server

The server only answers pages from addresses it knows. The Supabase secret `CORS_ORIGINS` must list
the apps' own addresses next to the website's: `capacitor://localhost` (iPhone) and
`https://localhost` (Android). Without them the apps play offline but cannot go online.

## Checked so far

GitHub opens the Android app on an Android 15 emulator, the test build and the store build, whenever
the app projects or `web/src/platform/` change (`.github/workflows/apps.yml`): it starts, keeps clear of
the status bar, Settings and Back behave, Share opens the phone's share sheet with a picture, a lesson
survives turning the phone and going to the background. The iPhone app is compiled and opened on a
Simulator when `ios/` changes (`apps-ios.yml`). Neither has been on a real phone yet.

`npx cap sync` needs Node 24. The iPhone project leaves out the Share and Filesystem plugins on purpose
(`ios.includePlugins` in `capacitor.config.json`): its WebView shares by itself.
