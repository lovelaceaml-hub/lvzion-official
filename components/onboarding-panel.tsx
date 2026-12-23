'use client';
import OnboardingPicker from './onboarding-picker';
import EnrollmentPanel from './enrollment-panel';
import type {MergeCommand} from '../lib/member-merge';
import BulkInvite from './bulk-invite';
import {useEffect,useRef,useState} from 'react';
import type {Action,Command,Workspace} from '../lib/contracts';
import {placementPath,unitPath} from '../lib/organization';
import {Glass,Row,SectionHeader,Tag} from './ui-kit';
export type InvitationInput={memberId:string;email:string;reason:string;requestId:string};
/** Which management area to show: placement (signup queue), access (requests, invitations, accounts) or departments. */
export type OnboardingView='placement'|'access'|'departments';
type Props={merge?:(c:MergeCommand&{requestId:string})=>Promise<void>;data:Workspace;execute:(c:Command)=>Promise<void>;invite:(p:InvitationInput)=>Promise<void>;demo:boolean;view:OnboardingView};
const day=(at:string)=>new Date(at).toLocaleDateString(undefined,{month:'long',day:'numeric',year:'numeric'});
export default function OnboardingPanel({data:w,execute,invite,merge,demo,view}:Props){
 const [decisions,setDecisions]=useState<Record<string,string>>({});
 const [invitationDraft,setInvitationDraft]=useState<{memberId:string;revision:number}|null>(null);
 const invitationEmail=useRef<HTMLInputElement>(null);
 const invitationRevision=invitationDraft?.revision??0;
 useEffect(()=>{
  if(invitationRevision)invitationEmail.current?.focus();
 },[invitationRevision]);
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 const retry=useRef<{body:string;id:string}|null>(null);const commandRetry=useRef<{body:string;id:string}|null>(null);
 const data=w.onboarding??{requests:[],invitations:[],accounts:[],linkedMemberIds:[]};
 const unlinked=w.managedMembers.filter(m=>m.status==='active'&&!data.linkedMemberIds.includes(m.id));
 async function submit(e:React.FormEvent<HTMLFormElement>,action:Action,extra:Record<string,string>={}){
  e.preventDefault();const payload={...Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>,...extra};
  // Tapping again after a dropped connection resends the same request, so a change is never made twice.
  const body=JSON.stringify({action,payload});if(commandRetry.current?.body!==body)commandRetry.current={body,id:crypto.randomUUID()};
  setBusy(true);setMessage('');try{await execute({action,payload,requestId:commandRetry.current.id});commandRetry.current=null;setMessage(demo?'Fictional operation recorded.':'Operation recorded.');}catch(e){setMessage(e instanceof Error?e.message:'Operation could not be completed.');}finally{setBusy(false);}
 }
 async function deliver(e:React.FormEvent<HTMLFormElement>){e.preventDefault();const p=Object.fromEntries(new FormData(e.currentTarget)) as Omit<InvitationInput,'requestId'>;
  const body=JSON.stringify(p);if(retry.current?.body!==body)retry.current={body,id:crypto.randomUUID()};
  setBusy(true);setMessage('');try{await invite({...p,requestId:retry.current.id});setMessage(demo?'Invitation delivery simulated. No email was sent.':'Invitation accepted by the mail server. Delivery status is recorded below.');retry.current=null;}catch(e){setMessage(e instanceof Error?e.message:'Delivery failed. Retry the unchanged form to reuse the same request.');}finally{setBusy(false);}
 }
 const names=new Map<string,number>();
 for(const member of unlinked)names.set(member.name,(names.get(member.name)??0)+1);
 const unlinkedOptions=unlinked.map(m=>({
  value:m.id,
  label:(names.get(m.name)??0)>1?m.name+' · '+placementPath(w,m.groupId,m.unitId):m.name,
 }));
 const openInvitation=(memberId:string)=>data.invitations.find(i=>i.memberId===memberId&&!i.consumedAt&&!i.revokedAt&&new Date(i.expiresAt).getTime()>Date.now());
 const visibleMembers=[...new Map([...w.directory,...w.departments.flatMap(d=>d.members)].map(m=>[m.id,m])).values()]
  .filter(m=>m.id!==w.self.id).map(m=>({value:m.id,label:m.name}));
 const pending=data.requests.filter(r=>r.status==='pending');
 const unlinkedIds=new Set(unlinked.map(m=>m.id));
 const awaitingSignIn=data.requests.filter(r=>r.status==='approved'&&r.memberId&&unlinkedIds.has(r.memberId));
 const awaitingReviewIds=new Set(awaitingSignIn.map(r=>r.id));
 const reviewed=[...awaitingSignIn,...data.requests.filter(r=>r.status!=='pending'&&!awaitingReviewIds.has(r.id)).slice(0,10)];
 const status=message&&<p role="status" className="ui-notice member-message">{message}</p>;
 if(view==='placement')return <EnrollmentPanel data={w} execute={execute} merge={merge} demo={demo}/>;
 if(view==='departments')return <>
 {status}
 {w.permissions.departmentAdmin&&<Glass className="member-card" aria-labelledby="dept-admin-title"><SectionHeader id="dept-admin-title" title="Department administration"/><p className="member-quiet">These tools require a separately assigned department-administrator appointment.</p>
 <details className="member-disclosure"><summary>Create a department</summary><form onSubmit={e=>void submit(e,'organization.create',{kind:'department'})}><label>Department name<input name="name" required minLength={2} maxLength={80}/></label><Reason/><button disabled={busy}>Create department</button></form></details>
 <details className="member-disclosure"><summary>Appoint a department manager</summary><form onSubmit={e=>void submit(e,'role.appoint',{role:'department_manager'})}><OnboardingPicker label="Visible member" name="memberId" options={visibleMembers} defaultFirst/>
 <OnboardingPicker label="Department" name="departmentId" options={w.departments.map(d=>({value:d.id,label:d.name}))} defaultFirst/><Reason/><button disabled={busy}>Record department appointment</button></form></details>
 <details className="member-disclosure"><summary>End a department appointment</summary><form onSubmit={e=>void submit(e,'role.end')}><OnboardingPicker label="Appointment" name="id" defaultFirst options={w.appointments.filter(r=>r.departmentId&&!r.endedAt&&r.memberId!==w.self.id)
  .map(r=>({value:r.id,label:(w.departments.find(d=>d.id===r.departmentId)?.name??'Department')+' · '+r.memberId.slice(-4)}))}/><Reason/><button disabled={busy}>End department appointment</button></form></details>
 </Glass>}
 {w.permissions.departmentAdmin&&<Glass className="member-card" aria-labelledby="dept-maintain-title"><SectionHeader id="dept-maintain-title" title="Maintain departments"/><p className="member-quiet">Renaming preserves identifiers and history. Archival is blocked while an entry has active children, placements, memberships, or appointments.</p>
 {w.departments.map(x=>({...x,kind:'department'})).map(x=><details className="member-disclosure" key={x.id}><summary>{x.name} · {x.kind}</summary><form onSubmit={e=>void submit(e,'organization.rename',{id:x.id,kind:x.kind})}><label>New name<input name="name" defaultValue={x.name} required minLength={2} maxLength={80}/></label><Reason/><button disabled={busy}>Rename entry</button></form><form onSubmit={e=>void submit(e,'organization.archive',{id:x.id,kind:x.kind})}><Reason/><button className="secondary" disabled={busy}>Archive empty entry</button></form></details>)}
 {!w.departments.length&&<p className="member-quiet">No departments yet.</p>}
 </Glass>}
 </>;
 return <>
 {status}
 {w.permissions.organization&&<section className="member-card member-access" aria-labelledby="access-requests-title"><SectionHeader id="access-requests-title" title="Account access requests" note={pending.length?plural(pending.length,'pending'):undefined}/>
 {!!pending.length&&<p className="fine-print">Verify the person independently. Match their existing record, then prepare a separate invitation.</p>}
 {pending.map(r=><form className="member-request" key={r.id} onSubmit={e=>void submit(e,'access.review',{id:r.id})}>
 <Row title={r.name} detail={r.email} end={<Tag>Pending</Tag>}/>
 <dl className="ui-pairs"><dt>Requested</dt><dd>{day(r.createdAt)}</dd></dl>
 <OnboardingPicker label="Decision" name="decision" value={decisions[r.id]??'approved'}
  onChange={value=>setDecisions({...decisions,[r.id]:value})}
  options={[{value:'approved',label:'Approve after verification'},{value:'rejected',label:'Reject request'}]}/>
 <OnboardingPicker label="Existing unlinked member" name="memberId" required disabled={decisions[r.id]==='rejected'}
  placeholder="Choose the verified member" options={unlinkedOptions}/>
 <OnboardingPicker label="Identity verified" name="verified" defaultFirst
  options={[{value:'no',label:'Not yet verified'},{value:'yes',label:"I independently verified this person's identity"}]}/><Reason/>
 <button disabled={busy||(!unlinked.length&&decisions[r.id]!=='rejected')}>Record review</button></form>)}
 {!pending.length&&<p className="member-quiet">No pending requests.</p>}
 {!!reviewed.length&&<div className="member-reviewed"><SectionHeader level={3} title="Reviewed"/>
  <ul className="ui-list">{reviewed.map(r=>{
   const match=r.status==='approved'?unlinked.find(m=>m.id===r.memberId):undefined;
   const invitation=match&&openInvitation(match.id);
   const waiting=invitation&&invitation.delivery!=='failed';
   return <li key={r.id}>
    <Row title={r.name} detail={r.email} end={<Tag tone={r.status==='approved'?'success':undefined}>{r.status}</Tag>}/>
    {match&&<>
     <p className="fine-print">Matched to {match.name} · {placementPath(w,match.groupId,match.unitId)}. {waiting?(invitation.delivery==='sent'||invitation.delivery==='simulated'?'Ask the member to use the newest invitation email.':'Check invitation delivery below.'):'Ready for a leader with invitation access.'}</p>
     {!waiting&&w.permissions.memberManagement&&<button type="button" className="ui-button ui-button-secondary" disabled={busy}
      onClick={()=>setInvitationDraft(current=>({memberId:match.id,revision:(current?.revision??0)+1}))}>Prepare invitation for {match.name}</button>}
    </>}
   </li>;
  })}</ul>
 </div>}
 </section>}
 {w.permissions.memberManagement&&<Glass className="member-card" aria-labelledby="invitations-title"><SectionHeader id="invitations-title" title="Member invitations"/><p className="member-quiet">Confirm the person’s current personal email before sending.</p>
 {!!unlinked.length&&<form key={invitationRevision} onSubmit={e=>void deliver(e)}>
  <OnboardingPicker label="Existing member" name="memberId" options={unlinkedOptions} required value={invitationDraft?.memberId}
   onChange={memberId=>setInvitationDraft(current=>current?{...current,memberId}:null)}/>
  <label>Verified personal email<input ref={invitationEmail} type="email" name="email" maxLength={254} required placeholder={demo?'test-109@example.invalid':'Personal email'}/></label><Reason/>
  <button disabled={busy}>{demo?'Simulate invitation':'Send invitation'}</button><p className="fine-print">Retry a failed send without editing. A new invitation replaces the previous link.</p>
 </form>}
 {!unlinked.length&&<p className="member-quiet">No active unlinked members in your scope.</p>}
 {!!unlinked.length&&(demo||w.features?.bulkInvites===true)&&<details className="member-disclosure"><summary>Invite several members</summary><BulkInvite people={unlinked} demo={demo} invite={invite} place={p=>unitPath(w,p.unitId)}
  invited={new Set(data.invitations.filter(i=>!i.consumedAt&&!i.revokedAt&&new Date(i.expiresAt).getTime()>Date.now()).map(i=>i.memberId))}/></details>}
 {data.invitations.map(i=>{const person=w.managedMembers.find(m=>m.id===i.memberId);return <article className="sub-card" key={i.id}><Row title={person?.name??'Authorized member'} detail={i.email} end={<Tag tone={i.consumedAt?'success':undefined}>{i.consumedAt?'Activated':i.revokedAt?'Revoked':i.delivery}</Tag>}/>{person&&<p className="fine-print">{unitPath(w,person.unitId)}</p>}<p className="fine-print">Expires {new Date(i.expiresAt).toLocaleString()}</p>{!i.consumedAt&&!i.revokedAt&&<form onSubmit={e=>void submit(e,'invitation.revoke',{id:i.id})}><Reason/><button className="secondary" disabled={busy}>Revoke invitation</button></form>}</article>;})}
 </Glass>}
 {w.permissions.technical&&<Glass className="member-card" aria-labelledby="accounts-title"><SectionHeader id="accounts-title" title="Sign-in account controls"/><p className="member-quiet">Technical access is separate from membership status. Names, contacts, and ministry details are not added to this account list.</p>
 {data.accounts.map(a=><details className="member-disclosure" key={a.memberId}><summary>{a.username} · {a.enabled?'Enabled':'Suspended'}</summary><form onSubmit={e=>void submit(e,'account.access',{memberId:a.memberId,enabled:a.enabled?'false':'true'})}><Reason/><button disabled={busy||a.memberId===w.self.id}>{a.enabled?'Suspend sign-in access':'Enable fresh sign-in'}</button><p className="fine-print">Self-suspension is blocked. Re-enabling requires a fresh sign-in and does not change church membership status.</p></form></details>)}
 {!data.accounts.length&&<p className="member-quiet">No sign-in accounts in your view.</p>}
 </Glass>}
 </>;
}
const plural=(n:number,word:string)=>n+' '+word;
function Reason(){return <label>Reason for this change<input name="reason" minLength={5} maxLength={500} required placeholder="Document verification or the change"/></label>;}
