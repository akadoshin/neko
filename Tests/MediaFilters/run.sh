#!/bin/zsh
set -eu
cd "${0:A:h}/../.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-filter.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
root="$base/Neko.app/Contents"
mkdir -p "$root/MacOS" "$root/Resources"
cp Info.plist "$root/Info.plist"
plutil -replace CFBundleIdentifier -string local.neko.filters.check "$root/Info.plist"
cp Resources/filters.json "$root/Resources/"
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library Tests/MediaFilters/Test.swift Sources/Rules.swift -o "$root/MacOS/Neko"
codesign --force --sign - "$base/Neko.app"
ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=160x90:rate=12:duration=2' -an \
  -c:v libx264 -preset ultrafast -pix_fmt yuv420p -movflags +faststart "$base/video.mp4"
python3 Tests/MediaFilters/test.py "$root/MacOS/Neko" "$base/video.mp4"
