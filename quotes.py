import json,re
from urllib.parse import quote
from urllib.request import Request,urlopen
from rates import ssl_context

NASDAQ={'NMS','NGM','NCM','NAS','NasdaqGS','NasdaqGM','NasdaqCM'}
NYSE={'NYQ','NYSE','NYS','ASE','PCX','BTS'}
US=NASDAQ|NYSE

def clean_symbol(symbol):
    text=str(symbol or '').strip().upper()
    if not re.fullmatch(r'[A-Z][A-Z0-9.-]{0,9}',text):
        raise ValueError('Use a US ticker such as AAPL or ACHR.')
    return text

def us_listed(code,exchange):
    text=str(exchange or '').lower()
    return code in US or text.startswith('nasdaq') or 'nyse' in text or text.startswith('new york')

def quote_symbol(symbol):
    symbol=clean_symbol(symbol)
    url='https://query1.finance.yahoo.com/v8/finance/chart/'+quote(symbol)+'?interval=1d&range=1d'
    req=Request(url,headers={'User-Agent':'Cove/1.0','Accept':'application/json'})
    with urlopen(req,timeout=12,context=ssl_context()) as res:
        data=json.loads(res.read().decode())
    result=((data.get('chart') or {}).get('result') or [None])[0] or {}
    meta=result.get('meta') or {}
    price=meta.get('regularMarketPrice')
    exchange=meta.get('fullExchangeName') or meta.get('exchangeName') or ''
    code=meta.get('exchangeName') or ''
    if not price or float(price)<=0:
        raise ValueError(symbol+' has no live US price.')
    if not us_listed(code,exchange):
        raise ValueError(symbol+' is listed on '+(exchange or 'another exchange')+', not a US exchange.')
    return {
        'symbol':meta.get('symbol') or symbol,
        'name':meta.get('shortName') or meta.get('longName') or symbol,
        'exchange':exchange or 'US',
        'currency':meta.get('currency') or 'USD',
        'price':round(float(price),4),
    }

def quote_symbols(symbols):
    found=[]
    errors=[]
    for symbol in symbols:
        if not str(symbol or '').strip():
            continue
        try:
            found.append(quote_symbol(symbol))
        except Exception as err:
            errors.append(str(err) or 'Quote unavailable')
    if not found and errors:
        raise ValueError(errors[0])
    return {'quotes':found,'errors':errors,'source':'Yahoo Finance'}
