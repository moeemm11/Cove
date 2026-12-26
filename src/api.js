export async function loadBook(mode){
  const res=await fetch('/api/book?mode='+encodeURIComponent(mode))
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Could not load Cove data from Neon.')
  return body
}

export async function saveBook(mode,book){
  const res=await fetch('/api/book?mode='+encodeURIComponent(mode),{
    method:'PUT',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(book)
  })
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Changes were not saved to Neon.')
  return body
}

export async function loadRates(){
  const res=await fetch('/api/rates')
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Could not load live rates.')
  return body
}
