#!/bin/zsh
set -eu
cd "${0:A:h}"
destination=${1:-"$PWD/dist"}
mkdir -p "$destination"
tmp=$(mktemp -d "$destination/.neko.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
bundle="$tmp/Neko.app"
mkdir -p "$bundle/Contents/"{MacOS,Resources}
cp Info.plist "$bundle/Contents/"
cp -R Resources/. "$bundle/Contents/Resources/"
opts=(-O)
if [[ ${NEKO_RELEASE_BUILD:-0} == 1 && ${NEKO_TEST:-0} != 1 ]]; then
  sdk=$(Tools/sparkle.sh)
  mkdir -p "$bundle/Contents/Frameworks"
  ditto "$sdk/Sparkle.framework" "$bundle/Contents/Frameworks/Sparkle.framework"
  cp "$sdk/LICENSE" "$bundle/Contents/Resources/Sparkle.LICENSE"
  opts+=(-D NEKO_UPDATES -F "$sdk" -framework Sparkle -Xlinker -rpath -Xlinker @executable_path/../Frameworks)
else
  # Development builds and forks never replace themselves with the public release.
  /usr/libexec/PlistBuddy -c 'Delete :SUFeedURL' -c 'Delete :SUPublicEDKey' "$bundle/Contents/Info.plist"
fi
if [[ ${NEKO_TEST:-0} == 1 ]]; then
  plutil -replace CFBundleIdentifier -string local.neko.jkanime.test "$bundle/Contents/Info.plist"
  opts=(-D CHECKS Tests/*.swift)
else
  mkdir -p "$bundle/Contents/Helpers"
  xcrun swiftc -O -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D NEKO_SERVICE Service/{Server,Director,Consensus}.swift Sources/{Editorial,SecondOpinion}.swift -o "$bundle/Contents/Helpers/NekoService"
  codesign --force --sign - "$bundle/Contents/Helpers/NekoService"
fi
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library "${opts[@]}" Sources/*.swift -o "$bundle/Contents/MacOS/Neko"
plutil -lint "$bundle/Contents/Info.plist"
codesign --force --sign - "$bundle"
codesign --verify --deep --strict "$bundle"
if [[ -e "$destination/Neko.app" ]]; then
  if [[ "$(plutil -extract CFBundleIdentifier raw "$destination/Neko.app/Contents/Info.plist")" != "$(plutil -extract CFBundleIdentifier raw "$bundle/Contents/Info.plist")" ]]; then
    echo "Another app already has that name." >&2; exit 1
  fi
  xcrun swift - "$bundle" "$destination/Neko.app" <<'SWIFT'
import Darwin
let paths = CommandLine.arguments
if renamex_np(paths[1],paths[2],UInt32(RENAME_SWAP)) != 0 {
    perror("Could not replace the app. The previous version is still installed")
    exit(1)
}
SWIFT
else
  mv "$bundle" "$destination/Neko.app"
fi
echo "$destination/Neko.app"
