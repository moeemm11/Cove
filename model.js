const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const today=iso(new Date()), month=today.slice(0,7)
const shift=(i,m=month)=>iso(new Date(+m.slice(0,4),+m.slice(5)-1+i,1)).slice(0,7)
const blank=()=>({version:1,fx:{AED:1,SGD:2.82,EGP:0.0682,USD:3.67},accounts:[],tx:[],plans:[],goals:[],settlements:[],checks:[],base:{}})
function ready(s){
 if(!Array.isArray(s.goals))s.goals=[]
 if(!Array.isArray(s.settlements))s.settlements=[]
 return s
}
const round2=v=>Math.round((v+Number.EPSILON)*100)/100
const adjustment=c=>['plan surplus','plan shortfall'].includes(String(c||'').toLowerCase())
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
 next.tx=next.tx.filter(t=>t.settle!==item.id)
 next.tx.push({account:pay.id,date:item.date,note:item.category+' payment',category:item.category,amount:round2(signed*next.fx[item.currency]/next.fx[pay.currency]),settle:item.id})
 item.postAccount=''
 item.postAmount=0
 if(gap.kind!=='match'){
  const dest=next.accounts.find(a=>a.id===postAccount)
  if(!dest)throw Error('Choose the account for the surplus or shortfall.')
  const aed=gap.kind==='surplus'?Math.abs(gap.extra):-Math.abs(gap.extra)
  if(gap.kind==='shortfall'&&dest.id!==pay.id){
   next.tx.push({account:pay.id,date:item.date,note:item.category+' shortfall moved',category:'Plan shortfall',amount:round2(Math.abs(gap.extra)/next.fx[pay.currency]),settle:item.id})
  }
  if(!(gap.kind==='shortfall'&&dest.id===pay.id)){
   next.tx.push({account:dest.id,date:item.date,note:item.category+' '+gap.kind+' · '+item.month,category:gap.kind==='surplus'?'Plan surplus':'Plan shortfall',amount:round2(aed/next.fx[dest.currency]),settle:item.id})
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
function report(s,count=12){
 const values=s.accounts.map(a=>balance(s,a)*s.fx[a.currency])
 const assets=values.reduce((v,x)=>v+Math.max(x,0),0),debt=values.reduce((v,x)=>v-Math.min(x,0),0)
 const actual=Object.create(null)
 for(const t of s.tx)if(t.date.startsWith(month)&&t.category.toLowerCase()!=='transfer'&&!adjustment(t.category)){
 const key=t.category.toLowerCase()
 actual[key]=(actual[key]||0)+t.amount*s.fx[s.accounts.find(a=>a.id===t.account).currency]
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
 plan[k]=(plan[k]||0)-g.target*s.fx[g.currency]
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
  if(t.date<from||t.date>to||t.amount>=0||t.category.toLowerCase()==='transfer')continue
  if(account&&t.account!==account)continue
  if(category&&t.category.toLowerCase()!==category.toLowerCase())continue
  const a=s.accounts.find(x=>x.id===t.account)
  if(!a)continue
  const v=-t.amount*s.fx[a.currency],cat=t.category.toLowerCase(),m=t.date.slice(0,7)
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
  book.tx.push({account:account.id,date,note,amount:+amount,category:category.toLowerCase()==='transfer'?'Transfer':category})
 }
 if(seen.checkpoints)for(const [i,row] of seen.checkpoints.entries()){
  const [name,date,amount,extra]=row,account=byName[(name||'').toLowerCase()]
  if(extra||!account||!validDay(date||'')||!money2(amount))throw Error('Checkpoints row '+(i+2)+': matching account, YYYY-MM-DD date through today and amount.')
  if(book.checks.some(c=>c.account===account.id&&c.date===date))throw Error('Checkpoints row '+(i+2)+': one confirmation per account and date.')
  book.checks.push({account:account.id,date,amount:+amount})
 }
 return book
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
 return ids.size===x.accounts.length&&x.accounts.every(a=>str(a.id)&&str(a.name)&&Object.hasOwn(x.fx,a.currency)&&money(a.opening))&&
 x.tx.every(t=>ids.has(t.account)&&str(t.note)&&str(t.category)&&validDate(t.date)&&money(t.amount)&&(t.settle==null||str(t.settle)))&&
 x.checks.every(c=>ids.has(c.account)&&validDate(c.date)&&money(c.amount))&&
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
 if(extra.length||!category||!note||!/^\d{4}-\d\d-\d\d$/.test(date)||date>today||iso(new Date(date+'T12:00'))!==date||!/^[-+]?\d+(\.\d{1,2})?$/.test(v)||!Number.isFinite(+v)||!+v)throw Error('Check CSV row '+(i+2))
 const t={date,note,amount:+v,account,category},duplicate=seen.has(key(t))
 seen.add(key(t));return {t,duplicate}
 })
}
export {iso,today,month,shift,blank,sample,ready,balance,report,spend,planCost,goalProgress,planTotal,settlementOf,settleGap,applySettlement,csv,parseSetup,setupTemplates,parse,checkBackup,fxCodes}
