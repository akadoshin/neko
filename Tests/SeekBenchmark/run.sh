#!/usr/bin/env bash
set -euo pipefail
bench=$(cd "$(dirname "$0")" && pwd)
baseline=${1:-}
laps=${LAPS:-3}
if [[ ! "$laps" =~ ^[1-9][0-9]*$ || ( -n "$baseline" && ! "$baseline" =~ ^[a-fA-F0-9]{7,40}$ ) ]]; then
  echo "Uso  LAPS=3 bash run.sh [hash]" >&2
  exit 2
fi
out=$(mktemp -d "${TMPDIR:-/tmp}/neko-seek.XXXXXXXX")
echo "Results in $out"
cd "$out"
ffmpeg -nostdin -v warning -f lavfi -i 'testsrc2=size=960x540:rate=24:duration=150' \
  -vf 'noise=alls=2:all_seed=104:allf=u' -an -c:v libx264 -threads 2 -preset superfast \
  -b:v 1500k -maxrate 1500k -bufsize 1800k -g 48 -keyint_min 48 -sc_threshold 0 \
  -pix_fmt yuv420p -movflags +faststart demo.mp4
for spec in '240:darkseagreen' '1440:darkslateblue'; do
  duration=${spec%%:*}
  color=${spec#*:}
  ffmpeg -nostdin -v warning -f lavfi -i "color=c=${color}:size=320x180:rate=12:duration=$duration" \
    -vf "drawbox=x=10:y=14:w=95:h=16:color=orange:t=fill:enable='lt(mod(t,1),0.5)'" \
    -an -c:v libx264 -threads 2 -preset ultrafast -crf 28 -g 24 -keyint_min 24 -sc_threshold 0 \
    -pix_fmt yuv420p -movflags +faststart "$duration.mp4"
done
for rev in "$baseline" work; do
  [[ -n "$rev" ]] || continue
  PAIR=0 node "$bench/measure.cjs" "$rev" "$laps"
  PAIR=1 node "$bench/measure.cjs" "$rev" 1
done
node "$bench/summarize.cjs" "$laps" "$baseline" >results.json
if [[ "${TEST_SWING:-0}" == 1 ]]; then
  VARIABLE=1 PAIR=0 node "$bench/measure.cjs" work 1
fi
echo "Medians and samples in $out/results.json"
