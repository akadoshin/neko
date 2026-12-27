#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-duoplayback.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS \
    Sources/{NekoLanguage,DuoLocal,DuoRelay,DuoLink,DuoRoom}.swift Tests/DuoPlayback/Test.swift -o "$tmp/test"
ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=320x180:rate=24:duration=75' -an \
    -c:v libx264 -crf 29 -preset ultrafast -pix_fmt yuv420p -g 24 -movflags +faststart "$tmp/video.mp4"
"$tmp/test" "$tmp"
"$tmp/test"
