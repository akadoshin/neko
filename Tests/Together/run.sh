#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-together.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors -D CHECKS -D ACCOUNT_CHECKS -D SOCIAL_CHECKS \
    Sources/{NekoLanguage,ProfileStore,Account,DuoLocal,DuoRelay,DuoLink,DuoRoom,Together}.swift Tests/Together/Test.swift -o "$tmp/test"
"$tmp/test" "$@"
