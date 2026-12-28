#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/../.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-offline-ui.XXXXXXXX")
pid=''
cleanup(){
    if [[ -n "$pid" ]]; then
        kill "$pid" 2>/dev/null || true
        wait "$pid" 2>/dev/null || true
    fi
    rm -rf -- "$base"
}
trap cleanup EXIT
root="$base/Neko.app/Contents"
mkdir -p "$root/MacOS" "$root/Resources"
cp Info.plist "$root/Info.plist"
plutil -replace CFBundleIdentifier -string local.neko.downloads.check "$root/Info.plist"
cp Resources/filters.json "$root/Resources/"
for file in Resources/*.{js,css,svg}; do
    : > "$root/Resources/${file:t}"
done
: > "$root/Resources/plan.js"
cp Resources/mark.svg "$root/Resources/"
cat > "$root/Resources/shell.html" <<'HTML'
<!doctype html><html lang="es"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'"><title>Neko downloads</title><body></body></html>
HTML
cat > "$root/Resources/app.js" <<'JS'
globalThis.packets=[]
globalThis.commands=[]
globalThis.nekoOffline=event=>packets.push(event)
globalThis.nekoCommand=key=>commands.push(key)
globalThis.send=(action,value)=>window.webkit.messageHandlers.neko.postMessage({action,value,profileID:profileBook.active,session:nekoSession})
send('ready',null)
JS
xcrun swiftc -swift-version 5 -parse-as-library -target arm64-apple-macos14.0 -D CHECKS Tests/OfflineUI/Test.swift Sources/{NekoLanguage,Desk,Editorial,Atlas,Knowledge,PlotVectors,Multilingual,StoryModel,HomeModel,ExploreModel,SettingHelp,Glossary,Availability,OfflineScheme,OfflineShelf,OfflineTransfer,OfflineController,PanelControls,OfflineView,NekoLoading,Browser,Channels,FloatingWindow,Interface,ProfileStore,Companion,CloudPanel,SecondOpinion,Platforms,IMDb,MyAnimeList,ProviderView,Rules,Source}.swift -o "$root/MacOS/Neko"
codesign --sign - --force "$base/Neko.app"
ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=640x360:rate=24:duration=30' -an -c:v libx264 -preset ultrafast -g 24 -pix_fmt yuv420p -movflags +faststart "$base/video.mp4"
python3 -B -u Tests/OfflineUI/server.py "$base" > "$base/port" &
pid=$!
for _ in {1..120};do
    if [[ -s "$base/port" ]];then break;fi
    sleep 0.05
done
test -s "$base/port"
"$root/MacOS/Neko" "$base" "$(cat "$base/port")"
