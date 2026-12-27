#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
dir=$(mktemp -d "${TMPDIR:-/tmp}/neko-transfer.XXXXXXXX")
pid=''
cleanup() {
    if [[ -n "$pid" ]]; then
        kill "$pid" 2>/dev/null || true
        wait "$pid" 2>/dev/null || true
    fi
    rm -rf -- "$dir"
}
trap cleanup EXIT
ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=320x180:rate=24:duration=5' -an -c:v libx264 -preset ultrafast -movflags +faststart "$dir/fixture.mp4"
ffmpeg -nostdin -v error -f lavfi -i 'anullsrc=r=44100:cl=mono' -t 2 -c:a aac "$dir/audio.mp4"
python3 -B Tests/OfflineTransfer/server.py "$dir" &
pid=$!
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS Sources/NekoLanguage.swift Sources/OfflineTransfer.swift Tests/OfflineTransfer/Test.swift -o "$dir/test"
"$dir/test" "$dir"
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library Sources/NekoLanguage.swift Sources/OfflineTransfer.swift Tests/OfflineTransfer/Test.swift -o "$dir/testAddresses"
"$dir/testAddresses"
