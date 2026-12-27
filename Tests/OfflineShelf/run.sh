#!/bin/zsh
set -euo pipefail
cd "${0:A:h}/../.."
workdir=$(mktemp -d "${TMPDIR:-/tmp}/neko-shelf.XXXXXXXX")
pid=''
cleanup(){
  if [[ -n "$pid" ]]; then
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
  rm -rf -- "$workdir"
}
trap cleanup EXIT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -D CHECKS Sources/{NekoLanguage,OfflineTransfer,OfflineShelf}.swift Tests/OfflineShelf/Test.swift -o "$workdir/test"
ffmpeg -nostdin -v error -f lavfi -i 'testsrc2=size=480x270:rate=24:duration=30' -an -c:v libx264 -preset ultrafast -g 24 -pix_fmt yuv420p -movflags +faststart "$workdir/original.mp4"
python3 -B -u - "$workdir/original.mp4" > "$workdir/port" <<'PY' &
import http.server,sys,os,time
class Videos(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        if self.path.split('?')[0] not in ['/slow.mp4','/full.mp4']:
            self.send_error(404); return
        self.send_response(200)
        self.send_header('Content-Length',str(os.stat(sys.argv[1]).st_size))
        self.send_header('Content-Type','video/mp4')
        self.end_headers()
        try:
            with open(sys.argv[1],'rb') as fp:
                while chunk:=fp.read(32768):
                    self.wfile.write(chunk)
                    if self.path.startswith('/slow.mp4'):time.sleep(.013)
        except (BrokenPipeError,ConnectionResetError): pass
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),Videos)
print(s.server_port)
s.serve_forever()
PY
pid=$!
for _ in {1..100};do
  if [[ -s "$workdir/port" ]];then break;fi
  sleep 0.05
done
test -s "$workdir/port"
"$workdir/test" "$workdir" "$(cat "$workdir/port")"
