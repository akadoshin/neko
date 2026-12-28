#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-duopanel.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS \
    Sources/NekoLanguage.swift Sources/NekoLoading.swift Sources/Duo*.swift Sources/PanelControls.swift Tests/DuoPanel/Test.swift -o "$tmp/test"
"$tmp/test"
