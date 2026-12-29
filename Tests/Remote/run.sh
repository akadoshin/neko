#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-remote.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
xcrun swiftc -swift-version 5 -parse-as-library -D HANDSET_CHECKS Sources/RemoteWire.swift Tests/Remote/Test.swift -o "$tmp/check"
"$tmp/check"
