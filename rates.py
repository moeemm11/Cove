import json,ssl
from pathlib import Path
from urllib.request import Request,urlopen

CODES=('SGD','EGP','USD')
URL='https://open.er-api.com/v6/latest/AED'

def ssl_context():
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        pass
    ctx=ssl.create_default_context()
    if ctx.cert_store_stats().get('x509_ca'):
        return ctx
    for path in ('/etc/ssl/cert.pem','/private/etc/ssl/cert.pem'):
        if Path(path).exists():
            return ssl.create_default_context(cafile=path)
    return ctx

def live_rates():
    req=Request(URL,headers={'User-Agent':'Cove/1.0','Accept':'application/json'})
    with urlopen(req,timeout=12,context=ssl_context()) as res:
        data=json.loads(res.read().decode())
    if data.get('result')!='success' or data.get('base_code')!='AED':
        raise ValueError('Live rates unavailable')
    rates=data.get('rates') or {}
    fx={'AED':1}
    for code in CODES:
        per=float(rates[code])
        if not per>0:
            raise ValueError('Live rates unavailable')
        fx[code]=round(1/per,8)
    return {'fx':fx,'source':'ExchangeRate-API','updated':data.get('time_last_update_utc') or ''}
