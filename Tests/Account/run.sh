#!/bin/bash
# First run Wrangler locally with Deploy/api.jsonc on port 8753.
set -euo pipefail
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d "${TMPDIR:-/tmp}/neko-account.XXXXXXXX")
trap 'if test -e "$scratch/check"; then unlink "$scratch/check"; fi; rmdir "$scratch"' EXIT
xcrun swiftc -target arm64-apple-macos14.0 -swift-version 5 -parse-as-library -D ACCOUNT_CHECKS -warnings-as-errors Sources/NekoLanguage.swift Sources/ProfileStore.swift Sources/Account.swift Tests/Account/Test.swift -o "$scratch/check"
"$scratch/check"
