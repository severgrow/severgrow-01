# futasaku-audio

The small native part the iPhone and Android app shells need so FUTASAKU's music can step aside
while the phone is already playing the player's own music or podcast (docs/publish/APPS.md, step 7).

It is a local Capacitor plugin: a future Capacitor app project installs it from this folder. It is
not published anywhere, and the website does not use it.

## The contract (the page side is already built)

- Plugin name: `FutasakuAudio`.
- One method: `otherAudioPlaying()`, answering `{ playing: true }` or `{ playing: false }`.
- One event: `futasaku:audio`, fired on `window` when the answer may have changed. The page then
  asks again.
- A refusal, or no plugin at all, means "cannot know" to the page: nothing changes.

The page's half is `web/src/platform/platform.ts` and `web/src/music/other-audio.ts`.
`web/tests/app-audio-plugin.test.ts` reads the native files here and fails if a name drifts.

## What each phone is asked

**iPhone.** `AVAudioSession.sharedInstance().secondaryAudioShouldBeSilencedHint`, read fresh for
every question. It never counts the game's own sound. The event follows the system's
`silenceSecondaryAudioHintNotification`, and is also sent each time the app comes back to the front
(that covers Control Center, where music can be started without the page ever being hidden).

**Android.** `AudioManager.isMusicActive()`. That call also hears the game's own sound, so it is
only made when the game is known to be silent, and the answer is remembered in between:

1. once at launch, when the plugin loads (the page has not run yet);
2. once on the way back (`onResume`), but only after a real stop (`onStop`): a stop hides the page,
   a hidden page suspends its sound, and `onResume` runs before the page hears it is visible again;
3. never on a resume without a stop (a permission prompt, the share sheet): the page stayed visible
   and may be playing;
4. never after a stop shorter than 2 seconds: the game's last notes can still be counted;
5. a question from the page is always answered from memory.

The cost: music the player starts or stops while the game stays on screen (a headset button, the
notification shade) is noticed the next time they leave and come back. The rule lives in
`android/src/main/java/com/futasaku/audio/OtherAudio.java`.

## Adding it to a Capacitor app

Needs Capacitor 9 (built against 9.2.0) and Node 24 for Capacitor's command line. With the app
project in a sibling folder such as `apps/shell`:

```sh
npm install ../futasaku-audio
npx cap sync
```

That is all: no JavaScript import. Capacitor itself creates `Capacitor.Plugins.FutasakuAudio` for
every installed plugin, and that is what the page calls.

Two things to expect:

- The first `npx cap sync ios` rewrites two lines of `Package.swift` in this folder so the plugin
  uses the app's own copy of Capacitor. Capacitor 9 does this to every plugin. Commit the change.
- Android builds the plugin in place, so `android/build/` appears here. `.gitignore` keeps it and
  every other build product out of git.

## Checking it

Android, on any machine with a JDK 21, Gradle 9.8 and the Android SDK (`ANDROID_HOME`):

```sh
npm install                # in this folder: fetches @capacitor/android to compile against
cd android && gradle testDebugUnitTest assembleDebug lintDebug
```

iPhone, on a Mac with Xcode: `xcodebuild -scheme FutasakuAudio -destination generic/platform=iOS`,
or build the app that includes it.

The names: `npx vitest run web/tests/app-audio-plugin.test.ts` from the repo root.

## What has and has not been verified (2026-12-14)

Done, on a Linux machine with no phone:

- Android: compiled against the real `@capacitor/android` 9.2.0 and Android SDK 37; 25 unit tests
  pass (16 for the rule, 9 for the plugin class against Capacitor's own classes, with stand-ins for
  the bridge and the phone's audio service); lint reports 0 errors.
- A throwaway Capacitor 9.2.0 app that installed this folder by path: the command line found the
  plugin, wired it into the Android and iPhone projects, and the Android app built to a debug APK
  with the plugin inside.
- iPhone: both Swift files pass a syntax check; `OtherAudio.swift` and its 4 tests build and pass
  with Swift 6.2 on Linux; `Package.swift` loads.

Not done:

- **The iPhone plugin has never been compiled against Apple's SDK or Capacitor's iPhone code.**
  That needs a Mac. `FutasakuAudioPlugin.swift` was only type-checked against hand-written
  stand-ins for the few Apple and Capacitor names it uses.
- **Nothing has run on a phone or an emulator, on either system.** Whether the music really steps
  aside, and comes back, has to be tried by hand on both once the apps exist: start music in
  another app, open the game; pause it and come back; start it from Control Center or the
  notification shade with the game open.
