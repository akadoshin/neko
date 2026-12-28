#!/bin/bash
# macOS, synthetic bundles, ephemeral credentials in RAM, no trust or Keychain changes.
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
cd "$(dirname "$0")/../.."
tools="$PWD/Tools/LocalSigning"
temp=$(mktemp -d "${TMPDIR:-/tmp}/neko-local-test.XXXXXXXX")
trap 'rm -r "$temp"' EXIT
"$tools/tool.sh" "$temp"
cp "$tools/verify.sh" "$temp"
xcrun swiftc -swift-version 5 -warnings-as-errors -target arm64-apple-macos14.0 -parse-as-library \
    "$tools/Identity.swift" Tests/LocalSigning/Probe.swift -o "$temp/check"
cd "$temp"
id=local.neko.jkanime
bundle() {
    mkdir -p "$1/Contents/MacOS"
    printf '%s\n' '<?xml version="1.0" encoding="UTF-8"?>' \
        '<plist version="1.0"><dict>' \
        "<key>CFBundleIdentifier</key><string>$2</string>" \
        "<key>CFBundleExecutable</key><string>$3</string>" \
        "<key>CFBundlePackageType</key><string>$4</string></dict></plist>" > "$1/Contents/Info.plist"
    cp fixture "$1/Contents/MacOS/$3"
}
for n in 1 2 3; do
    printf '#include <stdio.h>\nint main(void) { puts("%s"); return 0; }\n' "$n" | xcrun clang -x c - -o fixture
    app="v$n/Neko.app"
    bundle "$app" "$id" Neko APPL
    mkdir "$app/Contents/Helpers"
    cp fixture "$app/Contents/Helpers/NekoService"
    bundle "$app/Contents/XPCServices/$id.Keychain.xpc" "$id.Keychain" Bridge XPC!
    codesign --force --sign - --deep "$app" >/dev/null 2>&1
done
./check "$temp"
./verify.sh v1/Neko.app
./verify.sh v2/Neko.app
for executable in MacOS/Neko Helpers/NekoService "XPCServices/$id.Keychain.xpc/Contents/MacOS/Bridge"; do
    test "$("v2/Neko.app/Contents/$executable")" = 2
done
req=$(codesign -d -r- v1/Neko.app 2>&1 | sed -n 's/^designated => //p')
test -n "$req"
codesign --verify --strict --deep "-R=$req" v2/Neko.app
if ./verify.sh v3/Neko.app >/dev/null 2>&1; then echo 'Accepted a different signer.' >&2; exit 1; fi
codesign --force --sign - v2/Neko.app >/dev/null 2>&1
if ./verify.sh v2/Neko.app >/dev/null 2>&1; then echo 'Accepted ad hoc code.' >&2; exit 1; fi
echo 'Verified cross-build recognition and rejection of ad hoc and unrelated signatures.'
