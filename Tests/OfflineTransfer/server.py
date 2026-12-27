"""Datos ficticios de pruebas. Escucha únicamente en la interfaz de retorno."""
import http.server,pathlib,sys,time

root=pathlib.Path(sys.argv[1])
video=(root/'fixture.mp4').read_bytes()
class LocalVideo(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.headers.get('Cookie') or self.headers.get('Authorization') or self.headers.get('Referer'):
            self.send_error(400)
            return
        case=self.path.split('?')[0][1:]
        if case=='signed' and self.path!='/signed?example=A%2FB&n=7':
            self.send_error(400)
            return
        if case=='redirect':
            self.send_response(302)
            self.send_header('Location','/video')
            self.end_headers()
            return
        if case=='failed':
            self.send_error(404)
            return
        if case=='audio':body=(root/'audio.mp4').read_bytes()
        elif case in ('fake','html'):body=b'<html>Sin video</html>'
        elif case=='broken':body=video[:256]
        else:body=video
        self.send_response(206 if case=='partial' else 200)
        mime={'html':'text/html','hls':'application/vnd.apple.mpegurl','signed':'application/octet-stream'}
        self.send_header('Content-Type',mime.get(case,'video/mp4; charset=binary'))
        size={'huge':1<<34,'truncated':len(body)+1024}.get(case,len(body))
        if case!='unsized': self.send_header('Content-Length',str(size))
        if case=='ambiguous':self.send_header('Content-Length','32')
        if case=='encoded':self.send_header('Content-Encoding','gzip')
        self.end_headers()
        if case in ('huge','hls','ambiguous','encoded','unsized','partial'):return
        try:
            if case=='slow':
                for start in range(0,len(body),8192):
                    self.wfile.write(body[start:start+8192])
                    self.wfile.flush()
                    time.sleep(.02)
            else:self.wfile.write(body)
        except (BrokenPipeError,ConnectionResetError):pass
with http.server.ThreadingHTTPServer(('127.0.0.1',0),LocalVideo) as server:
    (root/'port').write_text(str(server.server_address[1]))
    server.serve_forever()
