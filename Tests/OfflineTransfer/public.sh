#!/bin/zsh
set -eu
cd "${0:A:h}/../.."
base=$(mktemp -d "${TMPDIR:-/tmp}/neko-mdn.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
xcrun swiftc -O -swift-version 5 -parse-as-library -target arm64-apple-macos14.0 Tests/OfflineTransfer/Public.swift Sources/{NekoLanguage,OfflineShelf,OfflineTransfer}.swift -o "$base/test"
TMPDIR="$base" "$base/test"
