#!/bin/zsh
set -euo pipefail
umask 077
cd "${0:A:h}/../.."
: "${NEKO_TEST_TV:?Set the exact TV name}"
: "${NEKO_SIMULATOR:?Set a dedicated iPhone simulator UDID}"
: "${NEKO_CROSS_VIDEO:?Set an absolute path to a local MP4 clip}"
[[ "$NEKO_CROSS_VIDEO" == /* && -f "$NEKO_CROSS_VIDEO" ]] || exit 1
seconds=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$NEKO_CROSS_VIDEO" | awk '$1>=75 && $1<=180 {print int($1)}')
[[ -n "$seconds" ]] || { echo 'Use a clip of 75–180 seconds.'; exit 1; }
export NEKO_CROSS_SECONDS="$seconds" NEKO_TV_OPEN=1 NEKO_CROSS_RELAY=local
work=$(mktemp -d "${TMPDIR:-/tmp}/neko-display.XXXXXXXX")
export NEKO_TV_PAIR="$work"
pid=''
cleanup(){
  touch "$work/finish"
  if [[ -n "$pid" ]]; then wait "$pid" || true; fi
  rm -r -- "$work"
}
trap cleanup EXIT
if [[ -z "${NEKO_CONVERTER:-}" ]];then
  Tools/TVConverter/build.sh "$work"
  export NEKO_CONVERTER="$work/Helpers/NekoConverter"
fi
printf '{"id":"prepare","paused":true,"together":true}' > "$work/instruction"
xcrun swiftc -parse-as-library -swift-version 5 -target arm64-apple-macos14.0 -D CHECKS Sources/{TVOrigin,TVEncoder,TVRenderer,TVRelay,TVBrowser,OfflineScheme,OfflineTransfer,NekoLanguage}.swift Tests/TVBrowser/Live.swift -o "$work/screen"
"$work/screen" >"$work/log" 2>&1 & pid=$!
for i in {1..600};do
  if [[ -s "$work/display" ]];then break;fi
  kill -0 "$pid" 2>/dev/null || break
  sleep .15
done
[[ -s "$work/display" ]] || { tail -4 "$work/log";exit 1; }
echo "Accept Neko on the selected TV, or open $(cat "$work/address") in its browser."
zsh Tests/CrossPlayback/run.sh
