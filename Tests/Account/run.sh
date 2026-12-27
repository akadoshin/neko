#!/bin/bash
# Primero, ejecuta Wrangler en local con Deploy/api.jsonc en el puerto 8753.
set -euo pipefail
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d "${TMPDIR:-/tmp}/neko-account.XXXXXXXX")
trap 'if test -e "$scratch/check"; then unlink "$scratch/check"; fi; rmdir "$scratch"' EXIT
xcrun swiftc -target arm64-apple-macos14.0 -swift-version 5 -parse-as-library -D ACCOUNT_CHECKS -warnings-as-errors Sources/Account.swift Tests/Account/Test.swift -o "$scratch/check"
"$scratch/check"
