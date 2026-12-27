#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-relay.XXXXXXXX")
pid=''
cleanup() {
    if [[ -n "$pid" ]]; then
        kill "$pid" 2>/dev/null || true
        wait "$pid" 2>/dev/null || true
    fi
    rm -rf -- "$tmp"
}
trap cleanup EXIT
cp Relay/{package.json,package-lock.json,server.mjs,server.test.mjs} "$tmp/"
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS Sources/DuoRelay.swift Tests/DuoRelay/Main.swift -o "$tmp/duo"
cd "$tmp"
npm ci --ignore-scripts --no-fund --no-audit
node --test server.test.mjs
PORT=0 NEKO_PATH=/duo node server.mjs > "$tmp/listen" &
pid=$!
for _ in {1..100}; do
    if [[ -s "$tmp/listen" ]]; then break; fi
    sleep 0.05
done
port=$(sed -n 's/.*127\.0\.0\.1:\([0-9]*\)$/\1/p' "$tmp/listen")
[[ -n "$port" ]]
"$tmp/duo" "$port"
