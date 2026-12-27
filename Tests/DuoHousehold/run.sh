#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-household.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors -D CHECKS -D ACCOUNT_CHECKS -D HOUSEHOLD_CHECKS \
    Sources/{NekoLanguage,ProfileStore,Account,DuoLocal,DuoRelay,DuoLink,DuoRoom,DuoHousehold}.swift Tests/DuoHousehold/Test.swift -o "$tmp/test"
"$tmp/test" "$@"
