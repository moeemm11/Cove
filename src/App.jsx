import {useEffect,useMemo,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {applySettlement,balance,checkBackup,fillCategories,goalProgress,health,investment,iso,markHoldings,month,parse,parseSetup,planCost,planTotal,postTransfer,projectScenario,ready,report,settleGap,settlementOf,setupTemplates,shift,snapshotRates,spend,stampTx,suggestCategory,today,worthAed} from '../model.js'
import {loadBook,loadMarket,loadQuotes,loadRates,saveBook} from './api.js'
import {currentSession,getAuthClient} from './auth.js'
import AuthScreen from './AuthScreen.jsx'
import logo from './assets/cove-logo.png'
import {downloadWorkbook} from './excel.js'
import Loader from './Loader.jsx'

const horizons=[[3,'3 months'],[6,'6 months'],[12,'1 year'],[24,'2 years'],[36,'3 years'],[60,'5 years']]
const pages=[
  ['overview','Overview'],
  ['health','Health'],
  ['accounts','Accounts'],
  ['watch','Watch list'],
  ['activity','Activity'],
  ['analytics','Analytics'],
  ['plan','Monthly plan'],
  ['goals','Goals'],
  ['forecast','Forecast'],
  ['scenarios','Scenarios'],
  ['reconcile','Reconcile'],
  ['data','Data & rates'],
  ['profile','Profile']
]
const num=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2})
const label=m=>new Date(m+'-01T12:00').toLocaleDateString('en-GB',{month:'short',year:'2-digit'})
const download=(name,text,type)=>{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([text],{type}))
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}

export default function App(){
  const [mode,setMode]=useState(localStorage.coveMode||'demo')
  const [book,setBook]=useState(null)
  const [page,setPage]=useState('overview')
  const [unit,setUnit]=useState('AED')
  const [query,setQuery]=useState('')
  const [rateNote,setRateNote]=useState('')
  const [error,setError]=useState('')
  const [modal,setModal]=useState(null)
  const [busy,setBusy]=useState(false)
  const busyCount=useRef(0)
  const [horizon,setHorizon]=useState(12)
  const [history,setHistory]=useState('')
  const [user,setUser]=useState(null)
  const [authReady,setAuthReady]=useState(false)
  const [privacy,setPrivacy]=useState(localStorage.covePrivacy==='1')

  useEffect(()=>{
    localStorage.removeItem('cove-demo')
    localStorage.removeItem('cove-personal')
  },[])

  useEffect(()=>{
    let live=true
    currentSession().then(session=>{
      if(!live)return
      setUser(session?.user||null)
      setAuthReady(true)
    }).catch(()=>{
      if(!live)return
      setUser(null)
      setAuthReady(true)
    })
    return()=>{live=false}
  },[])

  useEffect(()=>{
    if(!authReady)return
    if(mode==='personal'&&!user){
      setBook(null)
      setError('')
      return
    }
    let live=true
    setError('')
    setBook(null)
    loadBook(mode).then(async next=>{
      if(!live)return
      setBook(ready(next))
      try{
        const rates=await loadRates()
        if(!live)return
        const stamped=ready(next)
        const changed=['SGD','EGP','USD'].some(k=>stamped.fx[k]!==rates.fx[k])
        const updated=snapshotRates(stamped,rates.fx)
        setBook(updated)
        setRateNote(rates.updated?('Updated '+rates.updated):'Live rates')
        if(changed){
          try{setBook(await saveBook(mode,updated))}
          catch{setRateNote((rates.updated?('Updated '+rates.updated):'Live rates')+' · not saved')}
        }
      }catch{
        if(live)setRateNote('Using last saved rates. Live update failed.')
      }
    }).catch(err=>{if(live)setError(err.message||'Could not load Cove data from Neon.')})
    return()=>{live=false}
  },[mode,user,authReady])

  const cash=v=>!book?'—':privacy?'*****':unit+' '+num(v/book.fx[unit])
  const money=(currency,value)=>privacy?'*****':(currency?currency+' ':'')+num(value)
  const account=id=>book?.accounts.find(a=>a.id===id)
  const view=useMemo(()=>book?report(book,12):null,[book])
  const forecast=useMemo(()=>book?report(book,horizon):null,[book,horizon])
  const q=query.trim().toLowerCase()
  const match=(...parts)=>!q||parts.some(p=>String(p||'').toLowerCase().includes(q))

  function beginWork(){
    busyCount.current+=1
    setBusy(true)
  }
  function endWork(){
    busyCount.current=Math.max(0,busyCount.current-1)
    if(!busyCount.current)setBusy(false)
  }
  async function work(task){
    beginWork()
    try{return await task()}
    finally{endWork()}
  }

  async function persist(next,close=true){
    beginWork()
    try{
      const saved=ready(await saveBook(mode,next))
      setBook(saved)
      if(close)setModal(null)
      try{
        const rates=await loadRates()
        const changed=['SGD','EGP','USD'].some(k=>saved.fx[k]!==rates.fx[k])
        const updated=snapshotRates(saved,rates.fx)
        setBook(updated)
        setRateNote(rates.updated?('Updated '+rates.updated):'Live rates')
        if(changed)setBook(ready(await saveBook(mode,updated)))
      }catch{
        setRateNote('Using last saved rates. Live update failed.')
      }
    }catch(err){
      alert(err.message||'Changes were not saved.')
      const fresh=await loadBook(mode).catch(()=>null)
      if(fresh)setBook(ready(fresh))
    }finally{endWork()}
  }

  async function refreshQuotes(){
    const symbols=[...new Set((book.holdings||[]).map(h=>h.ticker))]
    if(!symbols.length)return
    beginWork()
    try{
      const quotes=await loadQuotes(symbols)
      if(quotes.errors?.length)alert(quotes.errors.join('\n'))
      await persist(markHoldings(book,quotes.quotes),false)
    }catch(err){
      alert(err.message||'Could not refresh share prices.')
    }finally{endWork()}
  }

  async function refreshRates(){
    if(!book)return
    beginWork()
    try{
      const rates=await loadRates()
      const updated=snapshotRates(book,rates.fx)
      setRateNote(rates.updated?('Updated '+rates.updated):'Live rates')
      await persist(updated,false)
    }catch{
      setRateNote('Using last saved rates. Live update failed.')
    }finally{endWork()}
  }

  function switchMode(){
    const next=mode==='demo'?'personal':'demo'
    localStorage.coveMode=next
    setMode(next)
    setPage('overview')
  }

  async function signOut(){
    beginWork()
    try{
      const auth=await getAuthClient()
      await auth.signOut()
      setUser(null)
      localStorage.coveMode='demo'
      setMode('demo')
      setPage('overview')
    }finally{endWork()}
  }

  const resetToken=new URLSearchParams(location.search).get('token')
  if(!authReady)return <div className="boot"><Loader page label="Checking sign-in…"/></div>
  if(!user&&(mode==='personal'||resetToken))return <AuthScreen onSignedIn={next=>{localStorage.coveMode='personal';setUser(next);setMode('personal')}} onDemo={()=>{localStorage.coveMode='demo';setMode('demo');history.replaceState({},'',location.pathname)}}/>
  if(error)return <div className="boot">{error}</div>
  if(!book||!view)return <div className="boot"><Loader page label="Loading your books…"/></div>

  const {assets,debt,months}=view
  const now=months[0], last=months[11]
  const flex=now.rows.find(r=>r.k==='everyday')
  const left=flex?flex.spent-flex.target:0
  const days=new Date(+month.slice(0,4),+month.slice(5),0).getDate()-Number(today.slice(-2))+1
  const estimate=planCost(book), nextMonth=planCost(book,shift(1))

  return <div className="shell" aria-busy={busy}>
    {busy&&<Loader label="Working…"/>}
    <aside>
      <div className="brand">
        <img className="mark" src={logo} alt=""/>
        <strong>Cove</strong>
      </div>
      <label className="search">
        <span>⌕</span>
        <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search…"/>
      </label>
      <nav>
        <p>Books</p>
        {pages.map(([id,title])=><button key={id} className={page===id?'active':''} onClick={()=>setPage(id)}>{title}</button>)}
      </nav>
      <div className="aside-foot">
        {user&&<p className="signed-in">{user.email}</p>}
        {user&&<button className="switch" onClick={signOut}>Sign out</button>}
        <button className="switch" onClick={switchMode}>{mode==='demo'?(user?'Open my finances →':'Sign in'):'View demo'}</button>
      </div>
    </aside>
    <div className="workspace">
      <header className="top">
        <div>
          <small>{mode==='demo'?'SAMPLE DATA':'MY FINANCES'} / {today}</small>
          <h1>{pages.find(p=>p[0]===page)[1]}</h1>
        </div>
        <div className="tools">
          <select className="currency" aria-label="Display currency" value={unit} onChange={e=>setUnit(e.target.value)}>
            {Object.keys(book.fx).map(code=><option key={code}>{code}</option>)}
          </select>
          <button className="icon-btn" aria-pressed={privacy} aria-label={privacy?'Show amounts':'Hide amounts'} title={privacy?'Show amounts':'Hide amounts'} onClick={()=>{const next=!privacy;setPrivacy(next);localStorage.covePrivacy=next?'1':'0'}}>
            {privacy
              ?<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6A2 2 0 0 0 12 14a2 2 0 0 0 1.4-.6"/><path d="M9.9 5.1A10.8 10.8 0 0 1 12 5c5 0 9.3 3.1 11 7-.5 1.2-1.2 2.3-2.1 3.2"/><path d="M6.1 6.1C4.2 7.4 2.7 9.1 2 12c1.7 3.9 6 7 11 7 1.4 0 2.7-.3 3.9-.7"/></svg>
              :<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>}
          </button>
          <button onClick={()=>downloadWorkbook('Cove-'+mode+'-'+today+'.xlsx',book)}>Export</button>
          {page==='overview'&&<button className="primary" onClick={()=>setModal({type:'tx'})}>＋ Transaction</button>}
          {page==='accounts'&&<><button onClick={refreshQuotes} disabled={!(book.holdings||[]).length}>Refresh prices</button><button onClick={()=>setModal({type:'holding'})}>＋ Ticker</button><button onClick={()=>{const inv=book.accounts.find(a=>a.kind==='investment');inv?setModal({type:'check',account:inv.id}):alert('Add an investment account first.')}}>Update market value</button><button className="primary" onClick={()=>setModal({type:'account'})}>＋ Account</button></>}
          {page==='activity'&&<><button onClick={()=>book.accounts.length>1?setModal({type:'transfer'}):alert('Add two accounts first.')}>Transfer</button><button onClick={()=>book.accounts.length?setModal({type:'import'}):alert('Add an account first.')}>Import CSV</button><button className="primary" onClick={()=>book.accounts.length?setModal({type:'tx'}):alert('Add an account first.')}>＋ Transaction</button></>}
          {page==='plan'&&<button className="primary" onClick={()=>setModal({type:'plan'})}>＋ Plan item</button>}
          {page==='goals'&&<button className="primary" onClick={()=>setModal({type:'goal'})}>＋ Goal</button>}
          {page==='forecast'&&<button onClick={()=>{const next={...book,base:{...book.base}};for(const r of forecast.months)next.base[r.m]??=r.close;persist(next)}}>Save baseline</button>}
          {page==='reconcile'&&<button className="primary" onClick={()=>book.accounts.length?setModal({type:'check'}):alert('Add an account first.')}>Confirm balance</button>}
        </div>
      </header>
      <div className="banner">{mode==='demo'?'Demo workspace • Loaded from Neon.':'Personal workspace • Loaded from Neon.'}</div>

      {page==='health'&&<Health book={book} cash={cash}/>}

      {page==='overview'&&<>
        <section className="kpis overview">
          <article><small>Net balance · {unit}</small><b>{privacy?'*****':num((assets-debt)/book.fx[unit])}</b></article>
          <article><small>Assets</small><b>{cash(assets)}</b></article>
          <article><small>Liabilities</small><b>{cash(debt)}</b></article>
          <article><small>Everyday left</small><b>{flex&&flex.target<0?cash(Math.abs(left))+' '+(left<0?'over':'left'):'—'}</b></article>
          <article><small>Month-end balance</small><b>{cash(now.close)}</b></article>
        </section>
        <section className="chart-card">
          <div className="chart-head">
            <div><small>12-month outlook</small><strong>{cash(last.close)}</strong></div>
            <span>{label(months[0].m)} – {label(last.m)}</span>
          </div>
          <Chart months={months} cash={cash} base={book.base}/>
        </section>
        <Panel title="Accounts" action={<button onClick={()=>setPage('accounts')}>All</button>}>
          <AccountTiles book={book} accounts={book.accounts.filter(a=>match(a.name,a.currency))} cash={cash} money={money} onOpen={()=>setPage('accounts')}/>
        </Panel>
        <Panel title="Goals" action={<button onClick={()=>setPage('goals')}>All</button>}>
          <GoalCards book={book} goals={(book.goals||[]).filter(g=>!g.done&&match(g.name,g.note))} cash={cash} onOpen={()=>setPage('goals')}/>
        </Panel>
        <Panel title="This month" action={<button onClick={()=>setPage('plan')}>Plan</button>}>
          <Rows items={[
            {key:'income',title:'Income',value:cash(now.income)},
            {key:'spend',title:'Spending',value:cash(now.expense)},
            {key:'save',title:'Expected savings',value:cash(now.net)},
            {key:'daily',title:'Daily allowance',value:flex&&flex.target<0?cash(Math.max(0,left)/days)+' · '+days+' days':'Add Everyday plan'}
          ]}/>
        </Panel>
      </>}

      {page==='watch'&&<WatchList book={book} cash={cash} money={money} match={match} busy={busy} onWork={work} onSave={next=>persist(next,false)}/>}

      {page==='accounts'&&<>
        <Panel title="Account balances" note="Tile size follows the converted balance magnitude, including negative accounts. Investment tiles show market value. Open a tile to see its history, including planned-payment surplus or shortfall.">
          <AccountTiles book={book} accounts={book.accounts.filter(a=>match(a.name,a.currency))} cash={cash} money={money} onOpen={a=>setHistory(a.id)} actions={a=>{
            const i=book.accounts.indexOf(a)
            return <TileMenu items={[
              {label:'History',onClick:()=>setHistory(a.id)},
              ...(a.kind==='investment'?[{label:'Market value',onClick:()=>setModal({type:'check',account:a.id})}]:[]),
              {label:'Edit',onClick:()=>setModal({type:'account',index:i})},
              {label:'Remove',onClick:()=>removeItem('accounts',i),danger:true}
            ]}/>
          }}/>
        </Panel>
        <Panel title="Holdings" note="Enter a US ticker from Nasdaq or NYSE and the number of shares. Cove reads the latest price, converts it with the USD rate, and includes that value in net worth. Cash already in the brokerage account is counted separately." action={<button onClick={refreshQuotes} disabled={!(book.holdings||[]).length}>Refresh prices</button>}>
          <Table heads={['Ticker','Name','Shares','Price','Value','Cost','Gain','']} rows={(book.holdings||[]).filter(h=>match(h.ticker,h.name)).map(h=>{
            const value=h.shares*(h.price||0)*(book.fx[h.currency]||book.fx.USD||1)
            const cost=(h.cost||0)*(book.fx[h.currency]||book.fx.USD||1)
            const i=book.holdings.indexOf(h)
            return [h.ticker,h.name||h.exchange||'US',num(h.shares),money(h.currency,h.price||0),cash(value),cash(cost),cash(value-cost),<button key={h.id} onClick={()=>removeItem('holdings',i)}>Remove</button>]
          })}/>
        </Panel>
        {book.accounts.some(a=>a.kind==='investment')&&<Panel title="Investment returns" note="Market value includes live US holdings plus any cash in the account. Unrealized return is market value minus cost. Realized return is recorded when money leaves the investment account.">
          <Table heads={['Account','Market value','Cost','Unrealized','Realized','Total return']} rows={book.accounts.filter(a=>a.kind==='investment'&&match(a.name)).map(a=>{
            const view=investment(book,a)
            return [a.name,cash(view.market),cash(view.cost),cash(view.unrealized),cash(view.realized),cash(view.total)]
          })}/>
        </Panel>}
        {history&&<AccountHistory book={book} account={account(history)} cash={cash} money={money} onClose={()=>setHistory('')}/>}
      </>}

      {page==='activity'&&<Panel title="All transactions" note="Positive for income, negative for spending. Use Transfer for account moves, card repayments, goal contributions and investment funding so those amounts are not counted as spending.">
        <Table heads={['Date','Account','Description','Category','Amount','']} rows={book.tx.map((t,i)=>({t,i})).filter(({t})=>match(t.date,account(t.account)?.name,t.note,t.category)).sort((a,b)=>b.t.date.localeCompare(a.t.date)).map(({t,i})=>[
          t.date,account(t.account)?.name,t.note,t.category,money(account(t.account)?.currency,t.amount),
          <span key={i}><button onClick={()=>setModal({type:'tx',index:i})}>Edit</button><button onClick={()=>removeItem('tx',i)}>Remove</button></span>
        ])}/>
      </Panel>}

      {page==='analytics'&&<Analytics book={book} cash={cash} query={query}/>}

      {page==='plan'&&<>
        <section className="kpis">
          <article><small>Estimated monthly cost</small><b>{cash(estimate.monthly)}</b></article>
          <article><small>Planned monthly income</small><b>{cash(estimate.monthlyIncome)}</b></article>
          <article><small>Planned monthly leftover</small><b>{cash(estimate.monthlyNet)}</b></article>
          <article><small>This month cost</small><b>{cash(estimate.cost)}</b></article>
          <article><small>Next month cost</small><b>{cash(nextMonth.cost)}</b></article>
        </section>
        <Panel title={'Budget · '+label(month)} note="Planned amounts stay pending until you finalize. Confirm payment records the actual amount and can still be edited. Finalize posts the payment. If the paid amount differs from the plan, choose an account for the surplus or shortfall.">
          <Table heads={['Category','Plan','Actual','Pending','Paid','Status','']} rows={now.rows.filter(r=>match(r.k)).map(r=>{
            const name=book.plans.find(p=>p.category.toLowerCase()===r.k)?.category||r.k
            const planned=book.plans.some(p=>p.category.toLowerCase()===r.k)
            const item=settlementOf(book,name)
            return [name,cash(r.target),cash(r.spent),cash(r.left),item?cash((r.target<0?-1:1)*item.paid*book.fx[item.currency]):'—',item?(item.final?'Finalized':'Confirmed'):planned?'Open':'—',
              <span key={name}>{planned&&!item&&<button onClick={()=>setModal({type:'pay',category:name})}>Confirm payment</button>}{item&&!item.final&&<><button onClick={()=>setModal({type:'pay',category:name})}>Edit</button><button onClick={()=>setModal({type:'finalize',category:name})}>Finalize</button></>}</span>]
          })}/>
        </Panel>
        <Panel title="Goal contributions" note="Active goals add the monthly contribution until the month before purchase. The purchase itself is counted in the target month.">
          <Table heads={['Goal','Due','Monthly','Target','Saved']} rows={(book.goals||[]).filter(g=>!g.done&&match(g.name,g.note)).map(g=>{
            const p=goalProgress(book,g)
            return [g.name,g.due,cash(p.monthly),cash(p.target),cash(p.saved)]
          })}/>
        </Panel>
        <Panel title="Recurring items & one-off plans">
          <Table heads={['Category','Starts','Repeat','Amount','']} rows={book.plans.filter(p=>match(p.category,p.currency,p.start)).map(p=>{
            const i=book.plans.indexOf(p)
            return [p.category,p.start,p.once?'Once':'Monthly',money(p.currency,p.amount),<span key={i}><button onClick={()=>setModal({type:'plan',index:i})}>Edit</button><button onClick={()=>removeItem('plans',i)}>Remove</button></span>]
          })}/>
        </Panel>
      </>}

      {page==='goals'&&<>
        <section className="kpis four">
          <article><small>Active goals</small><b>{(book.goals||[]).filter(g=>!g.done).length}</b></article>
          <article><small>Still to save</small><b>{cash((book.goals||[]).filter(g=>!g.done).reduce((v,g)=>v+goalProgress(book,g).left,0))}</b></article>
          <article><small>Monthly contributions</small><b>{cash((book.goals||[]).filter(g=>!g.done).reduce((v,g)=>v+goalProgress(book,g).monthly,0))}</b></article>
          <article><small>Next purchase</small><b>{(()=>{const next=(book.goals||[]).filter(g=>!g.done).sort((a,b)=>a.due.localeCompare(b.due))[0];return next?label(next.due):'—'})()}</b></article>
        </section>
        <Panel title="Planning goals" note="Add a purchase such as a car, with the target, amount already saved, monthly contribution and target month. Contributions reduce planned leftover. The forecast spends the target in the due month, using money already in your balances. Mark a goal done after you record the purchase.">
          <GoalCards book={book} goals={(book.goals||[]).filter(g=>match(g.name,g.note,g.due))} cash={cash} actions={g=>{
            const i=book.goals.indexOf(g)
            return <span className="goal-actions"><button onClick={()=>setModal({type:'goal',index:i})}>Edit</button><button onClick={()=>persist({...book,goals:book.goals.map((item,j)=>j===i?{...item,done:!item.done}:item)})}>{g.done?'Reopen':'Done'}</button><button onClick={()=>removeItem('goals',i)}>Remove</button></span>
          }}/>
        </Panel>
      </>}

      {page==='scenarios'&&<Scenarios book={book} cash={cash} onSave={next=>persist({...book,scenario:next},false)}/>}

      {page==='forecast'&&<>
        <section className="chart-card">
          <div className="chart-head">
            <div><small>Projected net balance · {horizons.find(h=>h[0]===horizon)[1]}</small><strong>{cash(forecast.months[forecast.months.length-1].close)}</strong></div>
            <div className="horizons">{horizons.map(([count,title])=><button key={count} className={horizon===count?'active':''} onClick={()=>setHorizon(count)}>{title}</button>)}</div>
          </div>
          <Chart key={horizon} months={forecast.months} cash={cash} base={book.base}/>
        </section>
        <Panel title="Forecast" note="Closing starts from today’s balance plus pending items. Future months use the full plan. Active goals spend their target in the due month. Hover a chart point to see that month’s numbers. Baselines preserve the first saved AED estimate per month.">
          <Table heads={['Month','Income','Spending','Net flow','Closing','Baseline']} rows={forecast.months.map(r=>[label(r.m),cash(r.income),cash(r.expense),cash(r.net),cash(r.close),book.base[r.m]==null?'—':cash(book.base[r.m])])}/>
        </Panel>
      </>}

      {page==='reconcile'&&<Panel title="Balance history" note="Confirm the end-of-day balance, including all activity through that date. Earlier imports update category totals without moving the confirmed balance.">
        <Table heads={['Through','Account','Calculated','Confirmed','Gap','']} rows={book.checks.filter(c=>match(c.date,account(c.account)?.name)).map(c=>{
          const i=book.checks.indexOf(c), a=account(c.account), v=balance(book,a,c.date,true)
          return [c.date,a.name+' · '+a.currency,money('',v),money('',c.amount),money('',c.amount-v),<button key={i} onClick={()=>removeItem('checks',i)}>Remove</button>]
        })}/>
      </Panel>}

      {page==='data'&&<>
        <Panel title="Conversion rates" note={'Live rates in AED per unit'+(rateNote?' · '+rateNote:'')+'. Current balances use these rates. Past transactions keep the rate from their own date. If the live update fails, Cove keeps the last saved rates.'} action={<button onClick={refreshRates}>Refresh live rates</button>}>
          <Table heads={['Currency','AED']} rows={Object.entries(book.fx).map(([k,v])=>[k,v])}/>
        </Panel>
        <Panel title="Saved rate history" note="Cove stores a snapshot whenever live rates change, so later comparisons can keep the original conversion.">
          <Table heads={['Date','SGD','EGP','USD']} rows={(book.rates||[]).slice().reverse().map(r=>[r.date,r.fx.SGD,r.fx.EGP,r.fx.USD])}/>
        </Panel>
        <Panel title="Setup templates" note="Download the CSV templates, replace the example rows with your figures, then import the filled copies. Import replaces the active workspace." action={<><button onClick={()=>{for(const [name,text] of Object.entries(setupTemplates))download(name,text,'text/csv')}}>Download templates</button><button className="primary" onClick={()=>setModal({type:'setup'})}>Import setup</button></>}>
          <p className="note">Keep the header row. Store personal files outside this project.</p>
        </Panel>
        <Panel title="Backups" note="The active workspace is loaded from Neon. Export downloads an Excel workbook. Restore still accepts a Cove JSON backup. Restoring replaces only the active workspace." action={<><button onClick={()=>downloadWorkbook('Cove-'+mode+'-'+today+'.xlsx',book)}>Export Excel</button><button onClick={()=>setModal({type:'restore'})}>Restore JSON</button></>}>
          <p className="note">Excel exports and JSON backups remain unencrypted.</p>
        </Panel>
      </>}

      {page==='profile'&&<Profile user={user} mode={mode} onSignIn={switchMode} onSignOut={signOut}/>}
    </div>
    {modal&&<Editor modal={modal} book={book} busy={busy} onClose={()=>setModal(null)} onSave={persist} onReview={setModal}/>}
  </div>

  function removeItem(list,i){
    if(list==='accounts'&&[...book.tx,...book.checks].some(t=>t.account===book.accounts[i].id))return alert('Remove linked transactions and confirmations first.')
    if(list==='accounts'&&(book.holdings||[]).some(h=>h.account===book.accounts[i].id))return alert('Remove the tickers in this account first.')
    if(list==='accounts'&&(book.goals||[]).some(g=>g.account===book.accounts[i].id))return alert('Unlink this account from goals first.')
    if(list==='accounts'&&(book.settlements||[]).some(v=>v.account===book.accounts[i].id||v.postAccount===book.accounts[i].id))return alert('Remove linked planned payments first.')
    if(!confirm('Remove this entry?'))return
    persist({...book,[list]:book[list].filter((_,j)=>j!==i)})
  }
}

const periods=[['month','This month'],['last','Last month'],['3','3 months'],['6','6 months'],['year','This year'],['custom','Custom']]
const endOfMonth=m=>iso(new Date(+m.slice(0,4),+m.slice(5),0))
function periodRange(id){
  if(id==='last'){const m=shift(-1);return [m+'-01',endOfMonth(m)]}
  if(id==='3')return [shift(-2)+'-01',today]
  if(id==='6')return [shift(-5)+'-01',today]
  if(id==='year')return [today.slice(0,4)+'-01-01',today]
  return [month+'-01',today]
}
function monthChoices(book){
  const first=[month,...book.tx.map(t=>t.date.slice(0,7))].sort()[0]
  const start=first<shift(-11)?first:shift(-11)
  const out=[]
  for(let m=start;m<=month;m=shift(1,m))out.push(m)
  return out
}
function Health({book,cash}){
  const view=health(book)
  const goals=(book.goals||[]).filter(g=>!g.done)
  return <>
    <section className="kpis overview">
      <article><small>Savings rate</small><b>{num(view.saveRate)}%</b></article>
      <article><small>Spent vs plan</small><b>{num(view.planUse)}%</b></article>
      <article><small>Emergency cover</small><b>{num(view.emergency)} mo</b></article>
      <article><small>Debt to assets</small><b>{num(view.debtRatio)}%</b></article>
      <article><small>Net worth</small><b>{cash(view.net)}</b></article>
    </section>
    <div className="split">
      <Panel title="This month" note="Savings rate uses recorded income and amounts moved to goals or investments. Spending leaves out transfers and plan adjustments.">
        <Rows items={[
          {key:'income',title:'Income',value:cash(view.income)},
          {key:'spend',title:'Spending',value:cash(view.spend)},
          {key:'saved',title:'Saved or invested',value:cash(view.saved)},
          {key:'cash',title:'Cash',value:cash(view.cash)},
          {key:'invested',title:'Investments',value:cash(view.invested)},
          {key:'debt',title:'Debt',value:cash(view.debt)}
        ]}/>
      </Panel>
      <Panel title="Goals" note="Active goals and how much is still left to save.">
        {goals.length?<Rows items={goals.map(g=>{
          const p=goalProgress(book,g)
          return {key:g.id,title:g.name,value:cash(p.left)+' left'}
        })}/>:<p className="note">No active goals.</p>}
      </Panel>
    </div>
  </>
}
function Scenarios({book,cash,onSave}){
  const [form,setForm]=useState(book.scenario)
  const view=useMemo(()=>projectScenario(book,form),[book,form])
  const set=(key,value)=>setForm(current=>({...current,[key]:value}))
  return <>
    <section className="panel">
      <header><h2>Assumptions</h2><button className="primary" onClick={()=>onSave(form)}>Save scenario</button></header>
      <p className="note">Project net worth with monthly savings, inflation, investment returns and a possible income interruption. After the retirement year, the model withdraws the chosen share of the pot.</p>
      <div className="filters">
        <label>Years<input type="number" min="1" max="50" value={form.years} onChange={e=>set('years',e.target.value)}/></label>
        <label>Monthly savings<input type="number" step=".01" value={form.save} onChange={e=>set('save',e.target.value)}/></label>
        <label>Inflation %<input type="number" step=".1" value={form.inflation} onChange={e=>set('inflation',e.target.value)}/></label>
        <label>Return %<input type="number" step=".1" value={form.returns} onChange={e=>set('returns',e.target.value)}/></label>
        <label>Monthly income<input type="number" step=".01" value={form.income} onChange={e=>set('income',e.target.value)}/></label>
        <label>Monthly spending<input type="number" step=".01" value={form.spend} onChange={e=>set('spend',e.target.value)}/></label>
        <label>Income gap · months<input type="number" min="0" max="12" value={form.interrupt} onChange={e=>set('interrupt',e.target.value)}/></label>
        <label>Retire in year<input type="number" min="0" max="50" value={form.retire} onChange={e=>set('retire',e.target.value)}/></label>
        <label>Withdrawal %<input type="number" step=".1" value={form.withdraw} onChange={e=>set('withdraw',e.target.value)}/></label>
      </div>
    </section>
    <section className="kpis four">
      <article><small>Starting net worth</small><b>{cash(view.start)}</b></article>
      <article><small>At retirement</small><b>{cash(view.retireWorth)}</b></article>
      <article><small>End of scenario</small><b>{cash(view.rows.at(-1)?.worth||0)}</b></article>
      <article><small>Years</small><b>{view.rows.length}</b></article>
    </section>
    <Panel title="Year by year">
      <Table heads={['Year','Income','Spending','Added','Net worth','Phase']} rows={view.rows.map(r=>[r.year,cash(r.earned),cash(r.spent),cash(r.added),cash(r.worth),r.retired?'Retirement':'Saving'])}/>
    </Panel>
  </>
}
function Analytics({book,cash,query}){
  const [period,setPeriod]=useState('month')
  const [[from,to],setRange]=useState(periodRange('month'))
  const [category,setCategory]=useState('')
  const [account,setAccount]=useState('')
  const [monthA,setMonthA]=useState(shift(-1))
  const [monthB,setMonthB]=useState(month)
  const q=query.trim().toLowerCase()
  const match=(...parts)=>!q||parts.some(p=>String(p||'').toLowerCase().includes(q))
  const categories=[...new Set([...book.tx,...book.plans].map(x=>x.category).filter(c=>c&&c.toLowerCase()!=='transfer'))].sort((a,b)=>a.localeCompare(b))
  const months=monthChoices(book)
  const view=useMemo(()=>spend(book,from,to,category,account),[book,from,to,category,account])
  const left=useMemo(()=>spend(book,monthA+'-01',endOfMonth(monthA),category,account),[book,monthA,category,account])
  const right=useMemo(()=>spend(book,monthB+'-01',endOfMonth(monthB),category,account),[book,monthB,category,account])
  const span=Math.max(1,(+to.slice(0,4)-+from.slice(0,4))*12+(+to.slice(5,7)-+from.slice(5,7))+1)
  const cats=[...new Set([...left.byCategory,...right.byCategory].map(r=>r.k.toLowerCase()))]
  const accs=[...new Set([...left.byAccount,...right.byAccount].map(r=>r.id))]
  function choose(id){
    setPeriod(id)
    if(id!=='custom')setRange(periodRange(id))
  }
  function changeFrom(value){setPeriod('custom');setRange([value,to<value?value:to])}
  function changeTo(value){setPeriod('custom');setRange([from>value?value:from,value>today?today:value])}
  return <>
    <section className="panel">
      <header><h2>Spending filters</h2></header>
      <p className="note">Spending uses recorded expenses only. Transfers, goal contributions, investment funding and plan surplus or shortfall are left out. Past amounts keep the exchange rate saved on the transaction date.</p>
      <div className="horizons">{periods.map(([id,title])=><button key={id} className={period===id?'active':''} onClick={()=>choose(id)}>{title}</button>)}</div>
      <div className="filters">
        <label>From<input type="date" max={today} value={from} onChange={e=>changeFrom(e.target.value)}/></label>
        <label>To<input type="date" max={today} value={to} onChange={e=>changeTo(e.target.value)}/></label>
        <label>Category<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Account<select value={account} onChange={e=>setAccount(e.target.value)}><option value="">All accounts</option>{book.accounts.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label>
      </div>
    </section>
    <section className="kpis four">
      <article><small>Spending · {from} to {to}</small><b>{cash(view.total)}</b></article>
      <article><small>Transactions</small><b>{view.count}</b></article>
      <article><small>Categories</small><b>{view.byCategory.length}</b></article>
      <article><small>Average / month</small><b>{cash(view.total/span)}</b></article>
    </section>
    <div className="split">
      <Panel title="By category"><Bars items={view.byCategory.filter(r=>match(r.k))} total={view.total} cash={cash}/></Panel>
      <Panel title="By account"><Bars items={view.byAccount.filter(r=>match(r.k))} total={view.total} cash={cash}/></Panel>
    </div>
    <Panel title="Compare months" note="Pick two months to compare totals, categories and accounts. The category and account filters above still apply.">
      <div className="filters">
        <label>Month A<select value={monthA} onChange={e=>setMonthA(e.target.value)}>{months.map(m=><option key={m} value={m}>{label(m)}</option>)}</select></label>
        <label>Month B<select value={monthB} onChange={e=>setMonthB(e.target.value)}>{months.map(m=><option key={m} value={m}>{label(m)}</option>)}</select></label>
      </div>
      <section className="kpis four">
        <article><small>{label(monthA)}</small><b>{cash(left.total)}</b></article>
        <article><small>{label(monthB)}</small><b>{cash(right.total)}</b></article>
        <article><small>Change</small><b>{cash(right.total-left.total)}</b></article>
        <article><small>Change %</small><b>{left.total?num((right.total-left.total)/left.total*100)+'%':'—'}</b></article>
      </section>
      <div className="split">
        <Table heads={['Category',label(monthA),label(monthB),'Change']} rows={cats.filter(k=>match(k)).map(k=>{
          const a=left.byCategory.find(r=>r.k.toLowerCase()===k)?.v||0,b=right.byCategory.find(r=>r.k.toLowerCase()===k)?.v||0
          return [left.byCategory.find(r=>r.k.toLowerCase()===k)?.k||right.byCategory.find(r=>r.k.toLowerCase()===k)?.k,cash(a),cash(b),cash(b-a)]
        })}/>
        <Table heads={['Account',label(monthA),label(monthB),'Change']} rows={accs.filter(id=>match(book.accounts.find(a=>a.id===id)?.name)).map(id=>{
          const a=left.byAccount.find(r=>r.id===id)?.v||0,b=right.byAccount.find(r=>r.id===id)?.v||0
          return [book.accounts.find(x=>x.id===id)?.name,cash(a),cash(b),cash(b-a)]
        })}/>
      </div>
    </Panel>
    <Panel title="Spending in this period">
      <Table heads={['Date','Account','Description','Category','Amount']} rows={view.rows.filter(t=>match(t.date,t.name,t.note,t.category)).sort((a,b)=>b.date.localeCompare(a.date)).map(t=>[t.date,t.name,t.note,t.category,cash(t.aed)])}/>
    </Panel>
  </>
}
function Bars({items,total,cash}){
  const [hover,setHover]=useState(null)
  if(!items.length)return <p className="note">No spending in this selection.</p>
  const peak=Math.max(...items.map(i=>i.v),1)
  return <div className="bars">{items.map(item=><div className={'bar'+(hover===item.k?' on':'')} key={item.k} onMouseEnter={()=>setHover(item.k)} onMouseLeave={()=>setHover(null)}>
    <span>{item.k}<small>{item.n} · {total?num(item.v/total*100):0}%</small></span>
    <i style={{width:(item.v/peak*100)+'%'}}/>
    <b>{cash(item.v)}</b>
  </div>)}</div>
}
function GoalCards({book,goals,cash,onOpen,actions}){
  if(!goals.length)return <p className="note">No goals yet.</p>
  return <div className="goals">{goals.map(g=>{
    const p=goalProgress(book,g), account=book.accounts.find(a=>a.id===g.account)
    return <article className={'goal'+(g.done?' done':'')} key={g.id} onClick={()=>onOpen?.(g)}>
      <small>{g.done?'Done':p.onTrack?'On track':'Behind'} · {label(g.due)}</small>
      <strong>{g.name}</strong>
      <b>{cash(p.saved)} <span>of {cash(p.target)}</span></b>
      <i><em style={{width:p.pct+'%'}}/></i>
      <span>{cash(p.left)} left · {cash(p.need)} / month needed · {cash(p.monthly)} planned</span>
      {account&&<span>Saved in {account.name}</span>}
      {g.note&&<em>{g.note}</em>}
      {actions?.(g)}
    </article>
  })}</div>
}
function AccountHistory({book,account,cash,money,onClose}){
  if(!account)return null
  const rows=[
    ...book.tx.filter(t=>t.account===account.id).map(t=>({date:t.date,kind:t.note,detail:t.category,amount:t.amount})),
    ...book.checks.filter(c=>c.account===account.id).map(c=>({date:c.date,kind:'Balance confirmed',detail:'Checkpoint',amount:c.amount}))
  ].sort((a,b)=>b.date.localeCompare(a.date))
  return <Panel title={account.name+' history'} note="Payments, checkpoints, and surplus or shortfall from planned items. Surplus and shortfall lines name the plan and month." action={<button onClick={onClose}>Close</button>}>
    <Table heads={['Date','Entry','Detail','Amount']} rows={rows.map(r=>[r.date,r.kind,r.detail,r.amount==null?'—':money(account.currency,r.amount)])}/>
  </Panel>
}
function Profile({user,mode,onSignIn,onSignOut}){
  if(!user)return <Panel title="Profile" note="Sign in to see the account that owns your personal book.">
    <button className="primary" onClick={onSignIn}>Sign in</button>
  </Panel>
  const rows=[
    {key:'name',title:'Name',value:user.name||'—'},
    {key:'email',title:'Email',value:user.email||'—'},
    {key:'verified',title:'Email verified',value:user.emailVerified?'Yes':'No'},
    {key:'workspace',title:'Workspace',value:mode==='demo'?'Demo':'Personal'},
    {key:'created',title:'Created',value:user.createdAt?new Date(user.createdAt).toLocaleString('en-GB'):'—'}
  ]
  return <Panel title="Profile" note="This is the signed-in Cove account. Personal books stay tied to this login." action={<button onClick={onSignOut}>Sign out</button>}>
    <div className="profile">
      {user.image?<img src={user.image} alt=""/>:<span className="profile-mark">{(user.name||user.email||'C').slice(0,1).toUpperCase()}</span>}
      <div>
        <strong>{user.name||'Cove account'}</strong>
        <small>{user.email}</small>
      </div>
    </div>
    <Rows items={rows}/>
  </Panel>
}
function heatColor(pct){
  if(pct==null||pct==='')return '#1c1c1c'
  const t=Math.max(-1,Math.min(1,Number(pct)/3))
  return t>=0?'rgba(46,160,110,'+(0.2+t*0.62)+')':'rgba(196,72,72,'+(0.2+(-t)*0.62)+')'
}
function Heatmap({rows}){
  const ref=useRef(null)
  const [box,setBox]=useState({w:0,h:360})
  useEffect(()=>{
    const el=ref.current
    if(!el)return
    const measure=()=>setBox({w:el.clientWidth,h:el.clientWidth<640?280:380})
    measure()
    const ro=new ResizeObserver(measure)
    ro.observe(el)
    return()=>ro.disconnect()
  },[rows.length])
  const held=rows.filter(row=>row.held&&row.value>0)
  const fallback=held.length?held.reduce((sum,row)=>sum+row.value,0)/held.length:1
  const layout=useMemo(()=>squarify(rows.map(row=>({row,value:row.held&&row.value>0?row.value:fallback})).sort((a,b)=>b.value-a.value),0,0,box.w,box.h),[rows,box,fallback])
  return <div className="heatmap" ref={ref} style={{height:rows.length?box.h:'auto'}}>{rows.length?layout.map(rect=><article key={rect.row.ticker} className="heat" title={rect.row.name} style={{left:rect.x+3,top:rect.y+3,width:Math.max(0,rect.w-6),height:Math.max(0,rect.h-6),background:heatColor(rect.row.changePct)}}>
    <strong>{rect.row.ticker}</strong>
    <span>{rect.row.changePct==null?'—':((rect.row.changePct>0?'+':'')+rect.row.changePct.toFixed(2)+'%')}</span>
  </article>):<p className="note">Add a holding or a watch list ticker to draw the heatmap.</p>}</div>
}
function WatchList({book,cash,money,match,busy,onWork,onSave}){
  const [scope,setScope]=useState('all')
  const [market,setMarket]=useState(null)
  const [note,setNote]=useState('Loading Finnhub…')
  const [ticker,setTicker]=useState('')
  const symbols=useMemo(()=>[...new Set([...(book.holdings||[]).map(h=>h.ticker),...(book.watchlist||[]).map(w=>w.ticker)].map(item=>String(item||'').trim().toUpperCase()).filter(Boolean))],[book.holdings,book.watchlist])
  useEffect(()=>{
    let live=true
    async function tick(){
      try{
        const data=symbols.length?await loadMarket(symbols):await loadMarket()
        if(!live)return
        setMarket(data)
        setNote(data.configured===false?'Add FINNHUB_API_KEY to .env.local, then restart Cove.':data.updated?('Finnhub · updated '+new Date(data.updated*1000).toLocaleTimeString()):'Finnhub is ready. Add a ticker to start tracking.')
      }catch(err){
        if(live)setNote(err.message||'Finnhub prices unavailable')
      }
    }
    tick()
    const id=setInterval(()=>{if(!document.hidden)tick()},30000)
    return()=>{live=false;clearInterval(id)}
  },[symbols.join(',')])
  const quotes=Object.fromEntries((market?.quotes||[]).map(item=>[item.symbol,item]))
  const held={}
  for(const holding of book.holdings||[]){
    const key=String(holding.ticker||'').toUpperCase()
    held[key]=held[key]||{shares:0,cost:0,currency:holding.currency||'USD',name:holding.name||''}
    held[key].shares+=holding.shares
    held[key].cost+=holding.cost||0
    held[key].name=held[key].name||holding.name||''
  }
  const watched=new Set((book.watchlist||[]).map(item=>String(item.ticker||'').toUpperCase()))
  const rows=[...new Set([...Object.keys(held),...watched])].map(symbol=>{
    const quote=quotes[symbol]||{}
    const item=(book.watchlist||[]).find(entry=>String(entry.ticker||'').toUpperCase()===symbol)||{}
    const hold=held[symbol]
    const currency=quote.currency||hold?.currency||'USD'
    const price=quote.price||0
    return {ticker:symbol,name:quote.name||item.name||hold?.name||symbol,industry:quote.industry||item.industry||'Uncategorized',held:!!hold,watched:watched.has(symbol),shares:hold?.shares||0,price,change:quote.change,changePct:quote.changePct,high:quote.high,low:quote.low,currency,value:hold?hold.shares*price*(book.fx[currency]||book.fx.USD||1):0,id:item.id}
  }).filter(row=>(scope==='all'||(scope==='held'?row.held:row.watched))&&match(row.ticker,row.name,row.industry))
  const groups=[]
  for(const row of rows){
    let group=groups.find(item=>item.industry===row.industry)
    if(!group)groups.push(group={industry:row.industry,rows:[]})
    group.rows.push(row)
  }
  async function addTicker(e){
    e.preventDefault()
    const symbol=ticker.trim().toUpperCase()
    if(!symbol)return
    if(watched.has(symbol))return alert('That ticker is already on the watch list.')
    try{
      await onWork(async()=>{
        const data=await loadMarket([symbol])
        const quote=data.quotes?.[0]
        if(!quote)throw Error(data.errors?.[0]||'Could not find that ticker on Finnhub.')
        await onSave({...book,watchlist:[...(book.watchlist||[]),{id:crypto.randomUUID(),ticker:quote.symbol,name:quote.name||symbol,industry:quote.industry||''}]})
        setTicker('')
      })
    }catch(err){
      alert(err.message||'Could not add that ticker.')
    }
  }
  return <>
    <Panel title="Live prices" note="Cove reads Finnhub quotes for shares you hold and tickers on this watch list. Prices refresh every 30 seconds while this page is open. Held tiles are sized by market value. Colour follows the day’s percent change.">
      <p className="note">{note}{market?.errors?.length?' · '+market.errors.join(' · '):''}</p>
      <form className="watch-add" onSubmit={addTicker}>
        <input value={ticker} onChange={e=>setTicker(e.target.value)} placeholder="AAPL" autoCapitalize="characters" aria-label="Watch list ticker"/>
        <button className="primary" disabled={busy}>Add ticker</button>
      </form>
      <div className="scope">
        {[['all','All'],['held','Holdings'],['watch','Watch list']].map(([id,title])=><button key={id} className={scope===id?'active':''} onClick={()=>setScope(id)}>{title}</button>)}
      </div>
    </Panel>
    <Panel title="Heat map" note="Green is up on the day. Red is down. A stronger colour means a larger move.">
      <Heatmap rows={rows}/>
    </Panel>
    <Panel title="Industries" note="Finnhub groups each company by industry. The industry figure is the average daily move of the tickers shown.">
      {groups.length?groups.map(group=>{
        const moves=group.rows.map(row=>row.changePct).filter(v=>v!=null)
        const avg=moves.length?moves.reduce((sum,v)=>sum+v,0)/moves.length:null
        return <section className="industry" key={group.industry}>
          <header><h3>{group.industry}</h3><b className={avg>0?'up':avg<0?'down':''}>{avg==null?'—':((avg>0?'+':'')+avg.toFixed(2)+'%')}</b></header>
          <Table heads={['Ticker','Name','Last','Day','Shares','Value','']} rows={group.rows.map(row=>[row.ticker,row.name,row.price?money(row.currency,row.price):'—',row.changePct==null?'—':((row.changePct>0?'+':'')+row.changePct.toFixed(2)+'%'),row.held?num(row.shares):'—',row.held?cash(row.value):'—',row.watched?<button key={row.ticker} onClick={()=>onSave({...book,watchlist:(book.watchlist||[]).filter(item=>item.id!==row.id)})}>Remove</button>:''])}/>
        </section>
      }):<p className="note">No tickers yet. Add a US symbol, or record shares on Accounts.</p>}
    </Panel>
  </>
}
function Panel({title,note,action,children}){
  return <section className="panel">
    <header><h2>{title}</h2>{action}</header>
    {note&&<p className="note">{note}</p>}
    {children}
  </section>
}
function tileWeight(book,account){
  return Math.sqrt(Math.abs(worthAed(book,account)))+1
}
function squarify(items,x,y,w,h){
  if(!items.length||w<=0||h<=0)return []
  const total=items.reduce((v,item)=>v+item.value,0)||1
  const scaled=items.map(item=>({...item,value:item.value/total*w*h}))
  const placed=[]
  let row=[], rest=scaled, cx=x, cy=y, cw=w, ch=h
  const side=()=>Math.min(cw,ch)
  const worst=(list,sum)=>{
    const max=Math.max(...list.map(i=>i.value)), min=Math.min(...list.map(i=>i.value)), s2=sum*sum, side2=side()**2
    return Math.max(side2*max/s2, s2/(side2*min))
  }
  const flush=()=>{
    const sum=row.reduce((v,item)=>v+item.value,0)
    if(cw>=ch){
      const rowW=sum/ch
      let oy=cy
      for(const item of row){
        const ih=item.value/rowW
        placed.push({...item,x:cx,y:oy,w:rowW,h:ih})
        oy+=ih
      }
      cx+=rowW; cw-=rowW
    }else{
      const rowH=sum/cw
      let ox=cx
      for(const item of row){
        const iw=item.value/rowH
        placed.push({...item,x:ox,y:cy,w:iw,h:rowH})
        ox+=iw
      }
      cy+=rowH; ch-=rowH
    }
    row=[]
  }
  while(rest.length){
    const next=rest[0], sum=row.reduce((v,item)=>v+item.value,0)
    if(!row.length||worst(row,sum)>=worst([...row,next],sum+next.value)){
      row.push(next); rest=rest.slice(1)
    }else flush()
  }
  if(row.length)flush()
  return placed
}
function TileMenu({items}){
  const btn=useRef(null)
  const [open,setOpen]=useState(false)
  const [pos,setPos]=useState({top:0,left:0})
  useEffect(()=>{
    if(!open)return
    const close=e=>{if(!e.target.closest?.('.tile-menu')&&e.target!==btn.current)setOpen(false)}
    const onKey=e=>{if(e.key==='Escape')setOpen(false)}
    const hide=()=>setOpen(false)
    document.addEventListener('mousedown',close)
    document.addEventListener('keydown',onKey)
    window.addEventListener('resize',hide)
    window.addEventListener('scroll',hide,true)
    return()=>{
      document.removeEventListener('mousedown',close)
      document.removeEventListener('keydown',onKey)
      window.removeEventListener('resize',hide)
      window.removeEventListener('scroll',hide,true)
    }
  },[open])
  function toggle(e){
    e.stopPropagation()
    const box=btn.current.getBoundingClientRect()
    const width=148, height=items.length*36+12
    const left=Math.max(8,Math.min(box.right-width,window.innerWidth-width-8))
    const top=box.bottom+6+height>window.innerHeight-8?Math.max(8,box.top-height-6):box.bottom+6
    setPos({top,left})
    setOpen(v=>!v)
  }
  return <>
    <button ref={btn} type="button" className="tile-more" aria-label="Account options" aria-expanded={open} aria-haspopup="menu" onClick={toggle}>⋯</button>
    {open&&createPortal(<div className="tile-menu" role="menu" style={{top:pos.top,left:pos.left}} onClick={e=>e.stopPropagation()}>
      {items.map(item=><button key={item.label} type="button" role="menuitem" className={item.danger?'danger':''} onClick={e=>{e.stopPropagation();setOpen(false);item.onClick()}}>{item.label}</button>)}
    </div>,document.body)}
  </>
}
function AccountTiles({book,accounts,cash,money,onOpen,actions}){
  const ref=useRef(null)
  const [box,setBox]=useState(()=>({w:typeof window==='undefined'?960:Math.max(280,window.innerWidth-48),h:380}))
  useEffect(()=>{
    const el=ref.current
    if(!el)return
    const measure=()=>setBox({w:el.clientWidth,h:Math.max(360,Math.min(720,Math.max(Math.round(el.clientWidth*0.48),accounts.length*64)))})
    measure()
    const ro=new ResizeObserver(measure)
    ro.observe(el)
    return()=>ro.disconnect()
  },[accounts.length])
  const layout=useMemo(()=>{
    const weights=accounts.map(a=>tileWeight(book,a))
    const peak=Math.max(...weights,1)
    const items=accounts.map((a,i)=>({account:a,value:Math.max(weights[i],peak*0.2)})).sort((a,b)=>b.value-a.value)
    return squarify(items,0,0,box.w,box.h)
  },[accounts,book,box])
  if(!accounts.length)return <p className="note">No entries yet.</p>
  const stacked=box.w>0&&box.w<640
  const cramped=!stacked&&layout.some(rect=>rect.w<200||rect.h<136)
  const cards=stacked||cramped
  const tiles=cards?accounts.map(account=>({account,compact:false})):layout.map(rect=>({account:rect.account,compact:rect.w<150||rect.h<118,rect}))
  return <div className={'tiles '+(cards?(stacked?'stack':'grid'):'mosaic')} ref={ref} style={cards?undefined:{height:box.h}}>{tiles.map(item=>{
    const a=item.account, native=(book.holdings||[]).some(h=>h.account===a.id)?worthAed(book,a)/book.fx[a.currency]:balance(book,a), compact=item.compact
    const style=item.rect?{left:item.rect.x+5,top:item.rect.y+5,width:Math.max(0,item.rect.w-10),height:Math.max(0,item.rect.h-10)}:undefined
    return <article className={'tile'+(native<0?' debt':'')+(compact?' compact':'')+(actions?' menu':'')} key={a.id} tabIndex={0} style={style} onClick={()=>onOpen?.(a)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onOpen?.(a)}}}>
      <small>{a.currency}{a.kind==='investment'?' · investment':native<0?' · liability':' · asset'}</small>
      <strong title={a.name}>{a.name}</strong>
      <b>{money(a.currency,native)}</b>
      <span>{cash(native*book.fx[a.currency])}</span>
      {!compact&&a.kind==='investment'?<em>Return {cash(investment(book,a).total)}</em>:!compact&&<em>Opening {money(a.currency,a.opening)}</em>}
      {actions?.(a)}
    </article>
  })}</div>
}
function Rows({items}){
  return <div className="rows">{items.length?items.map(item=><div className="row" key={item.key}><span>{item.title}{item.meta&&<small>{item.meta}</small>}</span><b>{item.value}</b></div>):<p className="note">No entries yet.</p>}</div>
}
function Table({heads,rows}){
  return <div className="scroll"><table><thead><tr>{heads.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.length?rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>):<tr><td colSpan={heads.length}>No entries yet.</td></tr>}</tbody></table></div>
}
function Chart({months,cash,base={}}){
  const wrap=useRef(null)
  const [hover,setHover]=useState(null)
  const [wide,setWide]=useState(true)
  const values=months.map(r=>r.close), min=Math.min(...values), span=Math.max(...values)-min||1
  const step=months.length>1?642/(months.length-1):0
  const points=values.map((v,i)=>[24+i*step,150-110*(v-min)/span])
  const labelEvery=months.length<=(wide?12:4)?(wide?1:2):Math.ceil(months.length/(wide?8:4))
  const active=hover==null?null:months[hover]
  useEffect(()=>{
    const el=wrap.current
    if(!el)return
    const measure=()=>setWide(el.clientWidth>=640)
    measure()
    const ro=new ResizeObserver(measure)
    ro.observe(el)
    return()=>ro.disconnect()
  },[])
  function nearest(e){
    const point=e.touches?.[0]||e.changedTouches?.[0]||e
    const box=e.currentTarget.getBoundingClientRect()
    const x=(point.clientX-box.left)/box.width*690
    let best=0,dist=Infinity
    points.forEach((p,i)=>{const d=Math.abs(p[0]-x);if(d<dist){dist=d;best=i}})
    setHover(best)
  }
  return <div className="chart-wrap" ref={wrap} onMouseLeave={()=>setHover(null)}>
    <svg className="chart" viewBox="0 0 690 190" role="img" aria-label="Projected month-end balances" onMouseMove={nearest} onClick={nearest} onTouchStart={nearest}>
      {[30,85,140].map(y=><path key={y} d={'M16 '+y+'h658'} />)}
      <polyline points={points.map(p=>p.join(',')).join(' ')} />
      {points.map(([x,y],i)=><g key={months[i].m}>
        <circle className="hit" cx={x} cy={y} r="12" onMouseEnter={()=>setHover(i)} onFocus={()=>setHover(i)} tabIndex={0}/>
        <circle className={hover===i?'on':''} cx={x} cy={y} r={hover===i?5.5:3.5}/>
        {(i%labelEvery===0||i===months.length-1)&&<text x={x} y="178">{label(months[i].m)}</text>}
      </g>)}
    </svg>
    {active&&<div className="chart-tip" style={{left:(points[hover][0]/690*100)+'%',top:(points[hover][1]/190*100)+'%'}}>
      <strong>{label(active.m)}</strong>
      <span>Income {cash(active.income)}</span>
      <span>Spending {cash(active.expense)}</span>
      <span>Net flow {cash(active.net)}</span>
      <span>Closing {cash(active.close)}</span>
      <span>Baseline {base[active.m]==null?'—':cash(base[active.m])}</span>
    </div>}
  </div>
}

function Editor({modal,book,busy,onClose,onSave,onReview}){
  const current=modal.index==null?{}:(modal.type==='account'?book.accounts:modal.type==='tx'?book.tx:modal.type==='plan'?book.plans:modal.type==='goal'?book.goals:book.checks)[modal.index]||{}
  const [formError,setFormError]=useState('')
  const [review,setReview]=useState(null)
  const title={account:current.id?'Edit account':'Account',tx:modal.index==null?'Transaction':'Edit transaction',transfer:'Transfer',holding:'US ticker',plan:modal.index==null?'Plan item':'Edit plan item',goal:current.id?'Edit goal':'Goal',pay:modal.type==='pay'&&settlementOf(book,modal.category)?'Edit payment':'Confirm payment',finalize:'Finalize payment',check:modal.account?'Update market value':'Confirm closing balance',import:'Import activity',setup:'Import setup',restore:'Restore backup',review:'Review import'}[modal.type]

  async function submit(e){
    e.preventDefault()
    const data=Object.fromEntries(new FormData(e.target))
    try{
      if(modal.type==='restore'){
        const x=ready(JSON.parse(await data.file.text()))
        if(!checkBackup(x))throw Error('Invalid backup')
        if(confirm('Replace the entire workspace?'))await onSave(x)
        return
      }
      if(modal.type==='setup'){
        const files=await Promise.all([...e.target.elements.files.files].map(async file=>({name:file.name,text:await file.text()})))
        const next=parseSetup(files)
        if(!checkBackup(next))throw Error('Imported data is incomplete.')
        if(confirm('Replace the entire workspace with '+next.accounts.length+' accounts, '+next.plans.length+' plans and '+next.tx.length+' transactions?'))await onSave(next)
        return
      }
      if(modal.type==='import'){
        const rows=fillCategories(book,parse(await data.file.text(),data.account,book.tx))
        setReview(rows)
        onReview({type:'review',rows,account:data.account})
        return
      }
      if(modal.type==='review'){
        const next={...book,tx:[...book.tx]}
        modal.rows.forEach((row,j)=>{if(data['r'+j])next.tx.push(stampTx(book,{...row.t,category:data['c'+j]||row.t.category}))})
        await onSave(next)
        return
      }
      if(modal.type==='transfer'){
        if(!data.from||!data.to||data.amount===''||!data.date)throw Error('Choose both accounts, the amount and the date.')
        await onSave(postTransfer(book,data.from,data.to,+data.amount,data.date,data.note||'Transfer'))
        return
      }
      if(modal.type==='holding'){
        if(!data.ticker||data.shares===''||+data.shares<=0||data.cost==='')throw Error('Enter a US ticker, the shares you own and the total cost.')
        const quotes=await loadQuotes([data.ticker])
        const quote=quotes.quotes?.[0]
        if(!quote)throw Error(quotes.errors?.[0]||'Could not find that US ticker.')
        const next=structuredClone(ready(book))
        let account=data.account
        if(!account){
          account=crypto.randomUUID()
          next.accounts.push({id:account,name:'Brokerage',currency:quote.currency||'USD',opening:0,kind:'investment',cost:0,realized:0})
        }
        const ticker=quote.symbol
        const existing=(next.holdings||[]).find(h=>h.account===account&&h.ticker===ticker)
        const item={id:existing?.id||crypto.randomUUID(),account,ticker,shares:+data.shares,cost:+data.cost,price:quote.price,currency:quote.currency,name:quote.name,exchange:quote.exchange}
        if(existing)next.holdings[next.holdings.indexOf(existing)]=item
        else next.holdings.push(item)
        await onSave(next)
        return
      }
      for(const k in data){if(typeof data[k]==='string')data[k]=data[k].trim()}
      if(modal.type==='goal'){
        if(!data.name||!data.currency||!data.due||data.target===''||data.saved===''||data.monthly==='')throw Error('Complete the goal name, target, currency, saved amount, monthly contribution and target month.')
        if(+data.target<=0||+data.saved<0||+data.monthly<0)throw Error('Use a positive target and zero or more for saved and monthly amounts.')
      }else if(modal.type==='pay'){
        if(data.paid===''||+data.paid<0||!data.account||!data.date)throw Error('Enter the amount paid, account and date.')
      }else if(modal.type==='finalize'){
        const item=settlementOf(book,modal.category)
        if(!item)throw Error('Confirm the payment first.')
        if(settleGap(book,item).kind!=='match'&&!data.postAccount)throw Error('Choose the account for the surplus or shortfall.')
      }else if(modal.type==='account'){
        if(!data.name||data.opening==='')throw Error('Complete the account name and opening balance.')
      }else for(const k in data){if(data[k]===''||data[k]==null)throw Error('Complete all fields.')}
      const next=structuredClone(ready(book))
      if(modal.type==='account'){
        const kind=data.kind==='investment'?'investment':'cash'
        const item={id:current.id||crypto.randomUUID(),name:data.name,currency:current.currency||data.currency,opening:+data.opening,kind,cost:kind==='investment'?+(data.cost||data.opening):undefined,realized:kind==='investment'?+(current.realized||0):undefined}
        if(modal.index==null)next.accounts.push(item);else next.accounts[modal.index]={...current,...item,currency:current.currency}
      }else if(modal.type==='plan'){
        if(data.category.toLowerCase()==='transfer')throw Error('Transfers are excluded from plans.')
        const item={category:data.category,currency:data.currency,amount:+data.amount,start:data.start,once:data.once==='yes'}
        if(modal.index==null)next.plans.push(item);else next.plans[modal.index]=item
      }else if(modal.type==='goal'){
        const item={id:current.id||crypto.randomUUID(),name:data.name,target:+data.target,currency:data.currency,due:data.due,saved:+data.saved,monthly:+data.monthly,account:data.account||'',note:data.note||'',done:data.done==='yes'}
        if(modal.index==null)next.goals.push(item);else next.goals[modal.index]=item
      }else if(modal.type==='pay'){
        const plan=planTotal(book,modal.category), existing=settlementOf(next,modal.category)
        if(existing?.final)throw Error('This payment is already finalized.')
        const item={id:existing?.id||crypto.randomUUID(),category:modal.category,month,planned:plan.amount,paid:+data.paid,currency:plan.currency,account:data.account,date:data.date,final:false,postAccount:'',postAmount:0}
        if(existing)next.settlements[next.settlements.indexOf(existing)]=item;else next.settlements.push(item)
      }else if(modal.type==='finalize'){
        const item=settlementOf(next,modal.category)
        await onSave(applySettlement(next,item.id,data.postAccount||''))
        return
      }else if(modal.type==='check'){
        if(book.checks.some(c=>c.date===data.date&&c.account===data.account&&book.checks.indexOf(c)!==modal.index))throw Error('Remove the existing confirmation for that date first.')
        const item={account:data.account,date:data.date,amount:+data.amount}
        if(modal.index==null)next.checks.push(item);else next.checks[modal.index]=item
      }else{
        if(data.category.toLowerCase()==='transfer')data.category='Transfer'
        const item=stampTx(next,{account:data.account,date:data.date,note:data.note,category:data.category||suggestCategory(book,data.note,+data.amount),amount:+data.amount,rate:current.rate})
        if(modal.index==null)next.tx.push(item);else next.tx[modal.index]={...current,...item}
      }
      await onSave(next)
    }catch(err){setFormError(err.message)}
  }

  const shown=modal.type==='review'?modal:null
  return <div className="overlay" onClick={onClose}>
    <form className="dialog" onClick={e=>e.stopPropagation()} onSubmit={submit}>
      <header><h2>{title}</h2><button type="button" onClick={onClose}>×</button></header>
      {modal.type==='account'&&<><label>Account name<input required name="name" defaultValue={current.name||''}/></label><label>Type<select name="kind" defaultValue={current.kind||'cash'}><option value="cash">Cash or card</option><option value="investment">Investment</option></select></label>{current.id?<p className="note">Currency · {current.currency}</p>:<label>Currency<select name="currency" defaultValue={current.currency||'AED'}>{Object.keys(book.fx).map(c=><option key={c}>{c}</option>)}</select></label>}<label>Opening balance (negative for debt)<input required name="opening" type="number" step=".01" defaultValue={current.opening??0}/></label><label>Cost basis (investments)<input name="cost" type="number" step=".01" defaultValue={current.cost??current.opening??0}/></label></>}
      {modal.type==='tx'&&<TxFields book={book} current={current}/>}
      {modal.type==='transfer'&&<><label>From<select required name="from" defaultValue={book.accounts[0]?.id}>{book.accounts.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label><label>To<select required name="to" defaultValue={book.accounts[1]?.id}>{book.accounts.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label><label>Date<input required name="date" type="date" max={today} defaultValue={today}/></label><label>Description<input name="note" defaultValue="Transfer"/></label><label>Amount in the source currency<input required name="amount" type="number" step=".01" min="0.01"/></label></>}
      {modal.type==='holding'&&<><p className="note">Use a Nasdaq or NYSE symbol such as AAPL or ACHR. Cove looks up the latest price and adds the holding to net worth.</p><label>Account<select name="account" defaultValue={book.accounts.find(a=>a.kind==='investment')?.id||''}><option value="">New brokerage account</option>{book.accounts.filter(a=>a.kind==='investment').map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label><label>Ticker<input required name="ticker" placeholder="ACHR" autoCapitalize="characters"/></label><label>Shares<input required name="shares" type="number" step="any" min="0.000001"/></label><label>Total cost in the share currency<input required name="cost" type="number" step="0.01" min="0"/></label></>}
      {modal.type==='plan'&&<><label>Category<input required name="category" defaultValue={current.category||''}/></label><label>Currency<select name="currency" defaultValue={current.currency||'AED'}>{Object.keys(book.fx).map(c=><option key={c}>{c}</option>)}</select></label><label>Amount<input required name="amount" type="number" step=".01" defaultValue={current.amount??''}/></label><label>Starting month<input required name="start" type="month" defaultValue={current.start||month}/></label><label>Frequency<select name="once" defaultValue={current.once?'yes':'no'}><option value="no">Monthly</option><option value="yes">One time</option></select></label></>}
      {modal.type==='goal'&&<><label>Goal name<input required name="name" defaultValue={current.name||''} placeholder="Purchase a car"/></label><label>Target amount<input required name="target" type="number" step=".01" min="0.01" defaultValue={current.target??''}/></label><label>Currency<select name="currency" defaultValue={current.currency||'AED'}>{Object.keys(book.fx).map(c=><option key={c}>{c}</option>)}</select></label><label>Already saved<input required name="saved" type="number" step=".01" min="0" defaultValue={current.saved??0}/></label><label>Monthly contribution<input required name="monthly" type="number" step=".01" min="0" defaultValue={current.monthly??0}/></label><label>Target month<input required name="due" type="month" defaultValue={current.due||shift(6)}/></label><label>Saved in account<select name="account" defaultValue={current.account||''}><option value="">Not linked</option>{book.accounts.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label><label>Details<textarea name="note" rows="3" defaultValue={current.note||''} placeholder="Make, model, deposit, fees…"/></label>{current.id&&<label>Status<select name="done" defaultValue={current.done?'yes':'no'}><option value="no">Active</option><option value="yes">Done</option></select></label>}</>}
      {modal.type==='pay'&&(()=>{const item=settlementOf(book,modal.category), plan=planTotal(book,modal.category);return <><p className="note">{modal.category} · planned {plan.currency} {num(Math.abs(plan.amount))}. This stays editable until you finalize.</p><label>Amount paid<input required name="paid" type="number" step=".01" min="0" defaultValue={item?.paid??''}/></label><AccountSelect book={book} value={item?.account}/><label>Date<input required name="date" type="date" max={today} defaultValue={item?.date||today}/></label></>})()}
      {modal.type==='finalize'&&(()=>{const item=settlementOf(book,modal.category), gap=settleGap(book,item);return <><p className="note">{modal.category} · planned {num(Math.abs(gap.plan.amount))} · paid {num(item.paid)}. {gap.kind==='match'?'The amounts match.':gap.kind==='surplus'?'Surplus '+num(Math.abs(gap.extra))+' AED will be posted to the account you choose.':'Shortfall '+num(Math.abs(gap.extra))+' AED will be posted to the account you choose.'}</p>{gap.kind!=='match'&&<label>Post {gap.kind} to<select required name="postAccount" defaultValue="">{<option value="">Choose account</option>}{book.accounts.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label>}</>})()}
      {modal.type==='check'&&<><AccountSelect book={book} value={current.account||modal.account}/><label>Date<input required name="date" type="date" max={today} defaultValue={current.date||today}/></label><label>{modal.account?'Market value':'Confirmed balance'}<input required name="amount" type="number" step=".01" defaultValue={current.amount??''}/></label></>}
      {modal.type==='import'&&<><AccountSelect book={book}/><p className="note">CSV header</p><code>date,description,amount,category</code><p className="note">Use YYYY-MM-DD and signed amounts in the account currency.</p><label>Statement<input required name="file" type="file" accept=".csv,text/csv"/></label></>}
      {modal.type==='setup'&&<><p className="note">Select the filled CSV copies: accounts is required. Rates, plans, activity and checkpoints are optional.</p><label>Setup CSV files<input required name="files" type="file" accept=".csv,text/csv" multiple/></label></>}
      {modal.type==='restore'&&<label>Cove JSON<input required name="file" type="file" accept="application/json,.json"/></label>}
      {shown&&<><p className="note">Possible duplicates are unchecked. Empty categories are suggested from earlier activity, plans and the description. Review transfers before saving.</p><Table heads={['Use','Date','Description','Amount','Category']} rows={shown.rows.map(({t,duplicate,suggested},j)=>[<input key={j} type="checkbox" name={'r'+j} defaultChecked={!duplicate}/>,t.date,t.note,num(t.amount),<input key={'c'+j} name={'c'+j} defaultValue={t.category} list="cats" title={suggested?'Suggested category':''}/>])}/></>}
      <datalist id="cats">{[...new Set(['Everyday','Transfer','Goal contribution','Investment contribution',...book.plans.map(p=>p.category)])].map(c=><option key={c} value={c}/>)}</datalist>
      {formError&&<p className="error">{formError}</p>}
      <button className="primary" disabled={busy}>{modal.type==='import'?'Review':modal.type==='restore'?'Restore':modal.type==='setup'?'Import':modal.type==='review'?'Import selected':'Save'}</button>
    </form>
  </div>
}
function AccountSelect({book,value}){
  return <label>Account<select required name="account" defaultValue={value||book.accounts[0]?.id}>{book.accounts.map(a=><option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label>
}
function TxFields({book,current}){
  const [note,setNote]=useState(current.note||'')
  const [amount,setAmount]=useState(current.amount??'')
  const [category,setCategory]=useState(current.category||'')
  function suggest(){
    if(!category)setCategory(suggestCategory(book,note,+amount||0))
  }
  return <><AccountSelect book={book} value={current.account}/><label>Date<input required name="date" type="date" max={today} defaultValue={current.date||today}/></label><label>Description<input required name="note" value={note} onChange={e=>setNote(e.target.value)} onBlur={suggest}/></label><label>Category<input required name="category" value={category} onChange={e=>setCategory(e.target.value)} onFocus={suggest} list="cats"/></label><label>Amount (+ income / − expense)<input required name="amount" type="number" step=".01" value={amount} onChange={e=>setAmount(e.target.value)}/></label></>
}
