#!/bin/zsh
# Run against the local Wrangler instance that serves Deploy/api.jsonc.
set -euo pipefail
cd "${0:A:h}/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-pair.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
xcrun swiftc -target arm64-apple-macos14.0 -swift-version 5 -parse-as-library -warnings-as-errors -D ACCOUNT_CHECKS \
  -D CHECKS -D SOCIAL_CHECKS Sources/{NekoLanguage,ProfileStore,Account,DuoLocal,DuoRelay,DuoLink,DuoRoom,Together}.swift Tests/Pairing/Test.swift -o "$tmp/check"
"$tmp/check" "$@"
