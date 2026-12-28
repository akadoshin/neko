#!/bin/bash
set -euo pipefail
[[ "$2" =~ ^[0-9A-Fa-f]{40}$ ]] || exit 2
dir="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
id=local.neko.jkanime.Keychain
out="$1/Contents/XPCServices/$id.xpc/Contents"
mkdir -p "$out/MacOS"
printf 'let nekoCertificate = "%s"\n' "$2" > "$tmp/Signer.swift"
cat > "$out/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>NekoKeychain</string>
<key>CFBundleIdentifier</key><string>$id</string>
<key>CFBundleName</key><string>Neko Keychain</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundlePackageType</key><string>XPC!</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>XPCService</key><dict><key>JoinExistingSession</key><true/><key>ServiceType</key><string>Application</string><key>RunLoopType</key><string>dispatch_main</string></dict>
</dict></plist>
PLIST
xcrun swiftc -target arm64-apple-macos14.0 -swift-version 5 -parse-as-library -O -warnings-as-errors \
  -module-name NekoKeychain -import-objc-header "$dir/Interaction.h" \
  "$dir/Channel.swift" "$dir/Service.swift" "$tmp/Signer.swift" -o "$out/MacOS/NekoKeychain"
