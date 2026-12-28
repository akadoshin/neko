#!/bin/bash
# Compile the shipped code paths without running the apps or using signing credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/neko-analysis.XXXXXXXX")
trap 'rm -rf "$out"' EXIT
xcodebuild -version
xcrun swiftc -version

# The development build omits Sparkle and the Keychain bridge. Use the pinned
# SDK and public certificate to compile those paths without packaging a release.
sdk=$(Tools/sparkle.sh)
pin=$(openssl x509 -in Tools/LocalSigning/Neko.crt -outform DER | shasum -a 1 | cut -c1-40)
printf 'let nekoCertificate = "%s"\n' "$pin" > "$out/Signer.swift"
# Extract each module in one frontend invocation. Per-file compilation makes the
# tracer repeatedly process the same SwiftUI dependencies on hosted machines.
swift=(xcrun swiftc -whole-module-optimization -Onone -swift-version 5 -target arm64-apple-macos14.0)
echo "Compiling the Keychain service and signing tool"
Tools/KeychainService/build.sh "$out/Neko.app" "$pin"
"${swift[@]}" -module-name NekoLocalSigning Tools/LocalSigning/{Identity,main}.swift -o "$out/NekoLocalSigning"
echo "Compiling the Mac service"
"${swift[@]}" -parse-as-library -D NEKO_SERVICE Service/*.swift \
  Sources/{Editorial,SecondOpinion}.swift -o "$out/NekoService"
echo "Compiling the Mac app with the updater enabled"
"${swift[@]}" -parse-as-library -D NEKO_ACCOUNT_BRIDGE -D NEKO_UPDATES \
  -F "$sdk" -framework Sparkle Tools/KeychainService/Channel.swift "$out/Signer.swift" \
  Sources/*.swift -o "$out/Neko"

echo "Compiling the iPhone app and widget"
xcodebuild -quiet -project Neko.xcodeproj -scheme Neko \
  -configuration Debug -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$out/ios" ARCHS=arm64 ONLY_ACTIVE_ARCH=NO \
  SWIFT_COMPILATION_MODE=wholemodule SWIFT_OPTIMIZATION_LEVEL=-Onone \
  CODE_SIGNING_ALLOWED=NO COMPILATION_CACHE_ENABLE_CACHING=NO \
  SWIFT_ENABLE_COMPILE_CACHE=NO SWIFT_USE_INTEGRATED_DRIVER=NO build
