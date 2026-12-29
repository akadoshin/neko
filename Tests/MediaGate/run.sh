#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
workdir=$(mktemp -d "${TMPDIR:-/tmp}/neko-media-gate.XXXXXXXX")
trap 'rm -rf -- "$workdir"' EXIT
xcrun swiftc -swift-version 5 -parse-as-library Test.swift -o "$workdir/MediaGate"
ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=320x180:rate=24:duration=8' \
  -f lavfi -i 'anullsrc=r=44100:cl=stereo' -shortest -c:a aac -c:v libx264 -preset ultrafast \
  -vf 'drawbox=x=0:y=0:w=iw:h=ih:c=lime:t=10,drawbox=x=200:y=0:w=120:h=68:c=lime:t=fill' \
  -g 24 -pix_fmt yuv420p -movflags +faststart "$workdir/clip.mp4"
node loopback.cjs "$workdir"
