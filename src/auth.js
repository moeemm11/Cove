import {createAuthClient} from '@neon/auth'
import {BetterAuthReactAdapter} from '@neon/auth/react/adapters'

let client
let pending

export async function getAuthClient(){
  if(client)return client
  if(!pending)pending=fetch('/api/auth/config').then(async res=>{
    const body=await res.json()
    if(!res.ok||!body.url)throw Error(body.error||'Sign-in is not configured.')
    client=createAuthClient(body.url,{adapter:BetterAuthReactAdapter({fetchOptions:{credentials:'include'}})})
    return client
  }).finally(()=>{pending=null})
  return pending
}

export async function currentSession(){
  const auth=await getAuthClient()
  const result=await auth.getSession()
  if(result.error)return null
  return result.data?.user?result.data:null
}

export async function authToken(){
  const auth=await getAuthClient()
  if(typeof auth.token==='function'){
    const result=await auth.token()
    if(result.data?.token)return result.data.token
  }
  const session=await auth.getSession()
  const token=session.data?.session?.token
  if(!token)throw Error('Sign in to open your finances.')
  return token
}

export function authMessage(error,fallback){
  const text=error?.message||error?.error?.message||''
  if(/invalid|credential|password|email/i.test(text))return text
  return text||fallback
}
