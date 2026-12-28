#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
temp=$(mktemp -d "${TMPDIR:-/tmp}/neko-signer.XXXXXXXX")
trap 'rm -r "$temp"' EXIT
pin="$PWD/Neko.crt"
xcrun swiftc -O -swift-version 5 -warnings-as-errors -target arm64-apple-macos14.0 \
    -module-name NekoLocalSigning Identity.swift main.swift -o "$temp/NekoLocalSigning"
case "$1" in
    setup|restore-public)
        "$temp/NekoLocalSigning" "$1" "$pin"
        echo "Public certificate SHA-1 for Apple code requirements:"
        openssl x509 -in "$pin" -outform DER | shasum -a 1 | cut -c1-40
        ;;
    sign)
        test -f "$pin" || { echo "Missing public signing certificate." >&2; exit 1; }
        ./tool.sh "$temp"
        "$temp/NekoLocalSigning" sign "$pin" "$2" "$temp/rcodesign"
        ./verify.sh "$2"
        ;;
    *) exit 2 ;;
esac
