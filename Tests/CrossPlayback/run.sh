#!/bin/zsh
set -euo pipefail
umask 077
cd "${0:A:h}/../.."
sim=${NEKO_SIMULATOR:?Set NEKO_SIMULATOR to an iPhone simulator UDID}
export NEKO_CROSS_DELAY=${NEKO_CROSS_DELAY:-mac}
export NEKO_CROSS_RELAY=${NEKO_CROSS_RELAY:-local}
[[ "$NEKO_CROSS_RELAY" == local || "$NEKO_CROSS_RELAY" == managed ]] || { echo 'Relay must be local or managed';exit 1; }
export SIMCTL_CHILD_NEKO_CROSS_RELAY="$NEKO_CROSS_RELAY"
[[ "$NEKO_CROSS_DELAY" == mac || "$NEKO_CROSS_DELAY" == phone ]] || { echo 'Delay must be mac or phone';exit 1; }
[[ -x Deploy/node_modules/.bin/wrangler ]] || { echo 'Install the local Worker dependencies with npm ci --prefix Deploy.' >&2; exit 1; }
# Even with the managed room relay, local accounts and invitations use this Worker.
if [[ ! -d dist/catalog ]]; then
  WRANGLER_SEND_METRICS=false node <<'NODE'
const {dirname,resolve}=require('node:path')
const {rawConfig,configPath}=require('./Deploy/node_modules/wrangler').experimental_readRawConfig({config:'Deploy/api.jsonc'})
const assets=rawConfig.assets?.directory
if(assets && resolve(dirname(configPath),assets)===resolve('dist/catalog')){
  console.error('The local Worker needs dist/catalog. Run npm run api:build --prefix Deploy before starting this test.')
  process.exitCode=1
}
NODE
fi
api=8784
web=8785
bundle=local.neko.playback.qa
if [[ -n "${NEKO_TV_PAIR:-}" ]];then
  bundle=local.neko.tvpair.qa
  [[ "$NEKO_CROSS_RELAY" == local && "$NEKO_TV_PAIR" == /* && -n "${NEKO_CROSS_VIDEO:-}" ]] || exit 1
fi
root="$PWD/Tests/CrossPlayback"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-cross.XXXXXXXX")
cd "$tmp"
worker='' fixture='' docs='' installed=0 booted=0
cleanup(){
  if [[ -n "$docs" && -e "$docs" ]];then
    touch "$docs/stop"
    for i in {1..60};do [[ -f "$docs/closed" ]] && break; sleep .1; done
  fi
  if ((installed));then xcrun simctl uninstall "$sim" "$bundle" || true;fi
  if ((booted));then xcrun simctl shutdown "$sim" || true;fi
  for job in "$worker" "$fixture";do [[ -n "$job" ]] && kill -TERM "$job" 2>/dev/null || true;done
  if [[ -n "${NEKO_TEST_OUTPUT:-}" ]];then
    mkdir -p "$NEKO_TEST_OUTPUT"
    cp *.log(N) *.png(N) *.csv(N) "$NEKO_TEST_OUTPUT" || true
  fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
if ! xcrun simctl list devices booted | grep -Fq "$sim";then
  xcrun simctl bootstatus "$sim" -b >boot.log
  booted=1
fi
if xcrun simctl get_app_container "$sim" "$bundle" >/dev/null 2>&1; then echo 'Simulator already has a QA app.';exit 1;fi
mkdir App
cp "$root"/../../Sources/{NekoLanguage,ProfileStore,Account,DuoLocal,DuoRelay,DuoLink,DuoRoom,Together}.swift "$root"/{Screen,Persistence}.swift App
cp "$root"/project.yml .
xcodegen generate
xcodebuild -project NekoCross.xcodeproj -scheme NekoCross -configuration Debug -sdk iphonesimulator -destination "platform=iOS Simulator,id=$sim" -derivedDataPath "$tmp/derived" PRODUCT_BUNDLE_IDENTIFIER="$bundle" build >ios.log 2>&1 & phone=$!
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS -D ACCOUNT_CHECKS -D SOCIAL_CHECKS App/*.swift "$root"/{Mac,Television}.swift -o mac >mac.log 2>&1 & mac=$!
# The player screens unclassified short media before attaching a stream.
# Use a full-length fixture and keep the production duration guard intact.
duration=${NEKO_CROSS_SECONDS:-150}
input=(-f lavfi -i "testsrc2=size=480x270:rate=24:duration=$duration")
if [[ -n "${NEKO_CROSS_VIDEO:-}" ]];then
  [[ "$NEKO_CROSS_VIDEO" == /* && -f "$NEKO_CROSS_VIDEO" ]] || { echo 'Expected an absolute video file path';exit 1; }
  input=(-stream_loop -1 -i "$NEKO_CROSS_VIDEO")
fi
ffmpeg -nostdin -v error "${input[@]}" -f lavfi -i "anullsrc=r=48000:cl=stereo:d=$duration" \
  -map 0:v:0 -map 1:a:0 -vf 'scale=480:270:force_original_aspect_ratio=decrease,pad=480:270:(ow-iw)/2:(oh-ih)/2,fps=24' \
  -t "$duration" -c:a aac -b:a 96k \
  -c:v libx264 -profile:v main -b:v 650k -minrate 650k -maxrate 650k -bufsize 1300k \
  -x264-params nal-hrd=cbr:force-cfr=1 -preset veryfast -pix_fmt yuv420p -g 24 -movflags +faststart video.mp4
# Give the next episode a different first frame and URL. Loop the original
# so even a minimum-length input still satisfies the player's duration guard.
ffmpeg -nostdin -v error -stream_loop 1 -ss 6 -i video.mp4 -t "$duration" -c copy -movflags +faststart follow.mp4
cd "$root/../../Deploy"
WRANGLER_SEND_METRICS=false ./node_modules/.bin/wrangler dev --local -c api.jsonc --inspector-port 9484 --port "$api" --ip 127.0.0.1 --persist-to "$tmp/db" >"$tmp/worker.log" 2>&1 & worker=$!
cd ..
node "$root"/fixture.mjs "$tmp" "$web" >"$tmp/network.log" 2>&1 & fixture=$!
cd "$tmp"
wait "$mac" || { cat mac.log;exit 1; }
wait "$phone" || { grep 'error:' ios.log|head -10;exit 1; }
for i in {1..100};do
  if [[ -f ready ]] && grep -q 'Ready on' worker.log;then break; fi
  sleep .15
done
[[ -f ready ]] && grep -q 'Ready on' worker.log || { tail -12 network.log; tail -6 worker.log; exit 1; }
xcrun simctl install "$sim" "$tmp/derived/Build/Products/Debug-iphonesimulator/NekoCross.app"
installed=1
docs="$(xcrun simctl get_app_container "$sim" "$bundle" data)/Documents/test"
scopes=(household separate)
if [[ -n "${NEKO_TV_PAIR:-}" ]];then
  [[ -f "$NEKO_TV_PAIR/display" && -n "${NEKO_CROSS_VIDEO:-}" && "$NEKO_CROSS_RELAY" == local ]] || exit 1
  scopes=(household)
  for i in {1..900};do
    if grep -q '"active":true' "$NEKO_TV_PAIR/display";then break;fi
    sleep .45
  done
  grep -q '"active":true' "$NEKO_TV_PAIR/display" || exit 1
fi
for scope in "$scopes[@]";do
  rm -f release delayed
  if [[ -n "${NEKO_TV_PAIR:-}" ]];then touch release;fi
  rm -rf -- "$docs"
  mkdir "$docs"
  xcrun simctl launch --terminate-running-process "$sim" "$bundle" "$api" "$web"
  ./mac "$docs" "$api" "$web" "$scope" 2>&1 |tee "$scope.log" || { tail -12 network.log; tail -8 worker.log; exit 1; }
done
