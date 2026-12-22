'use client';

import {useEffect,useRef,useState} from 'react';
import {forgetConfirmation,pendingConfirmation} from '../../../lib/confirmation-cache';
import AuthShell from '../../../components/auth-shell';
import {postJson} from '../../../lib/post-json';

const PENDING_KEY='lvz:confirmation:email';
export default function ContinueAuth(){
 const payload=useRef<Record<string,string>|null>(null);
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [signup,setSignup]=useState(false);

 useEffect(()=>{
  const hash=new URLSearchParams(location.hash.slice(1));
  payload.current=pendingConfirmation(PENDING_KEY,hash,'token_hash');
  history.replaceState(null,'',location.pathname);
  setReady(!!payload.current);
  setSignup(payload.current?.type==='signup');
 },[]);

 async function confirm(){
  if(busy||!payload.current)return;
  setBusy(true);setMessage('');
  try{
   const r=await postJson('/api/auth/confirm',payload.current,{credentials:'same-origin',cache:'no-store'});
   const d=await r.json() as {next?:string;error?:string};
   if(r.ok&&d.next&&['/activate','/reset-password','/members'].includes(d.next)){
    forgetConfirmation(PENDING_KEY);
    location.replace(d.next);
    return;
   }
   if(r.status>=400&&r.status<500){
    forgetConfirmation(PENDING_KEY);
    payload.current=null;
    setReady(false);
   }
   setMessage(d.error??'Confirmation failed. Try signing in or use the newest email link.');
  }catch{setMessage('Connection failed. Refresh this page and try again.');}
  finally{setBusy(false);}
 }

 return <AuthShell compact title="Confirm your request"
  lede="Confirm only if you requested signup, account access, or password recovery. This signs you in to the account linked to the email."
  after={<ul className="lvz-auth-links"><li><a className="ui-link" href="/sign-in" onClick={()=>forgetConfirmation(PENDING_KEY)}>Return to sign in</a></li></ul>}>
  <button type="button" className="ui-button ui-button-block" disabled={!ready||busy} onClick={confirm}>{busy?'Confirming…':'Confirm and continue'}</button>
  {!ready&&!message&&<p className="lvz-auth-after">Open the complete link from your latest signup, invitation, or recovery email.</p>}
  {message&&<p role="alert" className="ui-notice" data-tone="danger">{message}</p>}
  {signup&&!ready&&<ul className="lvz-auth-links">
   <li><a className="ui-link" href="/sign-up#resend">Request a fresh confirmation email</a></li>
   <li><a className="ui-link" href="/request-access">Request access to an existing record</a></li>
  </ul>}
 </AuthShell>;
}
