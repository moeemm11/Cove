import json,os
from pathlib import Path
import psycopg2
from psycopg2.extras import RealDictCursor

ROOT=Path(__file__).parent
MODES=('demo','personal')
FX=('AED','SGD','EGP','USD')

def load_env():
    for name in ('.env.local','.env'):
        path=ROOT/name
        if not path.exists():
            continue
        for line in path.read_text().splitlines():
            if not line or line.startswith('#') or '=' not in line:
                continue
            key,value=line.split('=',1)
            os.environ.setdefault(key.strip(),value.strip().strip('"').strip("'"))

def connect():
    load_env()
    url=os.environ.get('DATABASE_URL')
    if not url:
        raise RuntimeError('DATABASE_URL is missing. Run neon env pull.')
    return psycopg2.connect(url)

def ensure_schema():
    with connect() as conn, conn.cursor() as cur:
        cur.execute("SELECT to_regclass('public.workspaces')")
        if cur.fetchone()[0]:
            return
        cur.execute((ROOT/'db'/'schema.sql').read_text())
        conn.commit()

def money(value):
    return float(value)

def load_book(mode):
    if mode not in MODES:
        raise ValueError('Unknown workspace')
    with connect() as conn, conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute('SELECT version FROM workspaces WHERE id=%s',(mode,))
        row=cur.fetchone()
        if not row:
            raise ValueError('Workspace is missing')
        book={'version':row['version'],'fx':{},'accounts':[],'tx':[],'plans':[],'checks':[],'base':{}}
        cur.execute('SELECT currency,aed_per_unit FROM fx_rates WHERE workspace_id=%s',(mode,))
        for rate in cur.fetchall():
            book['fx'][rate['currency']]=money(rate['aed_per_unit'])
        cur.execute('SELECT id,name,currency,opening FROM accounts WHERE workspace_id=%s ORDER BY name',(mode,))
        for account in cur.fetchall():
            book['accounts'].append({'id':account['id'],'name':account['name'],'currency':account['currency'],'opening':money(account['opening'])})
        cur.execute('SELECT account_id,date,description,amount,category FROM transactions WHERE workspace_id=%s ORDER BY date,description',(mode,))
        for tx in cur.fetchall():
            book['tx'].append({'account':tx['account_id'],'date':tx['date'].isoformat(),'note':tx['description'],'amount':money(tx['amount']),'category':tx['category']})
        cur.execute('SELECT category,amount,currency,start_month,once FROM plans WHERE workspace_id=%s ORDER BY start_month,category',(mode,))
        for plan in cur.fetchall():
            book['plans'].append({'category':plan['category'],'amount':money(plan['amount']),'currency':plan['currency'],'start':plan['start_month'].strip(),'once':plan['once']})
        cur.execute('SELECT account_id,date,amount FROM checkpoints WHERE workspace_id=%s ORDER BY date',(mode,))
        for check in cur.fetchall():
            book['checks'].append({'account':check['account_id'],'date':check['date'].isoformat(),'amount':money(check['amount'])})
        cur.execute('SELECT month,close_aed FROM forecast_baselines WHERE workspace_id=%s',(mode,))
        for base in cur.fetchall():
            book['base'][base['month'].strip()]=money(base['close_aed'])
        return book

def save_book(mode,book):
    if mode not in MODES:
        raise ValueError('Unknown workspace')
    if not isinstance(book,dict) or book.get('version')!=1:
        raise ValueError('Invalid book')
    fx=book.get('fx') or {}
    if sorted(fx)!=sorted(FX) or fx.get('AED')!=1 or not all(isinstance(fx[k],(int,float)) and fx[k]>0 for k in FX):
        raise ValueError('Invalid rates')
    accounts=book.get('accounts') or []
    ids={a.get('id') for a in accounts}
    if None in ids or len(ids)!=len(accounts):
        raise ValueError('Invalid accounts')
    with connect() as conn, conn.cursor() as cur:
        cur.execute('DELETE FROM forecast_baselines WHERE workspace_id=%s',(mode,))
        cur.execute('DELETE FROM checkpoints WHERE workspace_id=%s',(mode,))
        cur.execute('DELETE FROM transactions WHERE workspace_id=%s',(mode,))
        cur.execute('DELETE FROM plans WHERE workspace_id=%s',(mode,))
        cur.execute('DELETE FROM accounts WHERE workspace_id=%s',(mode,))
        cur.execute('DELETE FROM fx_rates WHERE workspace_id=%s',(mode,))
        for currency in FX:
            cur.execute('INSERT INTO fx_rates (workspace_id,currency,aed_per_unit) VALUES (%s,%s,%s)',(mode,currency,fx[currency]))
        for account in accounts:
            cur.execute('INSERT INTO accounts (id,workspace_id,name,currency,opening) VALUES (%s,%s,%s,%s,%s)',(account['id'],mode,account['name'],account['currency'],account['opening']))
        for tx in book.get('tx') or []:
            if tx.get('account') not in ids:
                raise ValueError('Transaction account is missing')
            cur.execute('INSERT INTO transactions (workspace_id,account_id,date,description,amount,category) VALUES (%s,%s,%s,%s,%s,%s)',(mode,tx['account'],tx['date'],tx['note'],tx['amount'],tx['category']))
        for plan in book.get('plans') or []:
            cur.execute('INSERT INTO plans (workspace_id,category,amount,currency,start_month,once) VALUES (%s,%s,%s,%s,%s,%s)',(mode,plan['category'],plan['amount'],plan['currency'],plan['start'],bool(plan['once'])))
        for check in book.get('checks') or []:
            if check.get('account') not in ids:
                raise ValueError('Checkpoint account is missing')
            cur.execute('INSERT INTO checkpoints (workspace_id,account_id,date,amount) VALUES (%s,%s,%s,%s)',(mode,check['account'],check['date'],check['amount']))
        for month,close in (book.get('base') or {}).items():
            cur.execute('INSERT INTO forecast_baselines (workspace_id,month,close_aed) VALUES (%s,%s,%s)',(mode,month,close))
        cur.execute('UPDATE workspaces SET updated_at=now() WHERE id=%s',(mode,))
        conn.commit()
    return load_book(mode)

def read_json(handler):
    length=int(handler.headers.get('Content-Length') or 0)
    if length<=0 or length>2_000_000:
        raise ValueError('Invalid body')
    return json.loads(handler.rfile.read(length))
