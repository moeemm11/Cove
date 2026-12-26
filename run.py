from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs,urlparse
import json,os,webbrowser
from db import load_book,load_env,read_json,save_book
os.chdir(Path(__file__).parent)
load_env()
STATIC=('/','/index.html','/style.css','/app.js','/model.js')
class Local(SimpleHTTPRequestHandler):
    def send_head(self):
        if self.headers.get('Host')!='127.0.0.1:8765':
            return self.send_error(404)
        path=urlparse(self.path).path
        if path=='/api/book':
            return self.handle_book()
        if path not in STATIC:
            return self.send_error(404)
        return super().send_head()
    def do_PUT(self):
        if self.headers.get('Host')!='127.0.0.1:8765' or urlparse(self.path).path!='/api/book':
            return self.send_error(404)
        self.handle_book()
    def handle_book(self):
        mode=(parse_qs(urlparse(self.path).query).get('mode') or [''])[0]
        try:
            if self.command=='GET':
                body=load_book(mode)
            elif self.command=='PUT':
                body=save_book(mode,read_json(self))
            else:
                return self.send_error(405)
            payload=json.dumps(body).encode()
            self.send_response(200)
            self.send_header('Content-Type','application/json')
            self.send_header('Content-Length',str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        except Exception as err:
            payload=json.dumps({'error':str(err)}).encode()
            self.send_response(400)
            self.send_header('Content-Type','application/json')
            self.send_header('Content-Length',str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
    def end_headers(self):
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'")
        super().end_headers()
server=ThreadingHTTPServer(('127.0.0.1',8765),Local)
url='http://127.0.0.1:8765'
print(url,flush=True)
if __name__ == '__main__' and not os.getenv('COVE_HEADLESS'): webbrowser.open(url)
server.serve_forever()
