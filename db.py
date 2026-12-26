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
            cur.execute((ROOT/'db'/'goals.sql').read_text())
            cur.execute((ROOT/'db'/'settlements.sql').read_text())
            conn.commit()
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
        book={'version':row['version'],'fx':{},'accounts':[],'tx':[],'plans':[],'goals':[],'settlements':[],'checks':[],'base':{}}
        cur.execute('SELECT currency,aed_per_unit FROM fx_rates WHERE workspace_id=%s',(mode,))
        for rate in cur.fetchall():
            book['fx'][rate['currency']]=money(rate['aed_per_unit'])
        cur.execute('SELECT id,name,currency,opening FROM accounts WHERE workspace_id=%s ORDER BY name',(mode,))
        for account in cur.fetchall():
            book['accounts'].append({'id':account['id'],'name':account['name'],'currency':account['currency'],'opening':money(account['opening'])})
        cur.execute('SELECT account_id,date,description,amount,category,settle FROM transactions WHERE workspace_id=%s ORDER BY date,description',(mode,))
        for tx in cur.fetchall():
            item={'account':tx['account_id'],'date':tx['date'].isoformat(),'note':tx['description'],'amount':money(tx['amount']),'category':tx['category']}
            if tx['settle']:
                item['settle']=tx['settle']
            book['tx'].append(item)
        cur.execute('SELECT category,amount,currency,start_month,once FROM plans WHERE workspace_id=%s ORDER BY start_month,category',(mode,))
        for plan in cur.fetchall():
            book['plans'].append({'category':plan['category'],'amount':money(plan['amount']),'currency':plan['currency'],'start':plan['start_month'].strip(),'once':plan['once']})
        cur.execute('SELECT id,name,target,currency,due_month,saved,monthly,account_id,note,done FROM goals WHERE workspace_id=%s ORDER BY due_month,name',(mode,))
        for goal in cur.fetchall():
            book['goals'].append({'id':goal['id'],'name':goal['name'],'target':money(goal['target']),'currency':goal['currency'],'due':goal['due_month'].strip(),'saved':money(goal['saved']),'monthly':money(goal['monthly']),'account':goal['account_id'] or '','note':goal['note'] or '','done':bool(goal['done'])})
        cur.execute('SELECT id,category,month,planned,paid,currency,account_id,date,final,post_account_id,post_amount FROM settlements WHERE workspace_id=%s ORDER BY month,category',(mode,))
        for item in cur.fetchall():
            book['settlements'].append({'id':item['id'],'category':item['category'],'month':item['month'].strip(),'planned':money(item['planned']),'paid':money(item['paid']),'currency':item['currency'],'account':item['account_id'],'date':item['date'].isoformat(),'final':bool(item['final']),'postAccount':item['post_account_id'] or '','postAmount':money(item['post_amount'] or 0)})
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
        cur.execute('DELETE FROM goals WHERE workspace_id=%s',(mode,))
        cur.execute('DELETE FROM settlements WHERE workspace_id=%s',(mode,))
        cur.execute('DELETE FROM accounts WHERE workspace_id=%s',(mode,))
        cur.execute('DELETE FROM fx_rates WHERE workspace_id=%s',(mode,))
        for currency in FX:
            cur.execute('INSERT INTO fx_rates (workspace_id,currency,aed_per_unit) VALUES (%s,%s,%s)',(mode,currency,fx[currency]))
        for account in accounts:
            cur.execute('INSERT INTO accounts (id,workspace_id,name,currency,opening) VALUES (%s,%s,%s,%s,%s)',(account['id'],mode,account['name'],account['currency'],account['opening']))
        for tx in book.get('tx') or []:
            if tx.get('account') not in ids:
                raise ValueError('Transaction account is missing')
            cur.execute('INSERT INTO transactions (workspace_id,account_id,date,description,amount,category,settle) VALUES (%s,%s,%s,%s,%s,%s,%s)',(mode,tx['account'],tx['date'],tx['note'],tx['amount'],tx['category'],tx.get('settle')))
        for plan in book.get('plans') or []:
            cur.execute('INSERT INTO plans (workspace_id,category,amount,currency,start_month,once) VALUES (%s,%s,%s,%s,%s,%s)',(mode,plan['category'],plan['amount'],plan['currency'],plan['start'],bool(plan['once'])))
        for goal in book.get('goals') or []:
            account=goal.get('account') or None
            if account and account not in ids:
                raise ValueError('Goal account is missing')
            if not goal.get('id') or not str(goal.get('name') or '').strip() or float(goal.get('target') or 0)<=0:
                raise ValueError('Invalid goal')
            cur.execute('INSERT INTO goals (id,workspace_id,name,target,currency,due_month,saved,monthly,account_id,note,done) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',(goal['id'],mode,goal['name'],goal['target'],goal['currency'],goal['due'],goal['saved'],goal['monthly'],account,goal.get('note') or '',bool(goal.get('done'))))
        for item in book.get('settlements') or []:
            if item.get('account') not in ids:
                raise ValueError('Settlement account is missing')
            post=item.get('postAccount') or None
            if post and post not in ids:
                raise ValueError('Settlement posting account is missing')
            cur.execute('INSERT INTO settlements (id,workspace_id,category,month,planned,paid,currency,account_id,date,final,post_account_id,post_amount) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)',(item['id'],mode,item['category'],item['month'],item['planned'],item['paid'],item['currency'],item['account'],item['date'],bool(item.get('final')),post,item.get('postAmount') or 0))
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
