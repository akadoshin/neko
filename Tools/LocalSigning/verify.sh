#!/bin/bash
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
[[ $# == 1 && -d "$1/Contents" ]] || { echo "Usage: $0 path/to/Neko.app" >&2; exit 2; }
app=$(cd "$1" && pwd -P)
pin="$(dirname "$0")/Neko.crt"
temp=$(mktemp -d "${TMPDIR:-/tmp}/neko-verify.XXXXXXXX")
trap 'rm -r "$temp"' EXIT
openssl x509 -in "$pin" -outform DER -out "$temp/pin"
# SHA-1 is the fingerprint syntax used by macOS code requirements. Also
# compare every byte of the actual leaf certificate with the public pin.
fingerprint=$(shasum -a 1 "$temp/pin" | cut -c1-40)
verify() {
    local binary="$1" identity="$2" expected
    expected="identifier \"$identity\" and certificate root = H\"$fingerprint\""
    codesign --verify --strict --deep "-R=$expected" "$binary"
    codesign -d -r- "$binary" 2>&1 | grep -Fxi "designated => $expected" >/dev/null
    if [[ "$identity" != "$id" ]]; then
        codesign -dvv "$binary" 2>&1 | grep -E '^CodeDirectory .*flags=.*\(.*runtime.*\)' >/dev/null
    fi
    codesign --display --extract-certificates="$temp/leaf" "$binary" 2>/dev/null
    cmp -s "$temp/pin" "$temp/leaf0" || { echo "Unexpected signer for $identity" >&2; exit 1; }
    unlink "$temp/leaf0"
}
id=local.neko.jkanime
verify "$app/Contents/Helpers/NekoService" "$id.NekoService"
if [[ -e "$app/Contents/Helpers/NekoConverter" ]]; then
    verify "$app/Contents/Helpers/NekoConverter" "$id.NekoConverter"
fi
xpc="$app/Contents/XPCServices/$id.Keychain.xpc"
if [[ -e "$xpc" ]]; then verify "$xpc" "$id.Keychain"; fi
verify "$app" "$id"
echo 'Verified the pinned Neko release identity and embedded code.'
