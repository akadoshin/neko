#!/bin/bash
# Treat changes to the Keychain reader as an intentional release migration.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
vault="$1/Contents/XPCServices/local.neko.jkanime.Keychain.xpc"
expected=$(cat "$(dirname "$0")/CodeDirectory.sha256")
actual=$(codesign -dvvv "$vault" 2>&1 | sed -n 's/^CandidateCDHashFull sha256=//p')
[[ "$expected" =~ ^[a-f0-9]{64}$ && "$actual" == "$expected" ]] || {
    echo 'Keychain service identity changed. Review the migration before releasing.' >&2
    exit 1
}
echo 'Verified the stable Keychain service code directory.'
