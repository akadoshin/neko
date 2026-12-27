#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/neko-duolink.XXXXXXXX")
pid=''
cleanup() {
    if [[ -n "$pid" ]]; then
        kill "$pid" 2>/dev/null || true
        wait "$pid" 2>/dev/null || true
    fi
    rm -rf -- "$tmp"
}
trap cleanup EXIT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS \
    Sources/{NekoLanguage,DuoLocal,DuoRelay,DuoLink}.swift Tests/DuoLink/Test.swift -o "$tmp/test"
case "${1:-}" in
    '') "$tmp/test" ;;
    --relay)
        cp Relay/{package.json,package-lock.json,server.mjs} "$tmp/"
        if [[ -d Relay/node_modules/ws ]]; then
            ln -s "$PWD/Relay/node_modules" "$tmp/node_modules"
        else
            (cd "$tmp" && npm ci --ignore-scripts --no-fund --no-audit)
        fi
        cd "$tmp"
        PORT=0 NEKO_PATH=/duo node server.mjs > "$tmp/listen" &
        pid=$!
        for _ in {1..100}; do
            if [[ -s "$tmp/listen" ]]; then break; fi
            sleep 0.05
        done
        port=$(sed -n 's/.*127\.0\.0\.1:\([0-9]*\)$/\1/p' "$tmp/listen")
        [[ -n "$port" ]]
        "$tmp/test" "$port"
        ;;
    *) echo "Usage: Tests/DuoLink/run.sh [--relay]" >&2; exit 2 ;;
esac
