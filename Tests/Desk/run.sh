#!/bin/zsh
set -eu
cd "${0:A:h}/../.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-desk.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
root="$base/Neko.app/Contents"
mkdir -p "$root/MacOS" "$root/Resources"
cp Info.plist "$root/Info.plist"
plutil -replace CFBundleIdentifier -string local.neko.desk.check "$root/Info.plist"
cp Resources/filters.json "$root/Resources/"
for file in Resources/*.{js,css,svg}; do
    : > "$root/Resources/${file:t}"
done
: > "$root/Resources/plan.js"
cp Resources/mark.svg Resources/menu.svg Resources/duo.svg "$root/Resources/"
cat > "$root/Resources/shell.html" <<'HTML'
<!doctype html><html lang="es"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'"><title>Neko channels</title><body></body></html>
HTML
cat > "$root/Resources/app.js" <<'JS'
globalThis.received=[]
globalThis.recovered=[]
window.addEventListener('neko-recovered',event=>recovered.push(event.detail))
globalThis.nekoChannel=e=>received.push([e.type,e.token,e.seconds,e.duration])
globalThis.nekoCommand=key=>received.push([key])
globalThis.nekoDuo=packet=>globalThis.duoTest=packet
window.webkit.messageHandlers.neko.postMessage({action:'ready'})
JS
xcrun swiftc -swift-version 5 -parse-as-library -target arm64-apple-macos14.0 -D CHECKS Tests/Desk/Test.swift Sources/{NekoLanguage,Desk,Editorial,Atlas,Knowledge,PlotVectors,Multilingual,StoryModel,HomeModel,ExploreModel,SettingHelp,Glossary,Availability,OfflineScheme,NekoLoading,Browser,Channels,FloatingWindow,Interface,ProfileStore,Companion,CloudPanel,SecondOpinion,Platforms,IMDb,MyAnimeList,ProviderView,Rules,Source}.swift -o "$root/MacOS/Neko"
codesign --sign - --force "$base/Neko.app"
"$root/MacOS/Neko"
