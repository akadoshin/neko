#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
temp=$(mktemp -d "${TMPDIR:-/tmp}/neko-usage.XXXXXXXX")
trap 'rm -rf -- "$temp"' EXIT
flags=(-D USAGE_CHECKS -swift-version 5 -parse-as-library Sources/Usage.swift Tests/UsageNative/Test.swift -o "$temp/test")
if [[ "${1:-}" == "--iphone" ]]; then
  device="${2:?Pass the UDID of a booted iPhone simulator}"
  shift 2
  xcrun --sdk iphonesimulator swiftc -target arm64-apple-ios17.0-simulator "${flags[@]}"
  xcrun simctl spawn "$device" "$temp/test" "$temp" "$@"
else
  xcrun swiftc -target arm64-apple-macos14.0 "${flags[@]}"
  "$temp/test" "$temp" "$@"
fi
