#!/bin/bash
# Build and submit a new Developer ID release. The local app stays untouched.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

[[ $# -le 1 ]] || fail 'Usage: Tools/notarize-mac.sh [artifact-directory]'
root=$(cd "$(dirname "$0")/.." && pwd -P)
destination=${1:-"$root/artifacts"}
identity=${NEKO_DEVELOPER_ID:-}
profile=${NEKO_NOTARY_PROFILE:-}
[[ $identity =~ ^[[:xdigit:]]{40}$ ]] || fail 'Set NEKO_DEVELOPER_ID to the Developer ID Application certificate fingerprint.'
[[ -n $profile ]] || fail 'Set NEKO_NOTARY_PROFILE to an existing notarytool keychain profile.'
if ! security find-identity -v -p codesigning | awk -v fingerprint="$identity" '
  toupper($2) == toupper(fingerprint) && /"Developer ID Application: / { found = 1 }
  END { exit !found }'; then
  fail 'A valid Developer ID Application identity with this fingerprint and private key is required.'
fi

version=$(plutil -extract CFBundleShortVersionString raw "$root/Info.plist")
[[ $version =~ ^[0-9]+([.][0-9]+)+$ ]] || fail 'Invalid app version.'
mkdir -p -- "$destination"
destination=$(cd "$destination" && pwd -P)
output="$destination/Neko-$version-Mac.zip"
[[ ! -e $output && ! -L $output ]] || fail "Refusing to replace $output"
xcrun --find stapler >/dev/null
xcrun notarytool history --keychain-profile "$profile" --output-format json >/dev/null

stage=$(mktemp -d "$destination/.neko-notary.XXXXXXXX")
trap 'rm -r -- "$stage"' EXIT
NEKO_RELEASE_BUILD=1 NEKO_TEST=0 /bin/zsh "$root/build.command" "$stage"
app="$stage/Neko.app"
helper="$app/Contents/Helpers/NekoService"
[[ -x $helper ]] || fail 'The release helper is missing.'
framework="$app/Contents/Frameworks/Sparkle.framework"
sparkle="$framework/Versions/B"
for item in "$sparkle"/XPCServices/*.xpc "$sparkle/Autoupdate" "$sparkle/Updater.app" "$framework" "$helper" "$app/Contents/Helpers/NekoConverter" "$app"; do
  codesign --force --sign "$identity" --options runtime --timestamp "$item"
  codesign --verify --strict --verbose=2 "$item"
done
codesign --verify --deep --strict --verbose=2 "$app"

ditto -c -k --keepParent "$app" "$stage/submission.zip"
result="$stage/submission.plist"
submitted=0
xcrun notarytool submit "$stage/submission.zip" --keychain-profile "$profile" \
  --wait --output-format plist >"$result" || submitted=$?
submission=$(plutil -extract id raw "$result") || fail 'No submission ID returned by Apple.'
printf 'Apple submission %s\n' "$submission"
xcrun notarytool log "$submission" --keychain-profile "$profile"
[[ $submitted == 0 && $(plutil -extract status raw "$result") == Accepted ]] || fail 'Apple did not accept this submission.'
xcrun stapler staple "$app"
xcrun stapler validate "$app"

# Test the actual downloadable archive after extracting it into a clean directory.
ditto -c -k --keepParent "$app" "$stage/release.zip"
ditto -x -k "$stage/release.zip" "$stage/check"
checked="$stage/check/Neko.app"
codesign --verify --deep --strict --verbose=2 "$checked"
xcrun stapler validate "$checked"
spctl --assess --type execute --verbose=4 "$checked"
syspolicy_check distribution "$checked"
ln "$stage/release.zip" "$output"
shasum -a 256 "$output"
