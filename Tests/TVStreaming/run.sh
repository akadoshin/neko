#!/bin/zsh
set -eu
cd "${0:A:h}/../.."
folder=$(mktemp -d "${TMPDIR:-/tmp}/neko-stream.XXXXXXXX")
pid=''
if [[ -z "${NEKO_CONVERTER:-}" ]]; then
    Tools/TVConverter/build.sh "$folder"
    export NEKO_CONVERTER="$folder/Helpers/NekoConverter"
fi
cleanup(){
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; fi
    rm -r -- "$folder"
}
trap cleanup EXIT
if [[ -n "${NEKO_TV_TEST_FILE:-}" ]]; then
    cp "$NEKO_TV_TEST_FILE" "$folder/video.mp4"
else
    ffmpeg -v error -f lavfi -i testsrc2=size=720x480:rate=24:duration=45 -f lavfi -i anullsrc -t 45 -c:v libx264 -preset ultrafast -c:a aac -movflags +faststart "$folder/video.mp4"
fi
python3 -B Tests/TVStreaming/server.py "$folder/video.mp4" "$folder/port" &
pid=$!
xcrun swiftc -parse-as-library -swift-version 5 -target arm64-apple-macos14.0 -D CHECKS Sources/{TVOrigin,TVEncoder,TVRenderer,TVRelay,OfflineScheme,OfflineTransfer,NekoLanguage}.swift Tests/TVStreaming/Test.swift -o "$folder/check"
"$folder/check" "$folder/video.mp4" "$(cat "$folder/port")"
