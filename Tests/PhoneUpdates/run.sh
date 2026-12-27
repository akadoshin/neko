#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
workdir=$(mktemp -d "${TMPDIR:-/tmp}/neko-phone-updates.XXXXXXXX")
trap 'rm -rf -- "$workdir"' EXIT
xcrun swiftc -swift-version 5 -parse-as-library ../../iPhone/App/PhoneUpdates.swift Test.swift -o "$workdir/PhoneUpdateTests"
"$workdir/PhoneUpdateTests"
