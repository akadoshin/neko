"""Use loopback traffic to distinguish network blocking from hidden elements."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import subprocess
import sys
import threading


class Server(BaseHTTPRequestHandler):
    def do_GET(self):
        self.server.seen.append(self.path)
        if self.path == '/redirect':
            self.send_response(302)
            self.send_header('Location', '/ads/redirected.mp4')
            self.end_headers()
            return
        if self.path.endswith('/video.mp4'):
            movie = self.server.movie
            region = re.fullmatch(r'bytes=(\d+)-(\d*)', self.headers.get('Range', ''))
            if region:
                start = int(region.group(1))
                last = min(int(region.group(2) or len(movie)-1), len(movie)-1)
                self.send_response(206)
                self.send_header('Content-Range', f'bytes {start}-{last}/{len(movie)}')
                movie = movie[start:last+1]
            else:
                self.send_response(200)
            self.send_header('Content-Type', 'video/mp4')
            self.send_header('Accept-Ranges', 'bytes')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(movie)))
            self.end_headers()
            self.wfile.write(movie)
            return
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(b'<!doctype html><title>Filter check</title>')

    def log_message(self, *args):
        pass


with ThreadingHTTPServer(('127.0.0.1', 0), Server) as server:
    server.seen = []
    server.movie = Path(sys.argv[2]).read_bytes()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    result = subprocess.run([sys.argv[1], f'http://127.0.0.1:{server.server_port}/'], timeout=35)
    server.shutdown()
    if result.returncode:
        print(server.seen)
        sys.exit(1)
    assert server.seen.count('/episode.m3u8') == 2, server.seen
    assert server.seen.count('/redirect') == 2, server.seen
    assert '/ads/redirected.mp4' not in server.seen, server.seen
    assert server.seen.count('/clean/video.mp4') >= 2, server.seen
    assert '/preroll/video.mp4' not in server.seen, server.seen
    print('Both WebKit modes blocked the redirected ad before contacting its endpoint.')
