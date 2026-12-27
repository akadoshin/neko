import http.server
import pathlib
import sys
import time

base = pathlib.Path(sys.argv[1])
video = base / 'video.mp4'
log = base / 'requests'
log.touch()

class Fixture(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def request_method(self):
        with log.open('a') as fp:
            fp.write(self.command + '\n')
        if self.path.split('?')[0] != '/video.mp4':
            self.send_error(403)
            return
        self.send_response(200)
        self.send_header('Content-Type', 'video/mp4')
        self.send_header('Content-Length', str(video.stat().st_size))
        self.end_headers()
        if self.command == 'GET':
            try:
                with video.open('rb') as fp:
                    while chunk := fp.read(32768):
                        self.wfile.write(chunk)
                        time.sleep(.014)
            except (BrokenPipeError, ConnectionResetError):
                pass

    do_GET = request_method
    do_HEAD = request_method

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Fixture)
print(server.server_port)
server.serve_forever()
