from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs,urlparse
import json,os,subprocess,webbrowser
from db import ensure_schema,load_book,load_env,read_json,save_book
from rates import live_rates
ROOT=Path(__file__).parent
os.chdir(ROOT)
load_env()
PORT=int(os.environ.get('PORT') or 8765)
HOST='0.0.0.0' if os.environ.get('PORT') else '127.0.0.1'
DEPLOYED=bool(os.environ.get('PORT'))
DIST=ROOT/'dist'

def ensure_frontend():
    index=DIST/'index.html'
    newest=0
    for path in [ROOT/'src',ROOT/'index.html',ROOT/'model.js',ROOT/'vite.config.js']:
        if path.is_file():
            newest=max(newest,path.stat().st_mtime)
        elif path.is_dir():
            for child in path.rglob('*'):
                if child.is_file():
                    newest=max(newest,child.stat().st_mtime)
    if index.exists() and index.stat().st_mtime>=newest:
        return
    if not (ROOT/'node_modules'/'vite').exists():
        raise SystemExit('Frontend build is missing. Run npm install && npm run build.')
    subprocess.check_call(['npm','run','build'],cwd=ROOT)

class Local(SimpleHTTPRequestHandler):
    def host_ok(self):
        return True if DEPLOYED else self.headers.get('Host')==f'127.0.0.1:{PORT}'
    def send_head(self):
        if not self.host_ok():
            return self.send_error(404)
        path=urlparse(self.path).path
        if path=='/api/book':
            return self.handle_book()
        if path=='/api/rates':
            return self.handle_rates()
        target=DIST/('index.html' if path=='/' else path.lstrip('/'))
        if path!='/' and (not str(target.resolve()).startswith(str(DIST.resolve())) or not target.is_file()):
            return self.send_error(404)
        self.path='/'+str(target.relative_to(ROOT))
        return super().send_head()
    def do_PUT(self):
        if not self.host_ok() or urlparse(self.path).path!='/api/book':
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
    def handle_rates(self):
        if self.command!='GET':
            return self.send_error(405)
        try:
            payload=json.dumps(live_rates()).encode()
            self.send_response(200)
        except Exception as err:
            payload=json.dumps({'error':str(err) or 'Live rates unavailable'}).encode()
            self.send_response(502)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)
    def end_headers(self):
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'")
        super().end_headers()
ensure_schema()
ensure_frontend()
server=ThreadingHTTPServer((HOST,PORT),Local)
url=f'http://127.0.0.1:{PORT}'
print(url if not DEPLOYED else f'listening on {HOST}:{PORT}',flush=True)
if __name__ == '__main__' and not DEPLOYED and not os.getenv('COVE_HEADLESS'): webbrowser.open(url)
server.serve_forever()
