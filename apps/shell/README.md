# FUTASAKU for iPhone and Android

The store apps: the live web game inside a Capacitor 9.2.0 shell (docs/APPS.md says why and what
differs). App id `com.futasaku.app`, name **FUTASAKU**, version = the game's (`package.json`).

| Folder | What it is |
| --- | --- |
| `android/` | Android Studio project (Gradle). Builds on Linux. |
| `ios/` | Xcode project (Swift Package Manager, no CocoaPods). Needs a Mac. |
| `www/` | The game copy, made by `npm run app:build` at the repository root. Git-ignored. |
| `scripts/native-art.py` | Remakes the app icons and launch screens from the HEX emblem. |

The music plugin (`../futasaku-audio`, "is the phone already playing the player's own music?") is
installed in both projects.

## Make a build

1. At the repository root, build the game copy with the website's three public online values (the
   GitHub Actions variables of the same names):

   ```bash
   VITE_DUEL_API_URL=https://wbfrbeedlvjercrukngn.supabase.co/functions/v1/duel VITE_SUPABASE_URL=https://wbfrbeedlvjercrukngn.supabase.co VITE_SUPABASE_ANON_KEY=<the anon key> npm run app:build
   ```

2. Copy it into both projects (Node 24, which the Capacitor CLI needs):

   ```bash
   cd apps/shell && npm ci && npx cap sync
   ```

   On iOS, `cap sync` points the music plugin's `apps/futasaku-audio/Package.swift` at the local
   Capacitor copy. That edit is for the local build only: don't commit it.

3. **Android:** `npm run android:debug` (a test APK in `android/app/build/outputs/apk/debug/`), or open
   `android/` in Android Studio. For Google Play: `npm run android:release` makes the `.aab`, signed with
   the upload key set up in Android Studio (Build, Generate Signed Bundle). Keep that key safe and out
   of the repository.

4. **iPhone (on a Mac with Xcode):** `npx cap open ios`, choose the team (the Apple Developer account)
   under Signing & Capabilities, then Product, Archive, and upload to App Store Connect / TestFlight.

## Before the apps can talk to the server

The server only answers pages from addresses it knows. The Supabase secret `CORS_ORIGINS` must list
the apps' own addresses next to the website's: `capacitor://localhost` (iPhone) and
`https://localhost` (Android). Without them the apps play offline but cannot go online.

## Checked so far (2026-12-14)

- Android: `assembleDebug` builds (compile/target SDK 37, min SDK 26); the APK carries the game, the
  music plugin and the name/version above. No emulator could run where it was built, so it has not
  been opened on a phone yet.
- The app copy of the game boots from its own files in a browser posing as the Android app: menu and
  planet draw, no errors, no offline worker, no Google button, no "add to Home Screen" invitation.
- iPhone: the Xcode project is generated but has never been compiled (needs a Mac).
