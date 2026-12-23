'use client';
import {useEffect,useRef,useState} from 'react';
import type {Command,Workspace} from '../lib/contracts';
import {needsCheck,type MergeCommand} from '../lib/member-merge';
import {leadersFirst,parseSignupMatches,whyText,type MatchRecord,type SignupMatch,type SignupMatches} from '../lib/signup-matches';
import OnboardingPicker from './onboarding-picker';
import PlacementPicker from './placement-picker';
import {EmptyState,Row,SectionHeader,Tag} from './ui-kit';
import {UsersRound} from './home-icons';
type Merge=(c:MergeCommand&{requestId:string})=>Promise<void>;
/** New sign-ups: first, is this someone we already have? One tap joins them. Otherwise place them as new. */
export default function EnrollmentPanel({data:w,execute,merge,demo=false}:{data:Workspace;execute:(c:Command)=>Promise<void>;merge?:Merge;demo?:boolean}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [ask,setAsk]=useState<{signup:string;name:string;record:MatchRecord;reason:string;text:string}|null>(null);
 const [found,setFound]=useState<SignupMatches|null>(null);
 const retry=useRef<{body:string;id:string}|null>(null);
 const waitingIds=(w.unassignedMembers??[]).map(m=>m.id).join();
 const canMatch=w.permissions.organization&&!!merge&&!demo;
 useEffect(()=>{
  if(!canMatch||!waitingIds){setFound(null);return;}
  const controller=new AbortController();
  fetch('/api/members/signup-matches',{cache:'no-store',signal:controller.signal})
   .then(async r=>{if(r.ok)setFound(parseSignupMatches(await r.json()));}).catch(()=>{/* Placement still works without suggestions. */});
  return ()=>controller.abort();
 },[canMatch,waitingIds]);
 /** One request id per change; tapping again after a dropped connection resends the same request. */
 async function run(body:string,work:(id:string)=>Promise<void>,done:string,refused?:(why:string)=>boolean){
  if(retry.current?.body!==body)retry.current={body,id:crypto.randomUUID()};
  setBusy(true);setMessage('');setAsk(null);try{await work(retry.current.id);retry.current=null;setMessage(done);}catch(e){const why=e instanceof Error?e.message:'Change unavailable. Retry the unchanged form.';if(!refused?.(why))setMessage(why);}finally{setBusy(false);}
 }
 function submit(e:React.FormEvent<HTMLFormElement>,action:'enrollment.assign'|'enrollment.reject',memberId:string){
  e.preventDefault();const payload={...Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>,memberId};
  void run(JSON.stringify({action,payload}),id=>execute({action,payload,requestId:id}),demo?'Fictional decision recorded.':action==='enrollment.assign'?'Member verified and assigned.':'Signup declined. History retained.');
 }
 function match(signupId:string,name:string,record:MatchRecord,reason:string,checked=false){
  const command:MergeCommand={action:'merge',keepId:record.id,mergeId:signupId,reason,...(checked?{checked:true as const}:{})};
  void run(JSON.stringify(command),id=>merge!({...command,requestId:id}),name+' now opens '+record.name+'’s record. They sign in once more. Undo is in Duplicates.',
   why=>{if(checked||!needsCheck(why))return false;setAsk({signup:signupId,name,record,reason,text:why});return true;});
 }
 if(!w.permissions.organization)return null;
 const waiting=leadersFirst(w.unassignedMembers??[],found);
 return <section className="member-card member-enrollment" aria-labelledby="enrollment-title"><SectionHeader id="enrollment-title" title="Unassigned members" note={waiting.length?waiting.length+' waiting':undefined}/>
  {message&&<p role="status" className="ui-notice member-message">{message}</p>}
 {waiting.map(m=>{const hint=found?.waiting.find(x=>x.id===m.id);const likely=!!hint?.matches.length;
  const placement=<form onSubmit={e=>submit(e,'enrollment.assign',m.id)}>
   <PlacementPicker data={w} manageableOnly/>
   <OnboardingPicker label="Membership and identity verified" name="verified" defaultFirst required
    options={[{value:'no',label:'Not yet verified'},{value:'yes',label:'I independently verified membership and identity'}]}/>
   <label>Verification and placement reason<input name="reason" required minLength={5} maxLength={500} /></label><button className="member-primary" disabled={busy||!(w.units.some(u=>u.canManage)||w.groups.some(g=>g.canManage))}>Verify and assign member</button>
   <p className="fine-print">Verify membership and check for an existing record before assigning. Email confirmation only verifies the address.</p>
  </form>;
  return <article className="member-enrollee" key={m.id} aria-label={m.name}>
  <div><Row title={m.name} detail={m.email??undefined}/>
   {m.firstName&&m.lastName&&!hint&&<dl className="ui-pairs"><dt>First name</dt><dd>{m.firstName}</dd><dt>Last name</dt><dd>{m.lastName}</dd></dl>}</div>
  {hint&&<Suggested hint={hint} records={found!.records} owner={found!.owner} busy={busy} ask={ask?.signup===m.id?ask:null} onChecked={()=>ask&&match(ask.signup,ask.name,ask.record,ask.reason,true)} onMatch={(r,reason)=>match(m.id,m.name,r,reason)}/>}
  {likely?<details className="member-disclosure"><summary>New member? Place them</summary>{placement}</details>:placement}
  <details className="member-disclosure"><summary>Decline this signup</summary><p className="member-quiet">Decline an unverified or duplicate signup. This keeps existing records and the decision history.</p><form onSubmit={e=>submit(e,'enrollment.reject',m.id)}><label>Reason for declining<input name="reason" required minLength={5} maxLength={500}/></label><button className="secondary" disabled={busy}>Decline signup</button></form></details>
 </article>;})}
 {!waiting.length&&<div><EmptyState icon={<UsersRound/>} title="No members are waiting for initial placement."/></div>}
 </section>;
}
/** The records that may be this person, then every other record without a login. */
function Suggested({hint,records,owner,busy,ask,onMatch,onChecked}:{hint:SignupMatch;records:MatchRecord[];owner:boolean;busy:boolean;ask:{record:MatchRecord;text:string}|null;onMatch:(r:MatchRecord,reason:string)=>void;onChecked:()=>void}){
 const confirm=ask&&<div className="signup-match-row"><p role="alert" className="ui-notice" data-tone="warning">{ask.text}.</p><button type="button" className="ui-button ui-button-block" disabled={busy} onClick={onChecked}>I checked in person. Connect</button></div>;
 const [other,setOther]=useState('');
 const rest=records.filter(r=>!hint.matches.some(m=>m.id===r.id));const chosen=rest.find(r=>r.id===other);
 const label=(r:MatchRecord)=>r.name+' · '+r.place+(r.leads?' · Has a role':'');
 return <div className="signup-match">
  {hint.concert&&<p className="member-quiet">Concert RSVP with this email: {hint.concert.name}{hint.concert.leader?', leader '+hint.concert.leader:''}</p>}
  {hint.matches.map(r=><div className="signup-match-row" key={r.id}>
   <Row title={r.name} detail={r.place+' · '+whyText(r.why)} end={r.leads?<Tag tone="warning">Has a role</Tag>:undefined}/>
   {r.leads&&<p className="fine-print">{owner?'This record leads or manages in the app. Check with them first.':'This record leads or manages in the app. Only the owner can connect it.'}</p>}
   {r.prepared&&<p className="fine-print">Already has a sign-in ready under another email. They should use that one.</p>}
   {ask?.record.id===r.id?confirm:(owner||!r.leads)&&<button type="button" className={'ui-button ui-button-block'+(r.why==='same'&&!r.leads&&!r.prepared?'':' ui-button-secondary')} disabled={busy} aria-label={'Same person as '+r.name} onClick={()=>onMatch(r,'Suggested match confirmed: '+whyText(r.why).toLowerCase())}>Same person</button>}
  </div>)}
  {rest.length>0&&<details className="member-disclosure"><summary>{hint.matches.length?'Someone else on the roster':'Already on the roster?'}</summary>
   <OnboardingPicker label="Member record" value={other} onChange={setOther} placeholder="Choose a record" options={rest.map(r=>({value:r.id,label:label(r)}))}/>
   <button type="button" className="ui-button ui-button-secondary ui-button-block" disabled={busy||!chosen} onClick={()=>chosen&&onMatch(chosen,'Matched by hand from the roster')}>Same person</button>
   {ask&&ask.record.id===chosen?.id&&confirm}
  </details>}
 </div>;
}
