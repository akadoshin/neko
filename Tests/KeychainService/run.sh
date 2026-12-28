#!/bin/bash
# Run in a logged-in macOS desktop session. Use the same pinned signer as LocalSigning.
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d "${TMPDIR:-/tmp}/neko-xpc.XXXXXXXX")
trap 'rm -rf "$scratch"' EXIT
export TMPDIR="$scratch"
Tools/LocalSigning/tool.sh "$scratch"
tool="$scratch/rcodesign"

# Both short-lived identities share a subject. Only the pinned leaf should work.
cat > "$scratch/profile.cnf" <<'CONF'
[req]
prompt = no
distinguished_name = subject
x509_extensions = v3
[subject]
CN = Neko XPC Test
[v3]
basicConstraints = critical,CA:FALSE
extendedKeyUsage = critical,codeSigning
keyUsage = critical,digitalSignature
subjectKeyIdentifier = hash
CONF
for identity in primary other; do
    prefix="$scratch/$identity"
    /usr/bin/openssl req -x509 -newkey rsa:2048 -config "$scratch/profile.cnf" -nodes -days 1 \
        -keyout "$prefix.raw" -out "$prefix.crt" >/dev/null 2>&1
    /usr/bin/openssl pkcs8 -topk8 -nocrypt -in "$prefix.raw" -out "$prefix.key"
done
leaf=$(/usr/bin/openssl x509 -in "$scratch/primary.crt" -noout -fingerprint -sha1 | cut -d= -f2 | tr -d :)
[[ "$leaf" =~ ^[[:xdigit:]]{40}$ ]]
printf 'let nekoCertificate = "%s"\n' "$leaf" > "$scratch/Signer.swift"
printf 'let probeID = "%s"\n' "$(uuidgen)" >> "$scratch/Signer.swift"

sign() {
    local identity="$1" bundle="$2"
    if [[ "$identity" == adhoc ]]; then
        codesign --force --sign - "$bundle" > "$scratch/sign.log" 2>&1 ||
            { tail -n 5 "$scratch/sign.log" >&2; exit 1; }
    else
        # Match LocalIdentity.sign, which enables hardened runtime on the XPC service.
        set --
        if [[ "$bundle" == *.xpc ]]; then set -- --code-signature-flags runtime; fi
        "$tool" -C /dev/null sign --timestamp-url none "$@" --exclude '**' \
            --pem-file "$scratch/$identity.crt" --pem-file "$scratch/$identity.key" "$bundle" > "$scratch/sign.log" 2>&1 ||
            { tail -n 5 "$scratch/sign.log" >&2; exit 1; }
    fi
    codesign --verify --deep --strict "$bundle"
}

code_hash() {
    codesign -dvvv "$1" 2>&1 | sed -n 's/^CDHash=//p'
}

bundle_id=local.neko.jkanime
service="Contents/XPCServices/$bundle_id.Keychain.xpc"
for build in A B; do
    app="$scratch/template-$build.app"
    mkdir -p "$app/Contents/MacOS"
    cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>Probe</string>
<key>CFBundleIdentifier</key><string>$bundle_id</string>
<key>CFBundleName</key><string>Probe</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
</dict></plist>
PLIST
    flag=FIRST_BUILD
    if [[ "$build" == B ]]; then flag=SECOND_BUILD; fi
    xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -O -D "$flag" \
        Tests/KeychainService/Host.swift Tools/KeychainService/Channel.swift "$scratch/Signer.swift" \
        -o "$app/Contents/MacOS/Probe"
    Tools/KeychainService/build.sh "$app" "$leaf"
done

probe() {
    local name="$1" build="$2" caller="$3" helper="$4" expected="$5" identifier="${6:-$bundle_id}"
    local app="$scratch/$name.app" actual
    ditto "$scratch/template-$build.app" "$app"
    plutil -replace CFBundleIdentifier -string "$identifier" "$app/Contents/Info.plist"
    sign "$helper" "$app/$service"
    sign "$caller" "$app"
    # Direct execution avoids registering either probe as the installed app.
    actual=$("$app/Contents/MacOS/Probe")
    [[ "$actual" == "$build $expected" ]] || { echo "FAIL $name got '$actual', expected '$build $expected'" >&2; exit 1; }
    echo "PASS $name"
}

probe first A primary primary -50
probe update B primary primary -50
before=$(code_hash "$scratch/first.app/$service")
after=$(code_hash "$scratch/update.app/$service")
[[ -n "$before" && "$before" == "$after" ]] || { echo "FAIL service CDHash changed" >&2; exit 1; }
[[ $(code_hash "$scratch/first.app") != $(code_hash "$scratch/update.app") ]] || { echo "FAIL host did not change" >&2; exit 1; }
echo "PASS stable service across distinct host builds"
# A new disposable Keychain record has a per-run UUID baked into both probes.
# Neither probe accepts a user-supplied account identifier or prints the bytes.
first="$scratch/first.app/Contents/MacOS/Probe"
updated="$scratch/update.app/Contents/MacOS/Probe"
"$first" store
trap '"$first" discard || true; rm -rf "$scratch"' EXIT
"$updated" read
"$updated" discard
trap 'rm -rf "$scratch"' EXIT
"$first" missing
echo "PASS real Keychain item across signed builds and removal"
"$first" legacy
trap '"$first" cleanup || true; rm -rf "$scratch"' EXIT
"$updated" blocked
"$first" cleanup
trap 'rm -rf "$scratch"' EXIT
echo "PASS protected legacy item returns locked without interaction"
probe wrongCaller A other primary -25291
probe adhocCaller A adhoc primary -25291
probe wrongIdentifier A primary primary -25291 "$bundle_id.unrelated"
probe wrongService A primary other -25291
probe adhocService A primary adhoc -25291
