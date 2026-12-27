#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
python3 -B Tests/CastTab/test.py
