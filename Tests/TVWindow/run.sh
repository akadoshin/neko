#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
workdir=$(mktemp -d "${TMPDIR:-/tmp}/neko-tv.XXXXXXXX")
trap 'rm -rf -- "$workdir"' EXIT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS Sources/TVWindow.swift Tests/TVWindow/Test.swift -o "$workdir/test"
ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=640x360:rate=24:duration=25' -an -c:v libx264 -preset ultrafast -pix_fmt yuv420p -movflags +faststart "$workdir/video.mp4"
echo '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src '\''none'\''; media-src '\''self'\''; style-src '\''unsafe-inline'\''"><style>body{background:black;margin:0}video{width:100vw;height:100vh}</style><video src="./video.mp4" muted playsinline></video>' > "$workdir/video.html"
"$workdir/test" "$workdir"
