#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
workdir=$(mktemp -d "${TMPDIR:-/tmp}/neko-alerts.XXXXXXXX")
trap 'rm -rf -- "$workdir"' EXIT
xcrun swiftc -swift-version 5 -parse-as-library ../../Sources/{NekoLanguage,ProfileStore,Source,PremiereAlerts}.swift Test.swift -o "$workdir/check"
"$workdir/check" "$@"
