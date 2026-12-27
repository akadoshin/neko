#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
workdir=$(mktemp -d "${TMPDIR:-/tmp}/neko-window.XXXXXXXX")
trap 'rm -rf -- "$workdir"' EXIT
for name in Test Video; do
    xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -D CHECKS -parse-as-library "$name.swift" ../../Sources/{NekoLanguage,FloatingWindow,Interface}.swift -o "$workdir/$name"
done
"$workdir/Test"
ffmpeg -v error -f lavfi -i 'testsrc2=size=640x360:rate=24:duration=15' -an -c:v libx264 -preset ultrafast -pix_fmt yuv420p -movflags +faststart "$workdir/video.mp4"
echo '<!doctype html><style>body{background:black;margin:0}video{width:100vw;height:100vh}</style><video src="./video.mp4" muted playsinline></video>' > "$workdir/video.html"
"$workdir/Video" "$workdir"
