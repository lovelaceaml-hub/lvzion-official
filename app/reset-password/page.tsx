'use client';
import {useState} from 'react';
import AuthShell from '../../components/auth-shell';
import {postJson} from '../../lib/post-json';
export default function Recovery(){
 const [pending,setPending]=useState<'password'|'recover'|null>(null);
 const [feedback,setFeedback]=useState<{form:'password'|'recover';message:string}|null>(null);
 async function submit(e:React.FormEvent<HTMLFormElement>,form:'password'|'recover'){
  e.preventDefault();setPending(form);setFeedback(null);
  const payload=Object.fromEntries(new FormData(e.currentTarget));
  try{
   const r=await postJson('/api/auth/'+form,payload);const d=await r.json();
   if(r.ok&&d.next)location.assign(d.next);
   else setFeedback({form,message:d.message??d.error});
  }catch{setFeedback({form,message:'Recovery is temporarily unavailable.'});}
  finally{setPending(null);}
 }
 const recoveryHelp=<div className="lvz-auth-after">
  <details><summary>Request a recovery email</summary>
   <form className="lvz-auth-form" onSubmit={e=>void submit(e,'recover')}>
    <label className="ui-field">Username or verified email<input className="ui-input" name="identifier" autoComplete="username" required maxLength={254}/></label>
    <button className="ui-button ui-button-secondary ui-button-block" disabled={pending!==null}>{pending==='recover'?'Requesting…':'Request recovery instructions'}</button>
   </form>
   {feedback?.form==='recover'&&<p role="status" className="ui-notice">{feedback.message}</p>}
  </details>
  <p>Can’t use your verified email? Contact an authorized leader to verify your identity. Passwords are never disclosed.</p>
  <p><a className="ui-link" href="/sign-in">Return to sign in</a></p>
 </div>;
 return <AuthShell compact split title="Reset your password" lede="Confirm the link from your recovery email before setting a new password."
  after={recoveryHelp}>
  <form className="lvz-auth-form" onSubmit={e=>void submit(e,'password')}>
   <label className="ui-field">New password<input className="ui-input" name="password" type="password" autoComplete="new-password" minLength={6} maxLength={128} required/></label>
   <label className="ui-field">Confirm new password<input className="ui-input" name="confirm" type="password" autoComplete="new-password" minLength={6} maxLength={128} required/></label>
   <button className="ui-button ui-button-block" disabled={pending!==null}>{pending==='password'?'Saving password…':'Set new password and sign out'}</button>
  </form>
  {feedback?.form==='password'&&<p role="status" className="ui-notice">{feedback.message}</p>}
 </AuthShell>;
}
