#!/bin/bash
set -eu
cd "$(dirname "$0")/../.."
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors \
  Sources/PocketRates.swift Tests/PocketRates/Test.swift -o "$scratch/check"
"$scratch/check" "$scratch/cache.json"
