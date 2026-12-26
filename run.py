from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError,URLError
from urllib.parse import parse_qs,urlparse
from urllib.request import Request,urlopen
import json,os,subprocess,webbrowser
from auth import auth_base,bearer_user
from db import ensure_schema,load_book,load_env,read_json,save_book
from market import market_ready,market_snapshot
from quotes import quote_symbols
from rates import live_rates,ssl_context
ROOT=Path(__file__).parent
os.chdir(ROOT)
load_env()
PORT=int(os.environ.get('PORT') or 8765)
HOST='0.0.0.0' if os.environ.get('PORT') else '127.0.0.1'
DEPLOYED=bool(os.environ.get('PORT'))
DIST=ROOT/'dist'
AUTH_METHODS=('GET','POST','PUT','PATCH','DELETE')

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

def local_http():
    return not DEPLOYED

def cookie_name(name):
    if name.startswith('__Secure-'):
        return name[9:]
    if name.startswith('__Host-'):
        return name[7:]
    return name

def rewrite_cookie(value):
    parts=[]
    for index,part in enumerate(value.split(';')):
        item=part.strip()
        low=item.lower()
        if low.startswith('domain='):
            continue
        if local_http() and low in ('secure','partitioned'):
            continue
        if local_http() and low=='samesite=none':
            parts.append('SameSite=Lax')
            continue
        if index==0 and local_http() and '=' in item:
            name,rest=item.split('=',1)
            item=cookie_name(name)+'='+rest
        parts.append(item)
    return '; '.join(parts)

def restore_cookie_header(value):
    if not local_http() or not value:
        return value
    restored=[]
    for part in value.split(';'):
        item=part.strip()
        if '=' not in item:
            restored.append(item)
            continue
        name,rest=item.split('=',1)
        if name.startswith('neon-auth.') or name.startswith('better-auth.'):
            name='__Secure-'+name
        restored.append(name+'='+rest)
    return '; '.join(restored)

class Local(SimpleHTTPRequestHandler):
    def host_ok(self):
        return True if DEPLOYED else self.headers.get('Host')==f'127.0.0.1:{PORT}'
    def send_head(self):
        if not self.host_ok():
            return self.send_error(404)
        path=urlparse(self.path).path
        if path=='/api/auth/config':
            return self.handle_auth_config()
        if path=='/api/book':
            return self.handle_book()
        if path=='/api/rates':
            return self.handle_rates()
        if path=='/api/quotes':
            return self.handle_quotes()
        if path=='/api/market':
            return self.handle_market()
        if path.startswith('/api/auth/'):
            return self.proxy_auth()
        target=DIST/('index.html' if path=='/' else path.lstrip('/'))
        if path!='/' and (not str(target.resolve()).startswith(str(DIST.resolve())) or not target.is_file()):
            return self.send_error(404)
        self.path='/'+str(target.relative_to(ROOT))
        return super().send_head()
    def do_PUT(self):
        if not self.host_ok():
            return self.send_error(404)
        path=urlparse(self.path).path
        if path=='/api/book':
            return self.handle_book()
        if path.startswith('/api/auth/'):
            return self.proxy_auth()
        return self.send_error(404)
    def do_POST(self):
        if self.host_ok() and urlparse(self.path).path.startswith('/api/auth/'):
            return self.proxy_auth()
        return self.send_error(404)
    def do_PATCH(self):
        if self.host_ok() and urlparse(self.path).path.startswith('/api/auth/'):
            return self.proxy_auth()
        return self.send_error(404)
    def do_DELETE(self):
        if self.host_ok() and urlparse(self.path).path.startswith('/api/auth/'):
            return self.proxy_auth()
        return self.send_error(404)
    def handle_auth_config(self):
        if self.command!='GET':
            return self.send_error(405)
        if not auth_base():
            return self.json_body(503,{'error':'Neon Auth is not configured.'})
        host=self.headers.get('Host') or f'127.0.0.1:{PORT}'
        scheme='https' if DEPLOYED else 'http'
        return self.json_body(200,{'url':f'{scheme}://{host}/api/auth'})
    def proxy_auth(self):
        base=auth_base()
        if not base:
            return self.json_body(503,{'error':'Neon Auth is not configured.'})
        if self.command not in AUTH_METHODS:
            return self.send_error(405)
        parsed=urlparse(self.path)
        suffix=parsed.path[len('/api/auth'):] or '/'
        target=base+suffix+(('?'+parsed.query) if parsed.query else '')
        length=int(self.headers.get('Content-Length') or 0)
        body=self.rfile.read(length) if length else None
        req=Request(target,data=body,method=self.command)
        for key in ('Content-Type','Cookie','Authorization','Accept','Origin'):
            if self.headers.get(key):
                value=restore_cookie_header(self.headers[key]) if key=='Cookie' else self.headers[key]
                req.add_header(key,value)
        try:
            with urlopen(req,timeout=20,context=ssl_context()) as res:
                self.relay_auth(res.status,res.headers,res.read())
        except HTTPError as err:
            self.relay_auth(err.code,err.headers,err.read())
        except URLError:
            self.json_body(502,{'error':'Could not reach Neon Auth.'})
    def relay_auth(self,status,headers,payload):
        self.send_response(status)
        cookies=headers.get_all('Set-Cookie') if hasattr(headers,'get_all') else None
        if cookies is None:
            cookie=headers.get('Set-Cookie')
            cookies=[cookie] if cookie else []
        for key,value in headers.items():
            low=key.lower()
            if low in ('transfer-encoding','content-length','connection','content-encoding','set-cookie'):
                continue
            if low=='location' and value.startswith(auth_base()):
                value='/api/auth'+value[len(auth_base()):]
            self.send_header(key,value)
        for cookie in cookies:
            self.send_header('Set-Cookie',rewrite_cookie(cookie))
        self.send_header('Content-Length',str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)
    def handle_book(self):
        mode=(parse_qs(urlparse(self.path).query).get('mode') or [''])[0]
        try:
            user=None
            if mode=='personal':
                try:
                    user=bearer_user(self)
                except Exception:
                    return self.json_body(401,{'error':'Sign in to open your finances.'})
                if not user:
                    return self.json_body(401,{'error':'Sign in to open your finances.'})
            if self.command=='GET':
                body=load_book(mode,user)
            elif self.command=='PUT':
                body=save_book(mode,read_json(self),user)
            else:
                return self.send_error(405)
            self.json_body(200,body)
        except Exception as err:
            self.json_body(400,{'error':str(err)})
    def handle_rates(self):
        if self.command!='GET':
            return self.send_error(405)
        try:
            self.json_body(200,live_rates())
        except Exception as err:
            self.json_body(502,{'error':str(err) or 'Live rates unavailable'})
    def handle_market(self):
        if self.command!='GET':
            return self.send_error(405)
        raw=(parse_qs(urlparse(self.path).query).get('symbols') or [''])[0]
        symbols=[part.strip() for part in raw.split(',') if part.strip()]
        if not symbols:
            return self.json_body(200,{'configured':market_ready(),'source':'Finnhub'})
        if len(symbols)>30:
            return self.json_body(400,{'error':'Enter up to 30 tickers.'})
        if not market_ready():
            return self.json_body(503,{'configured':False,'error':'Finnhub is not configured. Add FINNHUB_API_KEY.'})
        try:
            self.json_body(200,market_snapshot(symbols))
        except Exception as err:
            self.json_body(502,{'error':str(err) or 'Live Finnhub prices unavailable'})
    def handle_quotes(self):
        if self.command!='GET':
            return self.send_error(405)
        raw=(parse_qs(urlparse(self.path).query).get('symbols') or [''])[0]
        symbols=[part.strip() for part in raw.split(',') if part.strip()]
        if not symbols or len(symbols)>20:
            return self.json_body(400,{'error':'Enter one US ticker, or up to 20.'})
        try:
            if market_ready():
                snap=market_snapshot(symbols)
                quotes=[{'symbol':row['symbol'],'name':row.get('name') or row['symbol'],'exchange':row.get('exchange') or 'US','currency':row.get('currency') or 'USD','price':row['price']} for row in snap.get('quotes') or []]
                if not quotes and snap.get('errors'):
                    raise ValueError(snap['errors'][0])
                return self.json_body(200,{'quotes':quotes,'errors':snap.get('errors') or [],'source':'Finnhub'})
            self.json_body(200,quote_symbols(symbols))
        except Exception as err:
            self.json_body(502,{'error':str(err) or 'Live quotes unavailable'})
    def json_body(self,status,body):
        payload=json.dumps(body).encode()
        self.send_response(status)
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
