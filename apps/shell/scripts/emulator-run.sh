#!/bin/sh
# Both Android builds on the emulator that is running, one after the other (.github/workflows/apps.yml).
# The phone's log is written as it goes: a log asked for afterwards is empty when the emulator has gone.
#
# The emulator itself sometimes dies with its software graphics (2 of 3 runs on 2026-12-24, as the page
# was turned on its side: "could not connect to TCP port 5554"). That says nothing about the app, so it is
# told apart here, by the emulator no longer answering, and only then does the workflow start a second one.
# Each check has 13 minutes (it needs about 5): one that hangs says so instead of using up the whole job.
out=android-app
mkdir -p "$out"
adb logcat -v time > "$out/phone-log-all.txt" 2>/dev/null &
apk=apps/shell/android/app/build/outputs/apk
ok=0
adb install -r "$apk/debug/app-debug.apk" && timeout 780 node apps/shell/scripts/emulator-check.mjs "$out" \
  && adb uninstall com.futasaku.app && adb install -r "$apk/release/app-release.apk" \
  && timeout 780 node apps/shell/scripts/emulator-check.mjs "$out/store-build" || ok=1
if [ "$ok" != 0 ] && [ "$(timeout 20 adb shell echo here 2>/dev/null | tr -d '\r')" != here ]; then
  echo "The emulator itself has died; the app was not judged."
  touch "$out/emulator-died"
fi
# ANDROID'S OWN SHARE WINDOW stops answering on a slow GitHub machine and Android shuts it, and the page under it
# with it (5 of 19 runs on 2026-12-24, on the build before and the build after alike). Android names the window
# that froze: only when it is its own, never ours, is the app tried once more. Frozen twice is red.
if [ "$ok" != 0 ] && grep -aq "ANR in com.android.intentresolver" "$out/phone-log-all.txt" \
  && ! grep -aq "ANR in com.futasaku.app" "$out/phone-log-all.txt"; then
  echo "Android's own share window froze; the app was not judged."
  touch "$out/emulator-died"
fi
exit "$ok"
