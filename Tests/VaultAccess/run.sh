#!/bin/bash
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d "${TMPDIR:-/tmp}/neko-vault-test.XXXXXXXX")
trap 'rm -rf "$scratch"' EXIT
export TMPDIR="$scratch" HOME="$scratch"
xcrun swiftc -target arm64-apple-macos14.0 -swift-version 5 -parse-as-library -warnings-as-errors \
    -D ACCOUNT_CHECKS -D NEKO_ACCOUNT_BRIDGE Sources/{NekoLanguage,ProfileStore,Account}.swift \
    Tests/VaultAccess/Test.swift -o "$scratch/check"
# Fail closed if a build flag changes and the test links a real Keychain data path.
xcrun nm -u "$scratch/check" > "$scratch/imports"
if grep -Eq '_Sec(Item|Keychain)' "$scratch/imports"; then
    echo "Refusing to run a vault test with real Keychain operations." >&2
    exit 1
fi
"$scratch/check"
