'use client';
import {useState} from 'react';
type Result={level?:string;factors?:{id:string}[];id?:string;secret?:string;verified?:boolean;error?:string};
export default function Pilot(){
 const [factor,setFactor]=useState('');
 const [secret,setSecret]=useState('');
 const [code,setCode]=useState('');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 async function act(op:'status'|'enroll'|'verify'){
  if(busy)return;
  setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/auth/totp-pilot',{method:'POST',headers:{'content-type':'application/json'},cache:'no-store',
    body:JSON.stringify(op==='verify'?{op,factorId:factor,code}:{op})});
   const data=await response.json() as Result;
   if(!response.ok)throw new Error(data.error||'Authenticator pilot is unavailable.');
   if(op==='status'){setFactor(data.factors?.[0]?.id??'');setMessage(data.level==='aal2'?'Authenticator verified for this session.':data.factors?.length?'Authenticator ready to verify.':'No verified authenticator.');}
   if(op==='enroll'&&data.id&&data.secret){setFactor(data.id);setSecret(data.secret);}
   if(op==='verify'){setCode('');setSecret('');setMessage('Authenticator code verified. You can check this session again.');}
  }catch(error){setCode('');setMessage(error instanceof Error?error.message:'Please try again.');}
  finally{setBusy(false);}
 }
 return <main className="ui-main ui-narrow">
  <h1>Authenticator pilot</h1>
  <p>Optional. This does not change or block normal sign-in. Use only the designated test account.</p>
  <button type="button" disabled={busy||!!secret} onClick={()=>void act('status')}>Check status</button>{' '}
  <button type="button" disabled={busy||!!factor} onClick={()=>void act('enroll')}>Set up authenticator</button>
  {secret&&<p>Add this setup key to your authenticator app as a time-based account. Keep it private: <code>{secret}</code></p>}
  {factor&&<form onSubmit={event=>{event.preventDefault();void act('verify');}}>
   <label>Six-digit code <input value={code} onChange={event=>setCode(event.target.value)} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required/></label>
   <button disabled={busy||!/^\d{6}$/.test(code)}>Verify</button>
  </form>}
  <p role="status">{message}</p>
 </main>;
}
