const $=q=>document.querySelector(q),main=$('main'),dialog=$('dialog')
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const num=n=>n.toLocaleString('en-US',{maximumFractionDigits:2})
const label=m=>new Date(m+'-01T12:00').toLocaleDateString('en-GB',{month:'short',year:'2-digit'})
const pages=['Overview','Accounts','Activity','Monthly plan','Forecast','Reconcile','Data & rates']
let mode=localStorage.coveMode||'demo',page=0,s,unit='AED',rateNote=''
localStorage.removeItem('cove-demo');localStorage.removeItem('cove-personal')
function openBook(){
 return fetch('/api/book?mode='+encodeURIComponent(mode)).then(async res=>{
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Could not load Cove data from Neon.')
  s=body;render();return applyLiveRates()
 }).catch(err=>{main.innerHTML='<p>'+esc(err.message||'Could not load Cove data from Neon.')+'</p>'})
}
async function applyLiveRates(){
 try{
  const res=await fetch('/api/rates')
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Could not load live rates.')
  const changed=['SGD','EGP','USD'].some(k=>s.fx[k]!==body.fx[k])
  s.fx=body.fx
  rateNote=body.updated?('Updated '+body.updated):'Live rates'
  if(changed){
   try{await writeBook()}
   catch{rateNote+=' · not saved'}
  }
 }catch{
  rateNote='Using last saved rates. Live update failed.'
 }
 render()
}
const cash=v=>unit+' '+num(v/s.fx[unit])
const account=id=>s.accounts.find(a=>a.id===id)
const btn=(action,title,cls='')=>`<button type="button" class="${cls}" data-action="${action}">${title}</button>`
const table=(heads,rows)=>`<div class="scroll"><table><thead><tr>${heads.split('|').map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table>${rows.length?'':'<p>No entries yet.</p>'}</div>`
const panel=(title,body,actions='')=>`<section><header><h2>${title}</h2>${actions}</header>${body}</section>`
const opts=(pairs,val)=>pairs.map(([k,v])=>`<option value="${esc(k)}" ${val===k?'selected':''}>${esc(v)}</option>`).join('')
const currencies=val=>opts(Object.keys(s.fx).map(k=>[k,k]),val)
function chart(ms){
 const values=ms.map(r=>r.close),min=Math.min(...values),span=Math.max(...values)-min||1
 const points=values.map((v,i)=>[15+i*60,158-130*(v-min)/span])
 return `<svg class="chart" viewBox="0 0 690 199" role="img" aria-label="Projected month-end balances"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#6cce96" stop-opacity=".45"/><stop offset="1" stop-color="#6cce96" stop-opacity="0"/></linearGradient></defs>
 ${[28,93,158].map(y=>'<path stroke="#e0e9e5" stroke-dasharray="4" d="M15 '+y+'h660"/>').join('')}
 <polygon points="15,170 ${points.join(' ')} 675,170" fill="url(#fade)"/><polyline points="${points.join(' ')}" stroke="#13805e" stroke-width="3" fill="none"/>
 ${points.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="4" fill="#13805e"><title>${label(ms[i].m)} • ${cash(values[i])}</title></circle><text x="${x}" y="192" text-anchor="middle" font-size="13" fill="#61766d">${label(ms[i].m).slice(0,3)}</text>`).join('')}</svg>`
}
function render(){
 const {assets,debt,months}=report(s),now=months[0],last=months[11]
 $('nav').innerHTML=pages.map((p,i)=>btn('page'+i,p,page===i?'active':'')).join('')
 const actions=[btn('tx','＋ Transaction','primary'),btn('account','＋ Account','primary'),btn('import','Import CSV')+btn('tx','＋ Transaction','primary'),btn('plan','＋ Plan item','primary'),btn('lock','Save baseline'),btn('check','Confirm balance','primary'),'']
 main.innerHTML=`<header><div><small>${mode==='demo'?'SAMPLE DATA':'MY FINANCES'} &nbsp; / &nbsp; ${today}</small><h1>${pages[page]}</h1></div><div class="actions"><select aria-label="Display currency" id="unit">${currencies(unit)}</select>${actions[page]}</div></header>
 <div class="strip">${mode==='demo'?'Demo workspace • Loaded from Neon.':'Personal workspace • Loaded from Neon.'} ${btn('switch',mode==='demo'?'Open my finances →':'View demo')}</div>`
 if(!s.accounts.length&&page!==6)main.innerHTML+=panel('Start with a balance','<p>Add your accounts and cards. Use the balance immediately before your first transaction, or start with today’s figure and record only new activity. You can also fill the CSV templates in the templates folder and import them.</p>'+btn('account','＋ Account','primary')+btn('setup','Import setup'))
 const accounts=()=>s.accounts.map(a=>`<div class="line"><span>${esc(a.name)}<small>${a.currency} · ${num(balance(s,a))}</small></span><b>${cash(balance(s,a)*s.fx[a.currency])}</b></div>`).join('')
 const budget=()=>table('Category|Plan|Actual|Pending',now.rows.map(r=>[esc(r.k),cash(r.target),cash(r.spent),cash(r.left)]))
 if(page===0){
 const flex=now.rows.find(r=>r.k==='everyday'),left=flex?flex.spent-flex.target:0,days=new Date(+month.slice(0,4),+month.slice(5),0).getDate()-Number(today.slice(-2))+1
 main.innerHTML+=`<div class="grid"><section class="hero"><small>NET BALANCE · ${unit}</small><h1>${num((assets-debt)/s.fx[unit])}</h1><div class="split"><div>Assets<br><b>${cash(assets)}</b></div><div>Liabilities<br><b>${cash(debt)}</b></div></div></section>
 ${panel('Everyday spending',flex&&flex.target<0?`<h2 class="big">${cash(Math.abs(left))} ${left<0?'over':'left'}</h2><progress value="${Math.max(0,Math.min(1,flex.spent/flex.target))}" max="1"></progress><p>${cash(Math.max(0,left)/days)} per day · ${days} days left</p>`:'<p>Add a negative plan called Everyday for your daily allowance.</p>',btn('page3','Plan ↗'))}
 ${panel('12-month outlook','<small>'+label(last.m)+' · projected net balance</small><h2 class="big">'+cash(last.close)+'</h2>'+chart(months),btn('page4','Details ↗'))}
 ${panel('This month', [['Income',now.income],['Spending',now.expense],['Expected savings',now.net],['Month-end balance',now.close]].map(([k,v])=>'<div class="line">'+k+'<b>'+cash(v)+'</b></div>').join(''),btn('page3','Plan ↗'))}</div>`+panel('Accounts',accounts(),btn('page5','Reconcile'))
 }
 if(page===1)main.innerHTML+=panel('Account balances',accounts()+'<p>Negative balances count as liabilities. Future commitments belong in Monthly plan.</p>'+table('Account|Opening|',s.accounts.map((a,i)=>[esc(a.name),a.currency+' '+num(a.opening),btn('account:'+i,'Edit')+btn('delaccounts:'+i,'Remove')])))
 if(page===2)main.innerHTML+=panel('All transactions','<p>Positive for income, negative for spending. Use Transfer on both sides of account moves and card repayments.</p>'+table('Date|Account|Description|Category|Amount|',s.tx.map((t,i)=>[t.date,esc(account(t.account).name),esc(t.note),esc(t.category),account(t.account).currency+' '+num(t.amount),btn('tx:'+i,'Edit')+btn('deltx:'+i,'Remove')]).sort((a,b)=>b[0].localeCompare(a[0]))))
 if(page===3){
 const est=planCost(s),next=planCost(s,shift(1))
 main.innerHTML+=panel('Estimated monthly cost','<small>RECURRING PLANNED ITEMS</small><h2 class="big">'+cash(est.monthly)+'</h2>'+[['Planned monthly income',est.monthlyIncome],['Planned monthly leftover',est.monthlyNet],['This month cost',est.cost],['Next month cost',next.cost],['This month leftover',est.net]].map(([k,v])=>'<div class="line">'+k+'<b>'+cash(v)+'</b></div>').join('')+'<p>The headline estimate adds every monthly planned cost, including items that start later. This month and next month count a recurring item only after its start month. One-time items count only in their start month. Amounts follow the display currency.</p>')+panel('Budget · '+label(month),budget()+'<p>Spending is negative. Match transaction categories to plan names. Pending is the amount left to receive or spend.</p>')+panel('Recurring items & one-off goals',table('Category|Starts|Repeat|Amount|',s.plans.map((p,i)=>[esc(p.category),p.start,p.once?'Once':'Monthly',p.currency+' '+num(p.amount),btn('plan:'+i,'Edit')+btn('delplans:'+i,'Remove')])))
}
 if(page===4)main.innerHTML+=panel('Projected net balance',chart(months)+table('Month|Income|Spending|Net flow|Closing|Baseline',months.map(r=>[label(r.m),cash(r.income),cash(r.expense),cash(r.net),cash(r.close),s.base[r.m]==null?'—':cash(s.base[r.m])]))+'<p>Closing starts from today’s balance plus pending items. Future months use the full plan. Baselines preserve the first saved AED estimate per month.</p>')
 if(page===4){
 const past=Array.from({length:12},(_,i)=>shift(-1-i)).filter(m=>s.tx.some(t=>t.date.startsWith(m))||s.checks.some(c=>c.date.startsWith(m)))
 if(past.length)main.innerHTML+=panel('Previous months · current rates',table('Month|Recorded net flow|Closing balance|Baseline',past.map(m=>{
 const flow=s.tx.filter(t=>t.date.startsWith(m)&&t.category.toLowerCase()!=='transfer').reduce((v,t)=>v+t.amount*s.fx[account(t.account).currency],0)
 const end=s.accounts.reduce((v,a)=>v+balance(s,a,m+'-31')*s.fx[a.currency],0)
 return [label(m),cash(flow),cash(end),s.base[m]==null?'—':cash(s.base[m])]
 }))+'<p>Estimates assume all opening balances existed before the first month shown. Missing activity and balance corrections can affect results.</p>')
 }
 if(page===5)main.innerHTML+=panel('Balance history','<p>Confirm the end-of-day balance, including all activity through that date. Earlier imports update category totals without moving the confirmed balance. A gap is unexplained until transactions account for it.</p>'+table('Through|Account|Calculated|Confirmed|Gap|',s.checks.map((c,i)=>{const a=account(c.account),v=balance(s,a,c.date,true);return [c.date,esc(a.name)+' · '+a.currency,num(v),num(c.amount),num(c.amount-v),btn('delchecks:'+i,'Remove')]})))
 if(page===6)main.innerHTML+=panel('Conversion rates','<p>Live rates in AED per unit'+(rateNote?' · '+esc(rateNote):'')+'. Changes revalue all balances and plans. If the live update fails, Cove keeps the last saved rates.</p>'+table('Currency|AED',Object.entries(s.fx).map(([k,v])=>[k,v])),btn('rates','Refresh live rates'))+panel('Setup templates','<p>Download the CSV templates, replace the example rows with your figures, then import the filled copies. Keep the header row. Import replaces the active workspace. Store personal files outside this project.</p>'+btn('templates','Download templates')+btn('setup','Import setup','primary'))+panel('Backups','<p>The active workspace is loaded from Neon. Export JSON if you want a private offline copy. Restoring replaces only the active workspace.</p>'+btn('export','Download JSON')+btn('restore','Restore JSON'))
 $('#unit').onchange=e=>{unit=e.target.value;render()}
}
function writeBook(){
 return fetch('/api/book?mode='+encodeURIComponent(mode),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(s)}).then(async res=>{
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Changes were not saved to Neon.')
  s=body
 })
}
function save(){
 return writeBook().then(()=>{dialog.close();return applyLiveRates()}).catch(err=>{alert(err.message||'Changes were not saved.');openBook()})
}
function modal(title,body,submit,caption='Save'){
 dialog.innerHTML='<form><header><h2>'+title+'</h2>'+btn('close','×')+'</header>'+body+'<p id="error"></p><button class="primary">'+caption+'</button></form>'
 dialog.showModal()
 $('form').onsubmit=async e=>{
 e.preventDefault()
 try{await submit(Object.fromEntries(new FormData(e.target)))}
 catch(err){$('#error').textContent=err.message}
 }
}
const field=(name,title,v='',type='text',extra='')=>`<label>${title}<input required name="${name}" type="${type}" value="${esc(v)}" ${extra}></label>`
const select=(name,title,options)=>`<label>${title}<select required name="${name}">${options}</select></label>`
function checkBackup(x){
 const validDate=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&d<=today&&iso(new Date(d+'T12:00'))===d
 const str=v=>typeof v==='string'&&v.trim()
 const money=Number.isFinite
 if(x.version!==1||Object.keys(x.fx).sort().join()!=='AED,EGP,SGD,USD'||x.fx.AED!==1||!Object.values(x.fx).every(v=>money(v)&&v>0)||!Object.values(x.base).every(money))return false
 const ids=new Set(x.accounts.map(a=>a.id))
 return ids.size===x.accounts.length&&x.accounts.every(a=>str(a.id)&&str(a.name)&&Object.hasOwn(x.fx,a.currency)&&money(a.opening))&&
 x.tx.every(t=>ids.has(t.account)&&str(t.note)&&str(t.category)&&validDate(t.date)&&money(t.amount))&&
 x.checks.every(c=>ids.has(c.account)&&validDate(c.date)&&money(c.amount))&&
 x.plans.every(p=>str(p.category)&&money(p.amount)&&Object.hasOwn(x.fx,p.currency)&&/^\d{4}-(0[1-9]|1[0-2])$/.test(p.start)&&typeof p.once==='boolean')
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-action]');if(!b)return
 e.preventDefault()
 const [act,index]=b.dataset.action.split(':'),i=Number(index)
 if(act==='close')return dialog.close()
 if(act.startsWith('page')){page=+act.slice(4);render();window.scrollTo(0,0);return}
 if(act==='switch'){mode=mode==='demo'?'personal':'demo';localStorage.coveMode=mode;page=0;openBook();return}
 if(act==='lock'){for(const r of report(s).months)s.base[r.m]??=r.close;save();return}
 if(act.startsWith('del')){
 const list=act.slice(3)
 if(list==='accounts'&&[...s.tx,...s.checks].some(t=>t.account===s.accounts[i].id))return alert('Remove linked transactions and confirmations first.')
 if(confirm('Remove this entry?')){s[list].splice(i,1);save()}return
 }
 if(act==='export'){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(s)],{type:'application/json'}));a.download='Cove-'+mode+'-'+today+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);return
 }
 if(act==='restore')return modal('Restore backup',field('file','Cove JSON','','file'),async f=>{
 const x=JSON.parse(await f.file.text());if(!checkBackup(x))throw Error('Invalid backup')
 if(confirm('Replace the entire '+mode+' workspace?')){s=x;save()}
 },'Restore')
 if(act==='templates'){for(const [name,text] of Object.entries(setupTemplates)){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/csv'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}return}
 if(act==='setup')return modal('Import setup','<p>Select the filled CSV copies: accounts is required. Rates, plans, activity and checkpoints are optional.</p><label>Setup CSV files<input required name="files" type="file" accept=".csv,text/csv" multiple></label>',async()=>{
 const picked=[...dialog.querySelector('[name=files]').files]
 const files=await Promise.all(picked.map(async file=>({name:file.name,text:await file.text()})))
 const next=parseSetup(files)
 if(!checkBackup(next))throw Error('Imported data is incomplete.')
 if(confirm('Replace the entire '+mode+' workspace with '+next.accounts.length+' accounts, '+next.plans.length+' plans and '+next.tx.length+' transactions?')){s=next;save()}
 },'Import')
 if(act==='rates')return applyLiveRates()
 if(['tx','check','import'].includes(act)&&!s.accounts.length)return alert('Add an account first.')
 const key={account:'accounts',tx:'tx',plan:'plans',check:'checks'}[act],v=s[key]?.[i]||{}
 const acc=select('account','Account',opts(s.accounts.map(a=>[a.id,a.name+' · '+a.currency]),v.account))
 const currency=select('currency','Currency',currencies(v.currency||unit))
 const date=field('date','Date',v.date||today,'date','max="'+today+'"')
 const amount=field('amount',act==='check'?'Confirmed balance':'Amount (+ income / − expense)',v.amount??'','number','step=".01"')
 const category=field('category','Category',v.category||'','text','list="cats"')+'<datalist id="cats">'+opts([...new Set(['Everyday','Transfer',...s.plans.map(p=>p.category)])].map(c=>[c,c]))+'</datalist>'
 if(act==='import')return modal('Import activity',acc+'<p>CSV header</p><code>date,description,amount,category</code><p>Use YYYY-MM-DD and signed amounts in the account currency.</p>'+field('file','Statement','','file'),async f=>{
 const rows=parse(await f.file.text(),f.account,s.tx)
 modal('Review '+rows.length+' rows','<p>Possible duplicates are unchecked. Review transfers before saving.</p>'+table('Use|Date|Description|Amount|Category',rows.map(({t,duplicate},j)=>['<input type="checkbox" name="r'+j+'" '+(duplicate?'':'checked')+'>',t.date,esc(t.note),num(t.amount),esc(t.category)])),selected=>{
 rows.forEach(({t},j)=>{if(selected['r'+j])s.tx.push(t)});save()
 },'Import selected')
 },'Review')
 const body={account:field('name','Account name',v.name||'')+(v.id?'Currency · '+esc(v.currency):currency)+field('opening','Opening balance (negative for debt)',v.opening??0,'number','step=".01"'),tx:acc+date+field('note','Description',v.note||'')+category+amount,check:acc+date+amount,plan:category+currency+amount+field('start','Starting month',v.start||month,'month')+select('once','Frequency',opts([['no','Monthly'],['yes','One time']],v.once?'yes':'no'))}
 modal({account:'Account',tx:'Transaction',check:'Confirm closing balance',plan:'Plan item'}[act],body[act],f=>{
 for(const k in f){f[k]=f[k].trim();if(!f[k])throw Error('Complete all fields.')}
 if(act==='account'){f.id=v.id||crypto.randomUUID();f.currency=v.currency||f.currency;f.opening=+f.opening}
 else f.amount=+f.amount
 if(act==='plan'){f.once=f.once==='yes';if(f.category.toLowerCase()==='transfer')throw Error('Transfers are excluded from plans.')}
 if(f.category?.toLowerCase()==='transfer')f.category='Transfer'
 if(act==='check'&&s.checks.some(c=>c.date===f.date&&c.account===f.account))throw Error('Remove the existing confirmation for that date first.')
 if(index===undefined)s[key].push(f);else s[key][i]=f
 save()
 })
})
openBook()
