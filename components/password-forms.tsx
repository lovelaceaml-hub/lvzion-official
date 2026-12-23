'use client';
import {useState,type FormEvent} from 'react';
import AuthShell from './auth-shell';
import {postJson} from '../lib/post-json';
/** Two steps on one address: ask for a link, then (from the emailed link) choose the password. */
export default function PasswordForms({step}:{step:'ask'|'first'|'new'}){
 const [busy,setBusy]=useState(false);
 const [feedback,setFeedback]=useState<{text:string;failed:boolean}|null>(null);
 async function submit(e:FormEvent<HTMLFormElement>,path:'recover'|'password'){
  e.preventDefault();if(busy)return;setBusy(true);setFeedback(null);
  try{
   const r=await postJson('/api/auth/'+path,Object.fromEntries(new FormData(e.currentTarget)));
   const d=await r.json() as {next?:string;message?:string;error?:string};
   if(r.ok&&d.next){location.assign(d.next);return;}
   setFeedback({text:d.message??d.error??'Try again.',failed:!r.ok});
  }catch{setFeedback({text:'No connection. Try again.',failed:true});}
  finally{setBusy(false);}
 }
 const note=feedback&&<p role={feedback.failed?'alert':'status'} className="ui-notice" data-tone={feedback.failed?'danger':undefined}>{feedback.text}</p>;
 if(step==='ask')return <AuthShell compact title="Forgot your password?" lede="We’ll email you a link to choose a new one."
  after={<ul className="lvz-auth-links"><li><a className="ui-link" href="/sign-in">Sign in</a></li><li><a className="ui-link" href="/sign-up">First time here?</a></li></ul>}>
  <form className="lvz-auth-form" onSubmit={e=>void submit(e,'recover')}>
   <label className="ui-field">Email or username<input className="ui-input" name="identifier" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={254}/></label>
   <button className="ui-button ui-button-block" disabled={busy}>{busy?'Sending…':'Email me a link'}</button>
  </form>
  {note}
 </AuthShell>;
 return <AuthShell compact title={step==='first'?'Choose your password':'Choose a new password'} lede={step==='first'?'You’ll use it with your email from now on.':undefined}
  after={<ul className="lvz-auth-links"><li><a className="ui-link" href={step==='first'?'/sign-up':'/reset-password'}>Get a new link</a></li></ul>}>
  <form className="lvz-auth-form" onSubmit={e=>void submit(e,'password')}>
   <label className="ui-field">Password<input className="ui-input" name="password" type="password" autoComplete="new-password" minLength={6} maxLength={128} required aria-describedby="password-help"/></label>
   <label className="ui-field">Same password again<input className="ui-input" name="confirm" type="password" autoComplete="new-password" minLength={6} maxLength={128} required/></label>
   <p id="password-help" className="lvz-auth-help">At least 6 characters.</p>
   <button className="ui-button ui-button-block" disabled={busy}>{busy?'Saving…':'Save and open the app'}</button>
  </form>
  {note}
 </AuthShell>;
}
