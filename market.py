import json,os,re,time
from urllib.error import HTTPError,URLError
from urllib.parse import quote
from urllib.request import Request,urlopen
from rates import ssl_context

QUOTE_TTL=15
PROFILE_TTL=7*24*3600
_quotes={}
_profiles={}

def finnhub_key():
    return (os.environ.get('FINNHUB_API_KEY') or os.environ.get('FINNHUB_TOKEN') or '').strip()

def market_ready():
    return bool(finnhub_key())

def clean_symbol(symbol):
    text=str(symbol or '').strip().upper()
    if not re.fullmatch(r'[A-Z][A-Z0-9.-]{0,11}',text):
        raise ValueError('Use a US ticker such as AAPL.')
    return text

def finnhub_get(path):
    key=finnhub_key()
    if not key:
        raise RuntimeError('Finnhub is not configured. Add FINNHUB_API_KEY.')
    url='https://finnhub.io/api/v1'+path+('&' if '?' in path else '?')+'token='+quote(key)
    req=Request(url,headers={'Accept':'application/json','User-Agent':'Cove/1.0'})
    try:
        with urlopen(req,timeout=12,context=ssl_context()) as res:
            return json.loads(res.read().decode())
    except HTTPError as err:
        if err.code in (401,403):
            raise ValueError('Finnhub rejected the API key.')
        if err.code==429:
            raise ValueError('Finnhub rate limit reached. Try again shortly.')
        raise ValueError('Finnhub request failed.')
    except URLError:
        raise ValueError('Finnhub is unavailable.')

def quote_one(symbol):
    symbol=clean_symbol(symbol)
    now=time.time()
    cached=_quotes.get(symbol)
    if cached and now-cached[0]<QUOTE_TTL:
        return cached[1]
    data=finnhub_get('/quote?symbol='+quote(symbol)) or {}
    price=float(data.get('c') or 0)
    if price<=0:
        raise ValueError(symbol+' has no live Finnhub price.')
    item={
        'symbol':symbol,
        'price':round(price,4),
        'change':round(float(data.get('d') or 0),4),
        'changePct':round(float(data.get('dp') or 0),4),
        'high':round(float(data.get('h') or 0),4),
        'low':round(float(data.get('l') or 0),4),
        'open':round(float(data.get('o') or 0),4),
        'prev':round(float(data.get('pc') or 0),4),
        'time':int(data.get('t') or 0),
    }
    _quotes[symbol]=(now,item)
    return item

def profile_one(symbol):
    symbol=clean_symbol(symbol)
    now=time.time()
    cached=_profiles.get(symbol)
    if cached and now-cached[0]<PROFILE_TTL:
        return cached[1]
    try:
        data=finnhub_get('/stock/profile2?symbol='+quote(symbol)) or {}
    except ValueError:
        data={}
    item={
        'symbol':symbol,
        'name':data.get('name') or symbol,
        'industry':data.get('finnhubIndustry') or 'Uncategorized',
        'exchange':data.get('exchange') or '',
        'currency':data.get('currency') or 'USD',
    }
    if data.get('name') or data.get('finnhubIndustry'):
        _profiles[symbol]=(now,item)
    return item

def market_snapshot(symbols):
    if not market_ready():
        raise RuntimeError('Finnhub is not configured. Add FINNHUB_API_KEY.')
    found=[]
    errors=[]
    seen=set()
    for raw in symbols:
        if not str(raw or '').strip():
            continue
        try:
            symbol=clean_symbol(raw)
        except ValueError as err:
            errors.append(str(err))
            continue
        if symbol in seen:
            continue
        seen.add(symbol)
        try:
            quote_row=quote_one(symbol)
            profile=profile_one(symbol)
            found.append({**quote_row,**profile,'symbol':symbol})
        except Exception as err:
            errors.append(str(err) or (symbol+' quote unavailable'))
    if not found and errors:
        raise ValueError(errors[0])
    return {'configured':True,'source':'Finnhub','updated':int(time.time()),'quotes':found,'errors':errors}
