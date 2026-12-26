import {authToken} from './auth.js'

async function bookHeaders(mode,json=false){
  const headers=json?{'Content-Type':'application/json'}:{}
  if(mode==='personal')headers.Authorization='Bearer '+await authToken()
  return headers
}

export async function loadBook(mode){
  const res=await fetch('/api/book?mode='+encodeURIComponent(mode),{headers:await bookHeaders(mode)})
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Could not load Cove data from Neon.')
  return body
}

export async function saveBook(mode,book){
  const res=await fetch('/api/book?mode='+encodeURIComponent(mode),{
    method:'PUT',
    headers:await bookHeaders(mode,true),
    body:JSON.stringify(book)
  })
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Changes were not saved to Neon.')
  return body
}

export async function loadMarket(symbols=[]){
  const query=symbols.length?'?symbols='+encodeURIComponent(symbols.join(',')):''
  const res=await fetch('/api/market'+query)
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Could not load Finnhub prices.')
  return body
}

export async function loadQuotes(symbols){
  const res=await fetch('/api/quotes?symbols='+encodeURIComponent(symbols.join(',')))
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Could not load Nasdaq prices.')
  return body
}

export async function loadRates(){
  const res=await fetch('/api/rates')
  const body=await res.json()
  if(!res.ok)throw Error(body.error||'Could not load live rates.')
  return body
}
