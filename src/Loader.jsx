import logo from './assets/cove-logo.png'

export default function Loader({label='Working…',page=false}){
  return <div className={'loader'+(page?' page':'')} role="status" aria-live="polite" aria-busy="true">
    <span className="loader-mark">
      <img src={logo} alt=""/>
    </span>
    <span>{label}</span>
  </div>
}
