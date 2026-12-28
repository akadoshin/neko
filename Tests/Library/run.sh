#!/bin/zsh
set -euo pipefail
cd "${0:A:h}"
workdir=$(mktemp -d "${TMPDIR:-/tmp}/neko.XXXXXXXX")
trap 'rm -rf -- "$workdir"' EXIT
xcrun swiftc -swift-version 5 -parse-as-library Test.swift -o "$workdir/LibraryTests"
"$workdir/LibraryTests" "../../Resources"
NEKO_RAILS=small "$workdir/LibraryTests" "../../Resources"
NEKO_RAILS=desktop "$workdir/LibraryTests" "../../Resources"
NEKO_RAILS=home "$workdir/LibraryTests" "../../Resources"
NEKO_RAILS=account "$workdir/LibraryTests" "../../Resources"
NEKO_RAILS=profiles "$workdir/LibraryTests" "../../Resources"
NEKO_RAILS=profiles-en "$workdir/LibraryTests" "../../Resources"
