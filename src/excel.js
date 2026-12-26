const encoder=new TextEncoder()

function crc32(bytes){
  let crc=0xffffffff
  for(const byte of bytes){
    crc^=byte
    for(let i=0;i<8;i++)crc=(crc>>>1)^(crc&1?0xedb88320:0)
  }
  return (crc^0xffffffff)>>>0
}
function u16(n){return [n&255,(n>>>8)&255]}
function u32(n){return [n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255]}
function zip(files){
  const locals=[], centrals=[]
  let offset=0
  for(const file of files){
    const name=encoder.encode(file.name)
    const data=typeof file.data==='string'?encoder.encode(file.data):file.data
    const crc=crc32(data)
    const local=Uint8Array.from([
      0x50,0x4b,0x03,0x04,20,0,0,0,0,0,0,0,0,0,
      ...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),0,0,
      ...name,...data
    ])
    const central=Uint8Array.from([
      0x50,0x4b,0x01,0x02,20,0,20,0,0,0,0,0,0,0,0,0,
      ...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),0,0,0,0,0,0,0,0,0,0,0,0,
      ...u32(offset),...name
    ])
    locals.push(local)
    centrals.push(central)
    offset+=local.length
  }
  const centralSize=centrals.reduce((n,part)=>n+part.length,0)
  const end=Uint8Array.from([
    0x50,0x4b,0x05,0x06,0,0,0,0,...u16(files.length),...u16(files.length),...u32(centralSize),...u32(offset),0,0
  ])
  const out=new Uint8Array(offset+centralSize+end.length)
  let at=0
  for(const part of [...locals,...centrals,end]){out.set(part,at);at+=part.length}
  return out
}
function xml(value){
  return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[ch]))
}
function col(n){
  let name=''
  for(let i=n;i>0;i=Math.floor((i-1)/26))name=String.fromCharCode(65+(i-1)%26)+name
  return name
}
function sheetXml(rows){
  const body=rows.map((row,r)=>'<row r="'+(r+1)+'">'+row.map((cell,c)=>{
    const ref=col(c+1)+(r+1)
    if(typeof cell==='number'&&Number.isFinite(cell))return '<c r="'+ref+'"><v>'+cell+'</v></c>'
    return '<c r="'+ref+'" t="inlineStr"><is><t>'+xml(cell)+'</t></is></c>'
  }).join('')+'</row>').join('')
  return '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+body+'</sheetData></worksheet>'
}
function workbook(sheets){
  const files=[
    {name:'[Content_Types].xml',data:'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'},
    {name:'_rels/.rels',data:'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {name:'xl/workbook.xml',data:'<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+sheets.map((sheet,i)=>'<sheet name="'+xml(sheet.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'},
    {name:'xl/_rels/workbook.xml.rels',data:'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>'},
    ...sheets.map((sheet,i)=>({name:'xl/worksheets/sheet'+(i+1)+'.xml',data:sheetXml(sheet.rows)}))
  ]
  return zip(files)
}
function accountName(book,id){
  return book.accounts.find(a=>a.id===id)?.name||id
}
export function bookWorkbook(book){
  return workbook([
    {name:'Accounts',rows:[['Name','Currency','Type','Opening','Cost','Realized'],...book.accounts.map(a=>[a.name,a.currency,a.kind||'cash',a.opening,a.cost??'',a.realized??''])]},
    {name:'Activity',rows:[['Date','Account','Description','Category','Amount','Rate'],...book.tx.map(t=>[t.date,accountName(book,t.account),t.note,t.category,t.amount,t.rate??''])]},
    {name:'Plans',rows:[['Category','Currency','Amount','Start','Repeat'],...book.plans.map(p=>[p.category,p.currency,p.amount,p.start,p.once?'Once':'Monthly'])]},
    {name:'Goals',rows:[['Name','Currency','Target','Saved','Monthly','Due','Done','Note'],...(book.goals||[]).map(g=>[g.name,g.currency,g.target,g.saved,g.monthly,g.due,g.done?'Yes':'No',g.note||''])]},
    {name:'Holdings',rows:[['Account','Ticker','Name','Shares','Price','Currency','Cost'],...(book.holdings||[]).map(h=>[accountName(book,h.account),h.ticker,h.name||'',h.shares,h.price||'',h.currency||'',h.cost||0])]},
    {name:'Watchlist',rows:[['Ticker','Name','Industry'],...(book.watchlist||[]).map(w=>[w.ticker,w.name||'',w.industry||''])]},
    {name:'Checkpoints',rows:[['Date','Account','Amount'],...book.checks.map(c=>[c.date,accountName(book,c.account),c.amount])]},
    {name:'Rates',rows:[['Currency','AED per unit'],...Object.entries(book.fx||{})]}
  ])
}
export function downloadWorkbook(name,book){
  const blob=new Blob([bookWorkbook(book)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
