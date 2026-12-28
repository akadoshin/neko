#!/bin/bash
set -euo pipefail
[[ $# == 1 && -d "$1/Contents" ]] || { echo "Usage: $0 path/to/Neko.app" >&2; exit 2; }
exec "$(dirname "$0")/run.sh" sign "$(cd "$1" && pwd -P)"
