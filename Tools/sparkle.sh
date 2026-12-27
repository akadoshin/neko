#!/bin/bash
# Always unpack a verified archive, even when a cached copy exists.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd -P)
version=2.11.1
digest=d1ab0b72bb04127d1bc3c530a65521a69399149c772d18937e4b5a18a73ade98
dir="$root/dist/sparkle-$version"
mkdir -p "$dir"
temp=$(mktemp -d "$dir/.extract.XXXXXX")
trap 'rm -rf "$temp"' EXIT
if [[ ! -f "$dir/package.tar.xz" ]]; then
    curl -fLsS --proto '=https' --proto-redir '=https' --retry 3 \
        "https://github.com/sparkle-project/Sparkle/releases/download/$version/Sparkle-$version.tar.xz" -o "$temp/download"
    mv "$temp/download" "$dir/package.tar.xz"
fi
cp "$dir/package.tar.xz" "$temp/package"
(cd "$temp" && echo "$digest  package" | shasum -a 256 -c - >&2)
tar -xf "$temp/package" -C "$temp" Sparkle.framework bin LICENSE
codesign --verify --deep --strict "$temp/Sparkle.framework"
for name in Sparkle.framework bin LICENSE; do
    rm -rf "$dir/$name"
    mv "$temp/$name" "$dir/$name"
done
echo "$dir"
