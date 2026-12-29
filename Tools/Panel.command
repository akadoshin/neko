#!/bin/zsh
set -eu
# Optional bookmark. This shortcut never creates or exchanges credentials.
site=$(/usr/bin/plutil -extract vars.SITE raw -o - "${0:A:h:h}/Deploy/console.jsonc")
[[ "$site" == https://* ]] || exit 1
exec /usr/bin/open "$site/"
