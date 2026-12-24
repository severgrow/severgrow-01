#!/bin/sh
# Both Android builds on the emulator that is running, one after the other (.github/workflows/apps.yml).
# The phone's log is written as it goes: a log asked for afterwards is empty when the emulator has gone.
#
# The emulator itself sometimes dies with its software graphics (2 of 3 runs on 2026-12-24, as the page
# was turned on its side: "could not connect to TCP port 5554"). That says nothing about the app, so it is
# told apart here, by the emulator no longer answering, and only then does the workflow start a second one.
out=android-app
mkdir -p "$out"
adb logcat -v time > "$out/phone-log-all.txt" 2>/dev/null &
apk=apps/shell/android/app/build/outputs/apk
ok=0
adb install -r "$apk/debug/app-debug.apk" && timeout 420 node apps/shell/scripts/plain-raster.mjs "$out" || echo 'the drawing test did not finish'
adb shell rm -f /data/local/tmp/webview-command-line
adb install -r "$apk/debug/app-debug.apk" && node apps/shell/scripts/emulator-check.mjs "$out" \
  && adb uninstall com.futasaku.app && adb install -r "$apk/release/app-release.apk" \
  && node apps/shell/scripts/emulator-check.mjs "$out/store-build" || ok=1
if [ "$ok" != 0 ] && [ "$(timeout 20 adb shell echo here 2>/dev/null | tr -d '\r')" != here ]; then
  echo "The emulator itself has died; the app was not judged."
  touch "$out/emulator-died"
fi
exit "$ok"
