#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-duoplayback.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS \
    Sources/{NekoLanguage,DuoLocal,DuoRelay,DuoLink,DuoRoom}.swift Tests/DuoPlayback/Test.swift -o "$tmp/test"
ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=320x180:rate=24:duration=150' -an \
    -c:v libx264 -crf 29 -preset ultrafast -pix_fmt yuv420p -g 24 -movflags +faststart "$tmp/video.mp4"
# Optional with a running local Worker and Deploy's existing dependencies.
# NEKO_DUO_JITTER=1 NEKO_DUO_TEST_RELAY=ws://127.0.0.1:8753/v1/duo Tests/DuoPlayback/run.sh
if [[ "${NEKO_DUO_JITTER:-}" == 1 ]]; then
    node Tests/DuoPlayback/jitter.mjs "$tmp/test" "$tmp"
    exit
fi
"$tmp/test" "$tmp"
"$tmp/test"
