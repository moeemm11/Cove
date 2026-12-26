const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const today=iso(new Date()), month=today.slice(0,7)
const shift=(i,m=month)=>iso(new Date(+m.slice(0,4),+m.slice(5)-1+i,1)).slice(0,7)
const blank=()=>({version:1,fx:{AED:1,SGD:2.82,EGP:0.0682,USD:3.67},accounts:[],tx:[],plans:[],goals:[],settlements:[],checks:[],holdings:[],watchlist:[],base:{},rates:[],scenario:null})
const round2=v=>Math.round((v+Number.EPSILON)*100)/100
const adjustment=c=>['plan surplus','plan shortfall'].includes(String(c||'').toLowerCase())
const transfer=c=>String(c||'').toLowerCase()==='transfer'
const savingCat=c=>['goal contribution','investment contribution'].includes(String(c||'').toLowerCase())
function accountOf(s,id){return s.accounts.find(a=>a.id===id)}
function txRate(s,t){
 if(t.rate>0)return t.rate
 const a=accountOf(s,t.account)
 return a?s.fx[a.currency]:1
}
function txAed(s,t){return t.amount*txRate(s,t)}
function activeGoal(s,category){
 return (s.goals||[]).find(g=>!g.done&&g.name.toLowerCase()===String(category||'').toLowerCase())
}
function settledFinal(s,category,m){
 const item=settlementOf(s,category,m)
 return item&&item.final?item:null
}
function skipFlow(s,t){
 if(transfer(t.category)||adjustment(t.category)||savingCat(t.category)||activeGoal(s,t.category))return true
 const item=settledFinal(s,t.category,t.date.slice(0,7))
 return !!(item&&t.settle!==item.id)
}
function defaultScenario(s){
 const cost=planCost(s)
 return {years:20,save:Math.max(0,round2(cost.monthlyNet)),inflation:3,returns:6,income:round2(cost.monthlyIncome),spend:Math.max(0,round2(cost.monthly)),interrupt:0,retire:15,withdraw:4}
}
function ready(s){
 if(!Array.isArray(s.goals))s.goals=[]
 if(!Array.isArray(s.settlements))s.settlements=[]
 if(!Array.isArray(s.rates))s.rates=[]
 if(!Array.isArray(s.accounts))s.accounts=[]
 if(!Array.isArray(s.tx))s.tx=[]
 if(!Array.isArray(s.holdings))s.holdings=[]
 if(!Array.isArray(s.watchlist))s.watchlist=[]
 for(const a of s.accounts){
  a.kind=a.kind==='investment'?'investment':'cash'
  if(a.kind==='investment'){
   if(!Number.isFinite(a.cost))a.cost=a.opening
   if(!Number.isFinite(a.realized))a.realized=0
  }
 }
 for(const t of s.tx)if(!(t.rate>0))t.rate=txRate(s,t)
 if(!s.scenario||typeof s.scenario!=='object')s.scenario=defaultScenario(s)
 return s
}
function snapshotRates(s,fx=s.fx){
 const next=ready({...s,fx:{...fx}})
 const last=next.rates[next.rates.length-1]
 if(!last||last.date!==today||['SGD','EGP','USD'].some(k=>last.fx[k]!==fx[k]))next.rates=[...next.rates.filter(r=>r.date!==today),{date:today,fx:{...fx}}]
 return next
}
function stampTx(s,t){
 const a=accountOf(s,t.account)
 return {...t,rate:t.rate>0?t.rate:(a?s.fx[a.currency]:1)}
}
function planTotal(s,category,m=month){
 let aed=0,currency='AED',amount=0
 for(const p of s.plans)if(p.category.toLowerCase()===category.toLowerCase()&&(p.once?p.start===m:p.start<=m)){
  aed+=p.amount*s.fx[p.currency];currency=p.currency;amount+=p.amount
 }
 return {aed,currency,amount}
}
function settlementOf(s,category,m=month){
 if(!category)return
 return (s.settlements||[]).find(x=>x.month===m&&String(x.category||'').toLowerCase()===String(category).toLowerCase())
}
function settleGap(s,item){
 const plan=planTotal(s,item.category,item.month),paid=Math.abs(item.paid)*s.fx[item.currency]
 const extra=plan.aed>=0?paid-Math.abs(plan.aed):Math.abs(plan.aed)-paid
 return {plan,paid,extra:round2(extra),kind:extra>0.001?'surplus':extra<-0.001?'shortfall':'match'}
}
function applySettlement(s,id,postAccount=''){
 const next=ready(structuredClone(s)),item=next.settlements.find(x=>x.id===id)
 if(!item)throw Error('Confirm the payment first.')
 if(item.final)throw Error('This payment is already finalized.')
 const gap=settleGap(next,item),pay=next.accounts.find(a=>a.id===item.account)
 if(!pay)throw Error('Choose the account that paid or received this item.')
 const signed=gap.plan.aed<0?-Math.abs(item.paid):Math.abs(item.paid)
 const posted=round2(signed*next.fx[item.currency]/next.fx[pay.currency])
 next.tx=next.tx.filter(t=>t.settle!==item.id)
 const match=next.tx.find(t=>!t.settle&&t.account===pay.id&&t.date.slice(0,7)===item.month&&t.category.toLowerCase()===item.category.toLowerCase()&&Math.abs(t.amount-posted)<0.02)
 if(match)match.settle=item.id
 else next.tx.push(stampTx(next,{account:pay.id,date:item.date,note:item.category+' payment',category:item.category,amount:posted,settle:item.id}))
 item.postAccount=''
 item.postAmount=0
 if(gap.kind!=='match'){
  const dest=next.accounts.find(a=>a.id===postAccount)
  if(!dest)throw Error('Choose the account for the surplus or shortfall.')
  const aed=gap.kind==='surplus'?Math.abs(gap.extra):-Math.abs(gap.extra)
  if(gap.kind==='shortfall'&&dest.id!==pay.id){
   next.tx.push(stampTx(next,{account:pay.id,date:item.date,note:item.category+' shortfall moved',category:'Plan shortfall',amount:round2(Math.abs(gap.extra)/next.fx[pay.currency]),settle:item.id}))
  }
  if(!(gap.kind==='shortfall'&&dest.id===pay.id)){
   next.tx.push(stampTx(next,{account:dest.id,date:item.date,note:item.category+' '+gap.kind+' · '+item.month,category:gap.kind==='surplus'?'Plan surplus':'Plan shortfall',amount:round2(aed/next.fx[dest.currency]),settle:item.id}))
  }
  item.postAccount=dest.id
  item.postAmount=round2(aed/next.fx[dest.currency])
 }
 item.final=true
 item.planned=gap.plan.amount
 return next
}
function monthsUntil(due,from=month){
 const end=due<from?from:due
 return Math.max(1,(+end.slice(0,4)-+from.slice(0,4))*12+(+end.slice(5,7)-+from.slice(5,7))+1)
}
function goalDue(g){return g.due<month?month:g.due}
function goalProgress(s,g){
 const target=g.target*s.fx[g.currency],saved=Math.max(0,g.saved)*s.fx[g.currency],left=Math.max(0,target-saved)
 const months=monthsUntil(g.due),need=left/months,monthly=Math.max(0,g.monthly)*s.fx[g.currency]
 return {target,saved,left,months,need,monthly,pct:target?Math.min(100,saved/target*100):0,onTrack:!!g.done||monthly+1e-9>=need,due:goalDue(g)}
}
function sample(){
 const s=blank()
 s.accounts=['Everyday','Singapore savings','Egypt savings','Credit card'].map((name,i)=>({name,id:String(i),currency:['AED','SGD','EGP','AED'][i],opening:[72000,18000,55000,-2100][i]}))
 s.plans=[['Salary',24000],['Family',-3000],['Housing',-5400],['Everyday',-3800],['Flights',-2600,2],['Home deposit',-300000,6,'EGP']].map(([category,amount,n,currency])=>({category,amount,start:shift(n||0),once:!!n,currency:currency||'AED'}))
 s.tx=[['Salary',24000],['Housing',-5400],['Family',-3000],['Everyday',-810],['Everyday',-235]].map(([category,amount],i)=>({category,amount,date:month+'-01',account:i===4?'3':'0',note:['Payroll','Rent','Family support','Groceries','Dinner'][i]}))
 return s
}
function balance(s,a,date=today,exclusive=false){
 const checks=s.checks.filter(c=>c.account===a.id&&(exclusive?c.date<date:c.date<=date)).sort((x,y)=>y.date.localeCompare(x.date))
 const last=checks[0]
 return s.tx.filter(t=>t.account===a.id&&t.date<=date&&(!last||t.date>last.date)).reduce((v,t)=>v+t.amount,last?last.amount:a.opening)
}
function cashBook(s,a){
 return s.tx.filter(t=>t.account===a.id&&t.date<=today).reduce((v,t)=>v+t.amount,a.opening)
}
function holdingsOf(s,a){return (s.holdings||[]).filter(h=>h.account===a.id)}
function holdingAed(s,h){
 const fx=s.fx[h.currency]||s.fx.USD||1
 return (h.shares||0)*(h.price||0)*fx
}
function worthAed(s,a){
 const rows=holdingsOf(s,a)
 if(rows.length)return cashBook(s,a)*s.fx[a.currency]+rows.reduce((v,h)=>v+holdingAed(s,h),0)
 return balance(s,a)*s.fx[a.currency]
}
function markHoldings(s,quotes){
 const next=ready(structuredClone(s))
 const by=Object.create(null)
 for(const quote of quotes||[])by[String(quote.symbol||'').toUpperCase()]=quote
 for(const holding of next.holdings){
  const quote=by[holding.ticker]
  if(!quote||!(quote.price>0))continue
  holding.price=quote.price
  holding.currency=quote.currency||holding.currency||'USD'
  holding.name=quote.name||holding.name
  holding.exchange=quote.exchange||holding.exchange
 }
 return next
}
function report(s,count=12){
 const values=s.accounts.map(a=>worthAed(s,a))
 const assets=values.reduce((v,x)=>v+Math.max(x,0),0),debt=values.reduce((v,x)=>v-Math.min(x,0),0)
 const actual=Object.create(null)
 for(const t of s.tx)if(t.date.startsWith(month)&&!skipFlow(s,t)){
 const key=t.category.toLowerCase()
 actual[key]=(actual[key]||0)+txAed(s,t)
 }
 let close=assets-debt
 const months=Array.from({length:count},(_,i)=>{
 const m=shift(i),plan=Object.create(null)
 for(const p of s.plans)if(p.once?p.start===m:p.start<=m){
 const k=p.category.toLowerCase()
 plan[k]=(plan[k]||0)+p.amount*s.fx[p.currency]
 }
 for(const g of s.goals||[])if(!g.done&&goalDue(g)===m){
 const k=g.name.toLowerCase()
 const bought=s.tx.filter(t=>t.date.startsWith(m)&&t.category.toLowerCase()===k&&t.amount<0).reduce((v,t)=>v-txAed(s,t),0)
 plan[k]=(plan[k]||0)-Math.max(0,g.target*s.fx[g.currency]-bought)
 }
 const rows=[...new Set([...Object.keys(plan),...Object.keys(i?{}:actual)])].map(k=>{
 const target=plan[k]||0,spent=i?0:actual[k]||0
 const closed=!i&&settlementOf(s,k,m)?.final
 const left=closed?0:target<0?Math.min(0,target-spent):target>0?Math.max(0,target-spent):0
 return {k,target,spent,left}
 })
 const total=f=>rows.reduce((v,r)=>v+f(r),0)
 const pending=total(r=>r.left)
 close+=pending
 return {m,rows,close,pending,net:total(r=>r.left+r.spent),income:total(r=>Math.max(0,r.left+r.spent)),expense:total(r=>Math.max(0,-r.left-r.spent))}
 })
 return {assets,debt,months}
}
function spend(s,from,to,category='',account=''){
 const byCat=Object.create(null),byAcc=Object.create(null),byMonth=Object.create(null),rows=[]
 let total=0
 for(const t of s.tx){
  if(t.date<from||t.date>to||t.amount>=0||skipFlow(s,t))continue
  if(account&&t.account!==account)continue
  if(category&&t.category.toLowerCase()!==category.toLowerCase())continue
  const a=s.accounts.find(x=>x.id===t.account)
  if(!a)continue
  const v=-txAed(s,t),cat=t.category.toLowerCase(),m=t.date.slice(0,7)
  total+=v
  if(!byCat[cat])byCat[cat]={k:t.category,v:0,n:0}
  byCat[cat].v+=v;byCat[cat].n++
  if(!byAcc[a.id])byAcc[a.id]={id:a.id,k:a.name,v:0,n:0}
  byAcc[a.id].v+=v;byAcc[a.id].n++
  byMonth[m]=(byMonth[m]||0)+v
  rows.push({...t,aed:v,name:a.name,currency:a.currency})
 }
 const list=o=>Object.values(o).sort((x,y)=>y.v-x.v)
 return {total,count:rows.length,rows,byCategory:list(byCat),byAccount:list(byAcc),byMonth}
}
function planCost(s,m=month){
 let income=0,recurring=0,once=0,monthly=0,monthlyIncome=0
 for(const p of s.plans){
  const v=p.amount*s.fx[p.currency]
  if(!p.once)v>0?monthlyIncome+=v:monthly-=v
  if(p.once){if(p.start===m)v>0?income+=v:once-=v}
  else if(p.start<=m)v>0?income+=v:recurring-=v
 }
 for(const g of s.goals||[])if(!g.done){
  const due=goalDue(g),save=g.monthly*s.fx[g.currency],buy=g.target*s.fx[g.currency]
  monthly+=save
  if(m<due)recurring+=save
  if(m===due)once+=buy
 }
 return {income,recurring,once,cost:recurring+once,net:income-recurring-once,monthly,monthlyIncome,monthlyNet:monthlyIncome-monthly}
}
function csv(raw){
 const lines=[];let row=[],field='',quoted=false
 raw=String(raw).replace(/^\uFEFF/,'')
 for(let i=0;i<raw.length;i++){
 const c=raw[i]
 if(c==='"'){if(quoted&&raw[i+1]==='"'){field+='"';i++}else quoted=!quoted}
 else if(!quoted&&(c===','||c==='\n')){row.push(field.trim());field='';if(c==='\n'){lines.push(row);row=[]}}
 else field+=c
 }
 if(quoted)throw Error('Unclosed quote')
 row.push(field.trim());lines.push(row)
 return lines.filter(r=>r.some(Boolean))
}
const setupHeaders={
 rates:'currency,aed_per_unit',
 accounts:'name,currency,opening',
 plans:'category,amount,currency,start,repeat',
 activity:'account,date,description,amount,category',
 checkpoints:'account,date,amount'
}
const fxCodes=['AED','SGD','EGP','USD']
const money2=v=>/^[-+]?\d+(\.\d{1,2})?$/.test(v)&&Number.isFinite(+v)
const validDay=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&d<=today&&iso(new Date(d+'T12:00'))===d
function setupKind(header){
 const key=header.map(h=>h.toLowerCase()).join(',')
 return Object.keys(setupHeaders).find(k=>setupHeaders[k]===key)
}
function parseSetup(files,makeId=()=>crypto.randomUUID()){
 const book=blank(),seen={},byName=Object.create(null)
 if(!files.length)throw Error('Choose at least the accounts template.')
 for(const file of files){
  const rows=csv(file.text),header=rows[0],kind=header&&setupKind(header)
  if(!kind)throw Error((file.name||'File')+': use one of the Cove setup templates.')
  if(seen[kind])throw Error('Import only one '+kind+' file.')
  seen[kind]=rows.slice(1)
 }
 if(!seen.accounts||!seen.accounts.length)throw Error('Add at least one account row.')
 if(seen.rates)for(const [i,row] of seen.rates.entries()){
  const [currency,rate,extra]=row,n=+(rate||'')
  if(extra||!fxCodes.includes(currency)||!Number.isFinite(n)||n<=0)throw Error('Rates row '+(i+2)+': use AED, SGD, EGP or USD and a positive rate.')
  if(currency==='AED'&&n!==1)throw Error('AED rate must stay 1.')
  book.fx[currency]=n
 }
 for(const [i,row] of seen.accounts.entries()){
  const [name,currency,opening,extra]=row
  if(extra||!name||!fxCodes.includes(currency)||!money2(opening))throw Error('Accounts row '+(i+2)+': name, currency and opening are required.')
  const key=name.toLowerCase()
  if(byName[key])throw Error('Accounts row '+(i+2)+': duplicate name.')
  const account={id:makeId(),name,currency,opening:+opening}
  book.accounts.push(account);byName[key]=account
 }
 if(seen.plans)for(const [i,row] of seen.plans.entries()){
  const [category,amount,currency,start,repeat,extra]=row,once=/^(once|yes)$/i.test(repeat||''),monthly=/^(monthly|no)$/i.test(repeat||'')
  if(extra||!category||!money2(amount)||!fxCodes.includes(currency)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(start||'')||(!once&&!monthly))throw Error('Plans row '+(i+2)+': category, amount, currency, YYYY-MM start and monthly or once.')
  if(category.toLowerCase()==='transfer')throw Error('Plans row '+(i+2)+': transfers are excluded from plans.')
  book.plans.push({category,amount:+amount,currency,start,once})
 }
 if(seen.activity)for(const [i,row] of seen.activity.entries()){
  const [name,date,note,amount,category,extra]=row,account=byName[(name||'').toLowerCase()]
  if(extra||!account||!validDay(date||'')||!note||!money2(amount)||!+amount||!category)throw Error('Activity row '+(i+2)+': matching account, YYYY-MM-DD date through today, description, non-zero amount and category.')
  book.tx.push(stampTx(book,{account:account.id,date,note,amount:+amount,category:category.toLowerCase()==='transfer'?'Transfer':category}))
 }
 if(seen.checkpoints)for(const [i,row] of seen.checkpoints.entries()){
  const [name,date,amount,extra]=row,account=byName[(name||'').toLowerCase()]
  if(extra||!account||!validDay(date||'')||!money2(amount))throw Error('Checkpoints row '+(i+2)+': matching account, YYYY-MM-DD date through today and amount.')
  if(book.checks.some(c=>c.account===account.id&&c.date===date))throw Error('Checkpoints row '+(i+2)+': one confirmation per account and date.')
  book.checks.push({account:account.id,date,amount:+amount})
 }
 return ready(book)
}
const setupTemplates={
'rates.csv':'currency,aed_per_unit\nAED,1\nSGD,2.82\nEGP,0.0682\nUSD,3.67\n',
'accounts.csv':'name,currency,opening\nEXAMPLE Everyday,AED,72000.00\nEXAMPLE Singapore savings,SGD,18000.00\nEXAMPLE Egypt savings,EGP,55000.00\nEXAMPLE Credit card,AED,-2100.00\nEXAMPLE Cash,AED,0.00\n',
'plans.csv':'category,amount,currency,start,repeat\nSalary,24000.00,AED,'+month+',monthly\nFamily,-3000.00,AED,'+month+',monthly\nHousing,-5400.00,AED,'+month+',monthly\nEveryday,-3800.00,AED,'+month+',monthly\nFlights,-2600.00,AED,'+shift(2)+',once\nHome deposit,-300000.00,EGP,'+shift(6)+',once\n',
'activity.csv':'account,date,description,amount,category\nEXAMPLE Everyday,'+month+'-01,Payroll,24000.00,Salary\nEXAMPLE Everyday,'+month+'-01,Rent,-5400.00,Housing\nEXAMPLE Everyday,'+month+'-01,Family support,-3000.00,Family\nEXAMPLE Everyday,'+month+'-01,Groceries,-810.00,Everyday\nEXAMPLE Credit card,'+month+'-01,Dinner,-235.00,Everyday\n',
'checkpoints.csv':'account,date,amount\nEXAMPLE Everyday,'+today+',86790.00\n'
}
function checkBackup(x){
 const validDate=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&d<=today&&iso(new Date(d+'T12:00'))===d
 const str=v=>typeof v==='string'&&v.trim()
 const money=Number.isFinite
 if(x.version!==1||Object.keys(x.fx).sort().join()!=='AED,EGP,SGD,USD'||x.fx.AED!==1||!Object.values(x.fx).every(v=>money(v)&&v>0)||!Object.values(x.base).every(money))return false
 const ids=new Set(x.accounts.map(a=>a.id)),goals=x.goals==null?[]:x.goals,settlements=x.settlements==null?[]:x.settlements
 if(!Array.isArray(goals)||!Array.isArray(settlements))return false
 return ids.size===x.accounts.length&&x.accounts.every(a=>str(a.id)&&str(a.name)&&Object.hasOwn(x.fx,a.currency)&&money(a.opening)&&(a.kind==null||a.kind==='cash'||a.kind==='investment')&&(a.cost==null||money(a.cost))&&(a.realized==null||money(a.realized)))&&
 x.tx.every(t=>ids.has(t.account)&&str(t.note)&&str(t.category)&&validDate(t.date)&&money(t.amount)&&(t.settle==null||str(t.settle))&&(t.rate==null||(money(t.rate)&&t.rate>0)))&&
 x.checks.every(c=>ids.has(c.account)&&validDate(c.date)&&money(c.amount))&&
 (x.holdings==null||(Array.isArray(x.holdings)&&x.holdings.every(h=>str(h.id)&&ids.has(h.account)&&str(h.ticker)&&money(h.shares)&&h.shares>0&&money(h.cost)&&h.cost>=0&&(h.price==null||(money(h.price)&&h.price>=0)))))&&
 (x.watchlist==null||(Array.isArray(x.watchlist)&&x.watchlist.every(w=>str(w.id)&&str(w.ticker)&&(w.name==null||typeof w.name==='string')&&(w.industry==null||typeof w.industry==='string'))))&&
 x.plans.every(p=>str(p.category)&&money(p.amount)&&Object.hasOwn(x.fx,p.currency)&&/^\d{4}-(0[1-9]|1[0-2])$/.test(p.start)&&typeof p.once==='boolean')&&
 goals.every(g=>str(g.id)&&str(g.name)&&money(g.target)&&g.target>0&&Object.hasOwn(x.fx,g.currency)&&/^\d{4}-(0[1-9]|1[0-2])$/.test(g.due)&&money(g.saved)&&g.saved>=0&&money(g.monthly)&&g.monthly>=0&&typeof g.done==='boolean'&&typeof g.note==='string'&&(g.account===''||ids.has(g.account)))&&
 settlements.every(v=>str(v.id)&&str(v.category)&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v.month)&&money(v.planned)&&money(v.paid)&&v.paid>=0&&Object.hasOwn(x.fx,v.currency)&&ids.has(v.account)&&validDate(v.date)&&typeof v.final==='boolean'&&(v.postAccount===''||v.postAccount==null||ids.has(v.postAccount))&&money(v.postAmount||0))
}
function parse(raw,account,existing){
 const [header,...rows]=csv(raw)
 if(!header||header.map(h=>h.toLowerCase()).join(',')!=='date,description,amount,category'||!rows.length)throw Error('Use date,description,amount,category and at least one row.')
 const key=t=>JSON.stringify([t.account,t.date,t.note,t.amount])
 const seen=new Set(existing.map(key))
 return rows.map(([date,note,v,category,...extra],i)=>{
 if(extra.length||!note||!/^\d{4}-\d\d-\d\d$/.test(date)||date>today||iso(new Date(date+'T12:00'))!==date||!/^[-+]?\d+(\.\d{1,2})?$/.test(v)||!Number.isFinite(+v)||!+v)throw Error('Check CSV row '+(i+2))
 const t={date,note,amount:+v,account,category:category||''},duplicate=seen.has(key(t))
 seen.add(key(t));return {t,duplicate}
 })
}
function postTransfer(s,from,to,amount,date=today,note='Transfer'){
 const next=ready(structuredClone(s)),src=accountOf(next,from),dest=accountOf(next,to)
 if(!src||!dest||src.id===dest.id)throw Error('Choose two different accounts.')
 if(!(amount>0)||!validDay(date))throw Error('Enter a positive amount and a date through today.')
 const aed=amount*next.fx[src.currency],credit=round2(aed/next.fx[dest.currency])
 next.tx.push(stampTx(next,{account:src.id,date,note,category:'Transfer',amount:round2(-amount)}))
 next.tx.push(stampTx(next,{account:dest.id,date,note,category:'Transfer',amount:credit}))
 if(src.kind==='investment')applyInvestmentMove(next,src,-amount)
 if(dest.kind==='investment')applyInvestmentMove(next,dest,credit)
 return next
}
function applyInvestmentMove(s,account,amount){
 const a=s.accounts.find(x=>x.id===account.id)
 if(!a||a.kind!=='investment')return
 if(amount>0){a.cost=round2((a.cost||0)+amount);return}
 const sold=Math.abs(amount),market=Math.max(0,balance(s,a)-amount),cost=a.cost||0
 const portion=market+sold>0?cost*sold/(market+sold):sold
 a.realized=round2((a.realized||0)+sold-portion)
 a.cost=round2(Math.max(0,cost-portion))
}
function investment(s,a){
 const rows=holdingsOf(s,a)
 if(rows.length){
  const market=worthAed(s,a)
  const cost=rows.reduce((v,h)=>v+(h.cost||0)*(s.fx[h.currency]||s.fx.USD||1),0)+cashBook(s,a)*s.fx[a.currency]
  const realized=(a.realized||0)*s.fx[a.currency]
  return {market,cost,unrealized:market-cost,realized,total:market-cost+realized}
 }
 const market=balance(s,a)*s.fx[a.currency],cost=(a.cost??a.opening)*s.fx[a.currency],realized=(a.realized||0)*s.fx[a.currency]
 return {market,cost,unrealized:market-cost,realized,total:market-cost+realized}
}
function suggestCategory(s,note,amount=0){
 const text=String(note||'').trim().toLowerCase()
 if(!text)return amount<0?'Everyday':'Salary'
 const past=s.tx.filter(t=>t.note.toLowerCase()===text)
 if(past.length){
  const counts=Object.create(null)
  for(const t of past)counts[t.category]=(counts[t.category]||0)+1
  return Object.entries(counts).sort((a,b)=>b[1]-a[1])[0][0]
 }
 const plan=s.plans.find(p=>text.includes(p.category.toLowerCase())||p.category.toLowerCase().includes(text))
 if(plan)return plan.category
 const goal=(s.goals||[]).find(g=>text.includes(g.name.toLowerCase()))
 if(goal)return goal.done?goal.name:'Goal contribution'
 if(/transfer|move|repay|card payment|top.?up/.test(text))return 'Transfer'
 if(/salary|payroll|wage/.test(text))return 'Salary'
 if(/rent|housing|mortgage/.test(text))return 'Housing'
 if(/groc|market|uber|careem|lunch|dinner|coffee/.test(text))return 'Everyday'
 if(/invest|broker|etf|stock|fund/.test(text))return 'Investment contribution'
 return amount<0?'Everyday':'Salary'
}
function fillCategories(s,rows){
 return rows.map(row=>{
  if(row.t.category)return row
  return {...row,t:{...row.t,category:suggestCategory(s,row.t.note,row.t.amount)},suggested:true}
 })
}
function health(s){
 const flow={income:0,spend:0,saved:0}
 for(const t of s.tx)if(t.date.startsWith(month)&&!transfer(t.category)&&!adjustment(t.category)){
  const v=txAed(s,t)
  if(savingCat(t.category)||activeGoal(s,t.category))flow.saved+=Math.abs(v)
  else if(v>0)flow.income+=v
  else flow.spend+=-v
 }
 const cash=s.accounts.filter(a=>a.kind!=='investment').reduce((v,a)=>v+Math.max(0,balance(s,a)*s.fx[a.currency]),0)
 const invested=s.accounts.filter(a=>a.kind==='investment').reduce((v,a)=>v+investment(s,a).market,0)
 const debt=s.accounts.reduce((v,a)=>v+Math.max(0,-balance(s,a)*s.fx[a.currency]),0)
 const monthly=Math.max(flow.spend,planCost(s).monthly,1)
 const planned=report(s).months[0]
 return {
  income:flow.income,spend:flow.spend,saved:flow.saved,
  saveRate:flow.income?flow.saved/flow.income*100:0,
  planUse:planned.expense&&planCost(s).cost?flow.spend/planCost(s).cost*100:0,
  emergency:cash/monthly,debtRatio:(cash+invested)?debt/(cash+invested)*100:0,
  cash,invested,debt,net:cash+invested-debt
 }
}
function projectScenario(s,input=s.scenario){
 const years=Math.max(1,Math.min(50,Math.round(+input.years||20)))
 const save=Math.max(0,+input.save||0),inflation=(+input.inflation||0)/100,ret=(+input.returns||0)/100
 const income=Math.max(0,+input.income||0),spend=Math.max(0,+input.spend||0),interrupt=Math.max(0,Math.round(+input.interrupt||0))
 const retire=Math.max(0,Math.round(+input.retire||0)),withdraw=(+input.withdraw||0)/100
 let worth=health(s).net,rows=[]
 for(let y=1;y<=years;y++){
  const live=Math.pow(1+inflation,y-1)
  const earned=y===1&&interrupt?income*Math.max(0,12-interrupt)/12:income*live
  const spent=spend*live
  const added=y<=retire?Math.max(save*live,earned-spent):-(worth*withdraw)
  worth=worth*(1+ret)+added*12
  rows.push({year:y,worth,added:added*12,earned:earned*12,spent:spent*12,retired:y>retire})
 }
 return {start:health(s).net,rows,retireWorth:rows[Math.min(retire,rows.length)-1]?.worth||worth}
}
export {iso,today,month,shift,blank,sample,ready,snapshotRates,stampTx,balance,worthAed,markHoldings,report,spend,planCost,goalProgress,planTotal,settlementOf,settleGap,applySettlement,postTransfer,investment,suggestCategory,fillCategories,health,projectScenario,csv,parseSetup,setupTemplates,parse,checkBackup,fxCodes}
