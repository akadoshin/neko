#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
workdir=$(mktemp -d "${TMPDIR:-/tmp}/neko-offline-player.XXXXXXXX")
trap 'rm -rf -- "$workdir"' EXIT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS Sources/OfflineScheme.swift Tests/OfflinePlayback/Test.swift -o "$workdir/test"
ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=640x360:rate=24:duration=40' -an -c:v libx264 -preset ultrafast -g 24 -pix_fmt yuv420p -movflags +faststart "$workdir/video.mp4"
"$workdir/test" "$workdir"
