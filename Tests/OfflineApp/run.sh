#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/../.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-offline-app.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
root="$base/Neko.app/Contents"
mkdir -p "$root/MacOS" "$root/Resources"
cp Info.plist "$root/Info.plist"
plutil -replace CFBundleIdentifier -string local.neko.offlineapp.check "$root/Info.plist"
cp -R Resources/. "$root/Resources/"
cp Web/assets/barlow.woff2 "$root/Resources/"
sed -i '' -e "s/connect-src 'self'/connect-src 'none'/g" -e "s/img-src {{images}} data:/img-src data:/g" -e "s/frame-src {{frames}}/frame-src 'none'/g" "$root/Resources/shell.html"
grep -q "connect-src 'none'.*media-src neko-media:.*frame-src 'none'.*img-src data:" "$root/Resources/shell.html"
xcrun swiftc -swift-version 5 -parse-as-library -target arm64-apple-macos14.0 -D CHECKS Tests/OfflineApp/Test.swift Sources/{NekoLanguage,Desk,Editorial,Atlas,Knowledge,PlotVectors,Multilingual,StoryModel,HomeModel,ExploreModel,SettingHelp,Glossary,Availability,OfflineScheme,OfflineShelf,OfflineTransfer,OfflineController,PanelControls,OfflineView,NekoLoading,Browser,Channels,FloatingWindow,Interface,ProfileStore,Companion,CloudPanel,SecondOpinion,Platforms,IMDb,MyAnimeList,ProviderView,Rules,Source}.swift -o "$root/MacOS/Neko"
codesign --sign - --force "$base/Neko.app"
ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=640x360:rate=24:duration=30' -an -c:v libx264 -preset ultrafast -g 24 -pix_fmt yuv420p -movflags +faststart "$base/video.mp4"
"$root/MacOS/Neko" "$base"
