const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
const today=iso(new Date()), month=today.slice(0,7)
const shift=(i,m=month)=>iso(new Date(+m.slice(0,4),+m.slice(5)-1+i,1)).slice(0,7)
const blank=()=>({version:1,fx:{AED:1,SGD:2.82,EGP:0.0682,USD:3.67},accounts:[],tx:[],plans:[],checks:[],base:{}})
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
function report(s){
 const values=s.accounts.map(a=>balance(s,a)*s.fx[a.currency])
 const assets=values.reduce((v,x)=>v+Math.max(x,0),0),debt=values.reduce((v,x)=>v-Math.min(x,0),0)
 const actual=Object.create(null)
 for(const t of s.tx)if(t.date.startsWith(month)&&t.category.toLowerCase()!=='transfer'){
 const key=t.category.toLowerCase()
 actual[key]=(actual[key]||0)+t.amount*s.fx[s.accounts.find(a=>a.id===t.account).currency]
 }
 let close=assets-debt
 const months=Array.from({length:12},(_,i)=>{
 const m=shift(i),plan=Object.create(null)
 for(const p of s.plans)if(p.once?p.start===m:p.start<=m){
 const k=p.category.toLowerCase()
 plan[k]=(plan[k]||0)+p.amount*s.fx[p.currency]
 }
 const rows=[...new Set([...Object.keys(plan),...Object.keys(i?{}:actual)])].map(k=>{
 const target=plan[k]||0,spent=i?0:actual[k]||0
 const left=target<0?Math.min(0,target-spent):target>0?Math.max(0,target-spent):0
 return {k,target,spent,left}
 })
 const total=f=>rows.reduce((v,r)=>v+f(r),0)
 const pending=total(r=>r.left)
 close+=pending
 return {m,rows,close,pending,net:total(r=>r.left+r.spent),income:total(r=>Math.max(0,r.left+r.spent)),expense:total(r=>Math.max(0,-r.left-r.spent))}
 })
 return {assets,debt,months}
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
