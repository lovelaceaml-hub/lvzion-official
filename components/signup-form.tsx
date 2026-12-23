'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {signupNames} from '../lib/signup-name';
import CaptchaChallenge from './captcha-challenge';
import AuthShell from './auth-shell';
import {ArrowRight} from './home-icons';
import {postJson} from '../lib/post-json';

const SUBMITTED_KEY='lvz:signup:check-email';
const SUBMITTED_FOR_MS=30*60*1000;
const CHECK_EMAIL='If we can use that email, a link is on its way. Open it on any phone or computer to choose your password.';

/**
 * First time here: one form for every member, with or without a login already prepared. It sends a link and never
 * asks for a password, so it cannot tell a stranger whether an email is on file.
 */
export default function SignupForm({enabled,local,siteKey}:{enabled:boolean;local:boolean;siteKey:string}){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [message,setMessage]=useState(CHECK_EMAIL);
 const [submitted,setSubmitted]=useState(false);
 const [wait,setWait]=useState(false);
 const [captcha,setCaptcha]=useState('');
 const [resetVersion,setResetVersion]=useState(0);
 const inFlight=useRef(false);
 // Kept in memory only, so Send again works without storing a name or email in the browser.
 const last=useRef<Record<string,unknown>|null>(null);

 useEffect(()=>{
  try{
   const saved=Number(sessionStorage.getItem(SUBMITTED_KEY));
   if(saved>0&&Date.now()-saved<SUBMITTED_FOR_MS)setSubmitted(true);
   else sessionStorage.removeItem(SUBMITTED_KEY);
  }catch{/* Private browsing may block storage; the form still works. */}
 },[]);

 async function send(input:Record<string,unknown>){
  if(inFlight.current)return false;
  inFlight.current=true;setBusy(true);setError('');
  try{
   const response=await postJson('/api/auth/sign-up',{...input,captchaToken:captcha||undefined},{credentials:'same-origin',cache:'no-store'});
   const result=await response.json() as {message?:string;error?:string}|null;
   if(!response.ok)throw new Error(result?.error||'That did not go through. Please try again.');
   last.current=input;
   setMessage(result?.message||CHECK_EMAIL);
   setWait(true);window.setTimeout(()=>setWait(false),60000);
   return true;
  }catch(err){
   setError(err instanceof TypeError?'No connection. Check your email, then try again.':err instanceof Error?err.message:'Please try again.');
   return false;
  }finally{
   inFlight.current=false;setBusy(false);setCaptcha('');setResetVersion(v=>v+1);
  }
 }

 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!enabled)return;
  const form=e.currentTarget;
  const input=Object.fromEntries(new FormData(form));
  let names:ReturnType<typeof signupNames>;
  try{names=signupNames(input);}
  catch(err){
   setError(err instanceof Error?err.message:'Enter both your first and last name.');
   const key=typeof input.firstName==='string'&&input.firstName.trim()?'lastName':'firstName';
   const field=form.elements.namedItem(key);
   if(field instanceof HTMLInputElement)field.focus();
   return;
  }
  if(!await send({...input,...names}))return;
  setSubmitted(true);
  try{sessionStorage.setItem(SUBMITTED_KEY,String(Date.now()));}catch{}
 }

 function startOver(){
  try{sessionStorage.removeItem(SUBMITTED_KEY);}catch{}
  last.current=null;setSubmitted(false);setMessage(CHECK_EMAIL);setError('');
 }

 const links=<ul className="lvz-auth-links"><li><a className="ui-link" href="/sign-in">Already have a password? Sign in</a></li></ul>;
 const trouble=error&&<p role="alert" className="ui-notice" data-tone="danger">{error}</p>;
 if(submitted)return <AuthShell compact title="Check your email" after={links}>
  <p role="status" className="ui-notice">{message}</p>
  <p>Look in spam too. It can take a few minutes.</p>
  {trouble}
  {last.current&&(local||!siteKey)&&<button type="button" className="ui-button ui-button-block" disabled={busy||wait} onClick={()=>last.current&&void send(last.current)}>{busy?'Sending…':wait?'Sent. Wait a minute to send again':'Send it again'}</button>}
  <button type="button" className="ui-button ui-button-secondary ui-button-block" onClick={startOver}>Use a different email</button>
 </AuthShell>;

 return <AuthShell compact title="First time here?" lede="We’ll email you a link to choose your password." after={links}>
  {!enabled&&<p role="status" className="ui-notice lvz-auth-closed" data-tone="warning">Sign-in links will open once email delivery is ready. Please check back soon.</p>}
  <form className="lvz-auth-form" onSubmit={submit}>
   <fieldset disabled={!enabled||busy} className="signup-fields">
    <div className="lvz-auth-pair">
     <div className="ui-field"><label htmlFor="signup-first-name">First name</label>
      <input className="ui-input" id="signup-first-name" name="firstName" type="text" autoComplete="given-name" autoCapitalize="words" maxLength={80} required/></div>
     <div className="ui-field"><label htmlFor="signup-last-name">Last name</label>
      <input className="ui-input" id="signup-last-name" name="lastName" type="text" autoComplete="family-name" autoCapitalize="words" maxLength={80} required/></div>
    </div>
    <div className="ui-field"><label htmlFor="signup-email">Email</label>
     <input className="ui-input" id="signup-email" name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} maxLength={254} placeholder="you@example.com" required aria-describedby="email-help"/></div>
    <p id="email-help" className="lvz-auth-help">If you RSVP’d for the concert, use that email.</p>
    <div hidden aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
    {enabled&&!local&&<CaptchaChallenge siteKey={siteKey} onToken={setCaptcha} onError={()=>setError('Verification unavailable. Reload and try again.')} resetVersion={resetVersion}/>}
    <button type="submit" className="ui-button ui-button-block" disabled={!enabled||busy||(!local&&!captcha)}>{busy?'Sending…':<>Email me a link <ArrowRight size={20}/></>}</button>
   </fieldset>
  </form>
  {trouble}
 </AuthShell>;
}
