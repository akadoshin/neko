#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
workdir=$(mktemp -d "${TMPDIR:-/tmp}/neko.XXXXXXXX")
trap 'rm -rf -- "$workdir"' EXIT
node --test RemoteDownloads.test.cjs
xcrun swiftc -swift-version 5 -parse-as-library ../../Sources/OfflineScheme.swift Test.swift -o "$workdir/LocalPlayerTests"
ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=640x360:rate=24:duration=40' -an -c:v libx264 -preset ultrafast -g 24 -pix_fmt yuv420p -movflags +faststart "$workdir/video.mp4"
"$workdir/LocalPlayerTests" "../../Resources" "$workdir/video.mp4"
