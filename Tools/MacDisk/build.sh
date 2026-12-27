#!/bin/bash
set -euo pipefail
tools=$(cd "$(dirname "$0")" && pwd -P)
action=build
if [[ ${1:-} == --verify ]]; then
    action=verify
    shift
fi
if [[ $# != 2 || ! -d "$1/Contents" || "$2" != /*.dmg ]]; then
    echo "Usage: $0 [--verify] path/to/Neko.app /absolute/path/to/Neko-version-Mac.dmg" >&2
    exit 2
fi
if [[ "$action" == build && ( -e "$2" || -L "$2" ) ]]; then
    echo "Refusing to overwrite $2" >&2
    exit 1
fi

# These two pure Python wheels only edit the Finder metadata on the image.
temp=$(mktemp -d "${TMPDIR:-/tmp}/NekoMacDisk.XXXXXXXX")
trap 'rm -rf "$temp"' EXIT
/usr/bin/python3 -I -m venv "$temp/venv"
python="$temp/venv/bin/python"
"$python" -I -m pip --disable-pip-version-check install --quiet --no-input \
    --only-binary :all: --require-hashes -r "$tools/requirements.txt"
"$python" -I "$tools/package.py" "$action" "$1" "$2"
