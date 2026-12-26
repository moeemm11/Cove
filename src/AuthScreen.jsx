import {useState} from 'react'
import {authMessage,getAuthClient} from './auth.js'
import logo from './assets/cove-logo.png'
import Loader from './Loader.jsx'

export default function AuthScreen({onSignedIn,onDemo}){
  const resetToken=new URLSearchParams(location.search).get('token')||''
  const [view,setView]=useState(resetToken?'reset':'signin')
  const [name,setName]=useState('')
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [note,setNote]=useState('')

  async function submit(e){
    e.preventDefault()
    setBusy(true)
    setError('')
    setNote('')
    try{
      const auth=await getAuthClient()
      if(view==='signup'){
        const result=await auth.signUp.email({email,password,name:name.trim()||email.split('@')[0]})
        if(result.error)throw Error(authMessage(result.error,'Could not create the account.'))
      }else if(view==='signin'){
        const result=await auth.signIn.email({email,password})
        if(result.error)throw Error(authMessage(result.error,'Invalid email or password.'))
      }else if(view==='forgot'){
        const result=await auth.requestPasswordReset({email,redirectTo:location.origin+'/'})
        if(result.error)throw Error(authMessage(result.error,'Could not send the reset email.'))
        setNote('If that email has an account, a reset link is on its way.')
        return
      }else{
        const result=await auth.resetPassword({newPassword:password,token:resetToken})
        if(result.error)throw Error(authMessage(result.error,'Could not reset the password.'))
        setView('signin')
        setNote('Password updated. Sign in with the new password.')
        return
      }
      const session=await auth.getSession()
      if(!session.data?.user)throw Error('Sign-in did not finish. Try again.')
      onSignedIn(session.data.user)
    }catch(err){
      setError(err.message||'Could not complete sign-in.')
    }finally{
      setBusy(false)
    }
  }

  const title={signin:'Sign in',signup:'Create account',forgot:'Reset password',reset:'Choose a new password'}[view]
  return <div className="auth-shell">
    {busy&&<Loader label="Working…"/>}
    <form className="auth-card" onSubmit={submit}>
      <div className="brand">
        <img className="mark" src={logo} alt=""/>
        <div>
          <strong>Cove</strong>
          <small>Sign in to open your finances</small>
        </div>
      </div>
      <h1>{title}</h1>
      {view==='signup'&&<label>Name<input value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/></label>}
      {view!=='reset'&&<label>Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></label>}
      {view!=='forgot'&&<label>{view==='reset'?'New password':'Password'}<input required type="password" minLength="8" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={view==='signin'?'current-password':'new-password'}/></label>}
      {error&&<p className="error">{error}</p>}
      {note&&<p className="note">{note}</p>}
      <button className="primary" disabled={busy}>{busy?'Please wait…':title}</button>
      <div className="auth-links">
        {view!=='signin'&&<button type="button" onClick={()=>{setView('signin');setError('');setNote('')}}>Sign in</button>}
        {view!=='signup'&&<button type="button" onClick={()=>{setView('signup');setError('');setNote('')}}>Create account</button>}
        {view!=='forgot'&&view!=='reset'&&<button type="button" onClick={()=>{setView('forgot');setError('');setNote('')}}>Forgot password</button>}
        <button type="button" onClick={onDemo}>View demo</button>
      </div>
    </form>
  </div>
}
