import http.server
import os
import re
import sys

class Episode(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/episode.mp4":
            self.send_error(404)
            return
        match = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
        if not match:
            self.send_error(400)
            return
        total = os.stat(sys.argv[1]).st_size
        begin = int(match[1])
        end = min(total - 1, int(match[2] or total - 1))
        if begin > end:
            self.send_error(416)
            return
        self.send_response(206)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("ETag", '"media"')
        self.send_header("Content-Range", f"bytes {begin}-{end}/{total}")
        self.send_header("Content-Length", str(end - begin + 1))
        self.end_headers()
        with open(sys.argv[1],"rb") as video:
            video.seek(begin)
            try:
                while begin <= end:
                    block = video.read(min(65536,end-begin+1))
                    if not block:
                        break
                    self.wfile.write(block)
                    begin += len(block)
            except (BrokenPipeError,ConnectionResetError):
                pass

with http.server.ThreadingHTTPServer(("127.0.0.1",0),Episode) as server:
    with open(sys.argv[2],"w") as port:
        port.write(str(server.server_port))
    server.serve_forever()
