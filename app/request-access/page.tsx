'use client';

import {useRef,useState,type FormEvent} from 'react';
import AuthShell from '../../components/auth-shell';
import {postJson} from '../../lib/post-json';

export default function RequestAccess(){
 const [state,setState]=useState<'idle'|'submitting'|'received'>('idle');
 const [error,setError]=useState('');
 const inFlight=useRef(false);

 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(inFlight.current||state==='received')return;
  const form=event.currentTarget;
  const input=Object.fromEntries(new FormData(form));
  inFlight.current=true;
  setState('submitting');
  setError('');
  try{
   const response=await postJson('/api/auth/access-request',input);
   if(!response.ok){
    const data=await response.json() as {error?:string};
    setError(data.error??'Could not submit your request. Try again.');
    setState('idle');
    return;
   }
   form.reset();
   setState('received');
  }catch{
   setError('We couldn’t confirm receipt. Try again with the same email or ask your group leader to check for your request.');
   setState('idle');
  }finally{
   inFlight.current=false;
  }
 }

 return <AuthShell compact split title="Request account access"
  lede={state==='received'?undefined:'Use your existing church member record to get sign-in access.'}
  after={<ul className="lvz-auth-links">
   <li><a className="ui-link" href="/sign-in">Sign in</a></li>
   <li><a className="ui-link" href="/reset-password">Reset your password</a></li>
  </ul>}>
  {state==='received'?<section aria-label="Request receipt">
   <p role="status" className="ui-notice">Request received for review.</p>
   <p>Tell your group leader you submitted a request, especially if an appointment is waiting for sign-in. Pastoral staff or a member administrator will verify your identity and match your existing record.</p>
   <p>After the match, an authorized leader can invite you. Open the newest invitation email to finish setting up sign-in.</p>
  </section>:<>
   <form className="lvz-auth-form" onSubmit={submit}>
    <fieldset disabled={state==='submitting'}>
     <label className="ui-field">Your name<input className="ui-input" name="name" autoComplete="name" minLength={2} maxLength={120} required/></label>
     <label className="ui-field">Personal email<input className="ui-input" name="email" type="email" autoComplete="email" maxLength={254} required/></label>
     <div hidden><label>Website<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
     <button className="ui-button ui-button-block" type="submit">{state==='submitting'?'Submitting…':'Submit for review'}</button>
    </fieldset>
   </form>
   {error&&<p role="alert" className="ui-notice" data-tone="danger">{error}</p>}
   <p className="lvz-auth-note">Have an invitation? Open your newest invitation email. If you don’t have a personal email, ask your group leader for help.</p>
  </>}
 </AuthShell>;
}
