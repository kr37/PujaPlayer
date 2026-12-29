#!/bin/sh
# Makes the App Store's build of the iPhone and iPad app: a release archive,
# opened in Xcode's Organizer, from which kr37 sends it to App Store Connect
# (Distribute App). This script sends nothing to Apple.
#
# A store build (P37_STORE, shell 2.15.2) follows main's pages for good, with
# no "Version to follow", and carries main's newest page and no converter
# (channel.rs, copy-app.mjs). desktop/ios-run.sh makes the desk's builds.
#
#   desktop/ios-store.sh          the shell's version, e.g. 2.15.2
#   desktop/ios-store.sh 2        2.15.2.2: App Store Connect takes each
#                                 build number once, so a second upload of one
#                                 version needs a number of its own
#
# Needs what ios-run.sh needs, but no device, and GOOGLE_DRIVE_APPS_KEY in the
# shell it's run from: without it the app couldn't take Google Drive offerings.
set -e
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
[ -n "$APPLE_DEVELOPMENT_TEAM" ] || APPLE_DEVELOPMENT_TEAM="$(cat .ios-team)"
export APPLE_DEVELOPMENT_TEAM
[ -n "$GOOGLE_DRIVE_APPS_KEY" ] || { echo "GOOGLE_DRIVE_APPS_KEY isn't set: this build couldn't take Google Drive offerings."; exit 1; }
export TAURI_P37_DRIVE_KEY="$GOOGLE_DRIVE_APPS_KEY"
# TAURI_… for Tauri's build inside Xcode, the plain name for copy-app.mjs.
export P37_STORE=1 TAURI_P37_STORE=1 P37_PAGE_BRANCH="${P37_PAGE_BRANCH-main}"
if [ -n "$1" ]; then npx tauri ios build --archive-only --build-number "$1"; else npx tauri ios build --archive-only; fi
A="$(ls -dt src-tauri/gen/apple/build/*.xcarchive | head -1)"
echo "The archive: $PWD/$A"
[ -n "$P37_NO_OPEN" ] || open "$A"
