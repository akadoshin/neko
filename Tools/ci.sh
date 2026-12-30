#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

for script in Web/*.js Web/assets/*.js Web/alerts/*.js Tests/Web/RoomPush.cjs Tests/PushUI.cjs Tools/release.mjs Tests/*/Harness.js; do
  node --check "$script"
done

python3 -B Tests/ExploreEvidence.py

# These integration suites need a running local Worker. Keep them in the
# separate API test run and include new unit suites by default.
worker_tests=()
for suite in Deploy/tests/*.test.mjs; do
  case "${suite##*/}" in
    backend.test.mjs|duo.test.mjs|household.test.mjs|pair.test.mjs|social.test.mjs|watch-integration.test.mjs) continue ;;
  esac
  worker_tests+=("$suite")
done

NEKO_TEST_API=http://127.0.0.1:8753 node --test --test-concurrency=2 --test-reporter=spec \
  Tests/*.test.cjs Tests/*/*.test.cjs Tools/*.test.mjs Tools/Insights/*.test.mjs \
  Relay/*.test.mjs "${worker_tests[@]}"
