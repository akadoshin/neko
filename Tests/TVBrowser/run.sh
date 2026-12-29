#!/bin/zsh
set -eu
cd "$0:A:h:h:h"
folder=$(mktemp -d "$TMPDIR/neko-webtv.XXXXXXXX")
pid=''
cleanup(){
    if [[ -n "$pid" ]];then kill "$pid" 2>/dev/null || true; fi
    rm -r -- "$folder"
}
trap cleanup EXIT
if [[ -z "${NEKO_CONVERTER:-}" ]];then
    Tools/TVConverter/build.sh "$folder"
    export NEKO_CONVERTER="$folder/Helpers/NekoConverter"
fi
ffmpeg -v error -f lavfi -i testsrc2=size=720x480:rate=24:duration=32 -f lavfi -i anullsrc -t 32 -c:v libx264 -preset ultrafast -c:a aac -movflags +faststart "$folder/sample.mp4"
xcrun swiftc -parse-as-library -swift-version 5 -target arm64-apple-macos14.0 -D CHECKS Sources/{TVOrigin,TVEncoder,TVRenderer,TVRelay,TVBrowser,OfflineScheme,OfflineTransfer,NekoLanguage}.swift Tests/TVBrowser/Test.swift -o "$folder/check"
"$folder/check" "$folder" & pid=$!
for i in {1..100};do [[ -e "$folder/url" ]] && break; sleep .15;done
url=$(cat "$folder/url")
if curl -fsS --max-time 2 -H 'Host: other.invalid' "$url/" >/dev/null 2>&1;then exit 1;fi
if curl -fsS --max-time 2 "$url/unknown/" >/dev/null 2>&1;then exit 1;fi
node Tests/TVBrowser/receiver.cjs "$url"
wait "$pid"
pid=''
