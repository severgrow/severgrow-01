#!/usr/bin/env bash
# Installs the Playwright browser a CI suite drives. Ubuntu's package mirrors sometimes stop
# answering (2026-11-11: "Temporary failure resolving 'azure.archive.ubuntu.com'" failed every browser
# job after 10 minutes, before a single test ran). Chromium's packages get 3 minutes before its
# browser-only fallback (the runner already carries those libraries). WebKit needs its native
# dependencies and therefore uses a longer bounded install without that fallback.
set -u
engine="${1:?usage: install-browser.sh chromium|webkit}"
# WebKit cannot start without its native libraries. The November runner image is missing them,
# and downloading its larger dependency set exceeded the old three-minute ceiling. A browser-only
# fallback gave every *-ios job a false install success followed by a launch failure. Keep the
# short fallback for Chromium, whose libraries are already present on the runner, but give WebKit
# enough time to install real dependencies and fail honestly if the package mirror stays down.
if [[ "$engine" == webkit ]]; then
  # A SLOW MIRROR IS LEFT, NOT WAITED FOR (2026-12-22). WebKit's 220 MB of libraries take half a minute to
  # four minutes from a healthy mirror. That day azure.archive.ubuntu.com sent some runners about 0.1 MB/s,
  # and one check held a finished build off /test for half an hour. After six minutes the runner goes to
  # Ubuntu's own archive; what it has already downloaded is kept.
  timeout 360 npx playwright-core install --with-deps webkit && exit 0
  # ONE BROKEN PACKAGE LIST THAT IS NOT OURS MUST NOT FAIL THE INSTALL. Twice by 2026-12-17 an
  # iPhone-engine job died here with "Installation process exited with code: 100": the runner image
  # also lists Microsoft's package server, it answered 403 that minute, and `apt-get update` fails
  # as a whole when any one list does. WebKit's libraries all come from Ubuntu's own archive, so
  # on a CI runner the other lists are set aside (renamed, which apt ignores) and the install is
  # tried again, twice, a little apart. Never done on a person's own machine.
  if [[ -n "${GITHUB_ACTIONS:-}" ]]; then
    for list in /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do
      [[ -e "$list" ]] || continue
      case "$(basename "$list")" in ubuntu.sources|ubuntu.list) continue ;; esac
      echo "::warning::Setting aside the package list $(basename "$list") for the WebKit install."
      sudo mv "$list" "$list.set-aside" || true
    done
    # apt runs as root, so the time limit above cannot stop it, and it would keep the package lock.
    sudo pkill -x apt-get || true
    mirrors=/etc/apt/apt-mirrors.txt
    if [[ -f "$mirrors" ]] && grep -v 'azure\.archive\.ubuntu\.com' "$mirrors" | grep -q '://'; then
      echo "::warning::Leaving the slow package mirror for the WebKit install."
      sudo sed -i '/azure\.archive\.ubuntu\.com/d' "$mirrors"
    fi
    for attempt in 2 3; do
      sleep 20
      sudo dpkg --configure -a || true
      echo "WebKit install, attempt $attempt"
      timeout 1500 npx playwright-core install --with-deps webkit && exit 0
    done
  fi
  echo "::error::WebKit system dependencies could not be installed; browser-only WebKit cannot run on this runner."
  exit 1
fi
if timeout 180 npx playwright-core install --with-deps "$engine"; then exit 0; fi
echo "::warning::System packages for $engine did not install (package mirror unreachable); installing the browser alone."
npx playwright-core install "$engine"
