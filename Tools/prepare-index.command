#!/bin/zsh
# La actualización se prepara fuera de la aplicación instalada y se verifica antes de publicarla.
set -euo pipefail
input=${1:-}
if [[ -n "$input" ]]; then input=${input:A}; fi
cd "${0:A:h}/.."
temp=$(mktemp -d "$PWD/Tools/.index.XXXXXXXX")
trap 'rm -rf -- "$temp"' EXIT
version=2026-27
sha=5672cef0fd729a7f7810fc9cf7d54007612aee83fbcf44dd370359c82db6373a
if [[ $# -eq 0 ]]; then
  curl --proto '=https' --proto-redir '=https' --max-time 90 --fail --show-error --silent --location \
    "https://github.com/manami-project/anime-offline-database/releases/download/$version/anime-offline-database-minified.json.zst" -o "$temp/data.zst"
elif [[ $# -eq 1 ]]; then
  cp "$input" "$temp/data.zst"
else
  print -u2 'Se acepta como máximo la ruta de una copia .zst de la versión documentada.'
  exit 1
fi
[[ $(shasum -a 256 "$temp/data.zst" | cut -d' ' -f1) == $sha ]] || { print -u2 'El archivo no coincide con la edición fijada.'; exit 1; }
zstd -dq "$temp/data.zst" -o "$temp/input.json"
python3 Tools/index.py "$temp/input.json" "$temp/public.sqlite"
xcrun swiftc -O -parse-as-library Tools/Vectorize.swift -o "$temp/encode"
"$temp/encode" "$temp/public.sqlite"
python3 - "$temp/public.sqlite" <<'PY'
import sqlite3,sys
db=sqlite3.connect(sys.argv[1])
assert db.execute('PRAGMA integrity_check').fetchall()==[('ok',)]
meta=dict(db.execute('SELECT * FROM meta'))
for name in ('cards','names','concepts','facts'):
    assert int(meta[name])==db.execute('SELECT COUNT(*) FROM '+name).fetchone()[0]
assert int(meta['cards'])>30000 and int(meta['dimension'])>0
assert int(meta['facts'])>20000
assert not db.execute('PRAGMA foreign_key_check').fetchone()
assert not db.execute("""SELECT 1 FROM facts f JOIN cards c USING(id)
    WHERE f.kind<>c.kind OR f.yr<>c.yr OR f.minutes<>c.minutes
       OR f.episodes<0 OR f.origin NOT IN ('jp','cn','unknown')
       OR (f.poster<>'' AND f.poster NOT LIKE 'https://cdn.myanimelist.net/images/anime/%'
           AND f.poster NOT LIKE 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/%') LIMIT 1""").fetchone()
assert not db.execute('SELECT 1 FROM concepts WHERE vec IS NULL OR length(vec)<>? LIMIT 1',(int(meta['dimension']),)).fetchone()
assert db.execute('SELECT COUNT(*) FROM words').fetchone()[0]==int(meta['cards'])
assert int(meta['concepts'])==db.execute('SELECT COUNT(DISTINCT flavor) FROM cards WHERE flavor>0').fetchone()[0]
assert 'ODbL' in open('Resources/NekoIndex.LICENSE').read()
PY
mv "$temp/public.sqlite" Resources/NekoIndex.sqlite
echo 'Índice generado. Ejecuta Tests/Knowledge.command antes de compilar la aplicación.'
