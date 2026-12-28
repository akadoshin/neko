#!/bin/bash
# One-time setup only. Signing never creates or rotates a credential.
set -euo pipefail
case "${1:-}" in
    '') exec "$(dirname "$0")/run.sh" setup ;;
    --restore-public) exec "$(dirname "$0")/run.sh" restore-public ;;
    *) echo "Usage: $0 [--restore-public]" >&2; exit 2 ;;
esac
