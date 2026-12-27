#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-duoroom.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS \
    Sources/{NekoLanguage,DuoLocal,DuoRelay,DuoLink,DuoRoom}.swift Tests/DuoRoom/Test.swift -o "$tmp/test"
"$tmp/test"
