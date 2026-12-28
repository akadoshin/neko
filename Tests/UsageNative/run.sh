#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
temp=$(mktemp -d "${TMPDIR:-/tmp}/neko-usage.XXXXXXXX")
trap 'rm -rf -- "$temp"' EXIT
xcrun swiftc -D USAGE_CHECKS -swift-version 5 -parse-as-library -target arm64-apple-macos14.0 Sources/Usage.swift Tests/UsageNative/Test.swift -o "$temp/test"
"$temp/test" "$temp" "$@"
