#!/bin/zsh
set -eu
umask 077
project="${0:A:h:h}"
cd "$project"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
for runtime in "${NVM_DIR:-$HOME/.nvm}"/versions/node/v*/bin(N/On); do
  if [[ -x "$runtime/node" ]] && "$runtime/node" -e 'process.exit(Number(process.versions.node.split(".")[0])>=22?0:1)'; then
    export PATH="$runtime:$PATH"
    break
  fi
done
if ! command -v node >/dev/null || [[ ! -x Deploy/node_modules/.bin/wrangler ]]; then
  echo 'Neko Insights requires Node 22+ and the dependencies from npm ci --prefix Deploy.'
  exit 1
fi
destination="${1:-$project/dist/private/Neko.html}"
node Tools/Insights/report.mjs "$destination"
if [[ "${NEKO_INSIGHTS_OPEN:-1}" == 1 ]]; then
  open "$destination"
fi
