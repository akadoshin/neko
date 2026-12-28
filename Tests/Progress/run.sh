#!/bin/zsh
set -euo pipefail
cd "$(dirname "$0")/../.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-progress.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
root="$base/Neko.app/Contents"
mkdir -p "$root/MacOS" "$root/Resources"
cp Info.plist "$root/Info.plist"
plutil -replace CFBundleIdentifier -string local.neko.progress.check "$root/Info.plist"
cp -R Resources/. "$root/Resources/"
sed -i '' -e "s/connect-src 'self'/connect-src 'none'/g" -e "s/img-src {{images}} data:/img-src data:/g" -e "s/frame-src {{frames}}/frame-src 'none'/g" "$root/Resources/shell.html"
grep -q "connect-src 'none'.*media-src neko-media:.*frame-src 'none'.*img-src data:" "$root/Resources/shell.html"
python3 -B - "$root/Resources/app.js" <<'PYDATA'
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text()
tag="  post('ready')"
assert s.count(tag)==1
p.write_text(s.replace(tag,'  globalThis.testHistory={report,watched,preferred,state,shelf,completed,continuing};\n'+tag))
PYDATA
grep -q globalThis.testHistory "$root/Resources/app.js"
xcrun swiftc -swift-version 5 -parse-as-library -target arm64-apple-macos14.0 -D CHECKS Tests/Progress/Test.swift Sources/{NekoLanguage,Desk,Editorial,Atlas,Knowledge,PlotVectors,Multilingual,StoryModel,HomeModel,ExploreModel,SettingHelp,Glossary,Availability,OfflineScheme,OfflineShelf,OfflineTransfer,OfflineController,PanelControls,OfflineView,NekoLoading,Browser,Channels,FloatingWindow,Interface,ProfileStore,Companion,CloudPanel,SecondOpinion,Platforms,IMDb,MyAnimeList,ProviderView,Rules,Source}.swift -o "$root/MacOS/Neko"
codesign --sign - --force "$base/Neko.app"
"$root/MacOS/Neko" "$base"
