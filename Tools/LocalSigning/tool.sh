#!/bin/bash
# Extract a private, verified copy for each invocation. Never use PATH to find the signer.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
target=${1:?Specify an empty scratch directory}
cache="$PWD/../../dist/local-signing"
archive=apple-codesign-0.29.0-aarch64-apple-darwin.tar.gz
sha=d1a532150adaf90048260d76359261aa716abafc45c53c5dc18845029184334a
mkdir -p "$cache"
if [[ ! -f "$cache/$archive" ]]; then
    /usr/bin/curl -fLsS --proto '=https' --proto-redir '=https' --retry 3 \
      "https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign/0.29.0/$archive" -o "$target/download"
    (cd "$target" && echo "$sha  download" | /usr/bin/shasum -a 256 -c - >&2)
    mv "$target/download" "$cache/$archive"
fi
cp "$cache/$archive" "$target/package"
(cd "$target" && echo "$sha  package" | /usr/bin/shasum -a 256 -c - >&2)
/usr/bin/tar -xOf "$target/package" "${archive%.tar.gz}/rcodesign" > "$target/rcodesign"
chmod 500 "$target/rcodesign"
