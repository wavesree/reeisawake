#!/usr/bin/env bash
# Signs and notarises Reeisawake.app for distribution outside your own Mac.
# Needs the Apple Developer Program (US$99 a year), a "Developer ID Application" certificate in your keychain,
# and a notarytool keychain profile:  xcrun notarytool store-credentials reeisawake-notary
# Usage: DEVELOPER_ID="Developer ID Application: Your Name (TEAMID)" app/notarize.sh path/to/Reeisawake.app
set -euo pipefail
APP="${1:?path to Reeisawake.app}"
: "${DEVELOPER_ID:?set DEVELOPER_ID to your signing identity}"
PROFILE="${NOTARY_PROFILE:-reeisawake-notary}"
codesign --force --deep --options runtime --timestamp --sign "$DEVELOPER_ID" "$APP"
codesign --verify --strict --verbose=2 "$APP"
ZIP="$(mktemp -d)/Reeisawake.zip"
ditto -c -k --keepParent "$APP" "$ZIP"
xcrun notarytool submit "$ZIP" --keychain-profile "$PROFILE" --wait
xcrun stapler staple "$APP"
spctl --assess --type execute --verbose "$APP"
echo "Signed, notarised and stapled: $APP"
