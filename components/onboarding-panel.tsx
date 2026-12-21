'use client';
import OnboardingPicker from './onboarding-picker';
import EnrollmentPanel from './enrollment-panel';
import BulkInvite from './bulk-invite';
import {useRef,useState} from 'react';
import type {Action,Command,Workspace} from '../lib/contracts';
import {unitPath} from '../lib/organization';
import {Glass,IconBox,Row,SectionHeader,Tag,initialsOf} from './ui-kit';
import {ShieldCheck} from './home-icons';
export type InvitationInput={memberId:string;email:string;reason:string;requestId:string};
/** Which management area to show: placement (signup queue), access (requests, invitations, accounts) or departments. */
export type OnboardingView='placement'|'access'|'departments';
type Props={data:Workspace;execute:(c:Command)=>Promise<void>;invite:(p:InvitationInput)=>Promise<void>;demo:boolean;view:OnboardingView};
const day=(at:string)=>new Date(at).toLocaleDateString(undefined,{month:'long',day:'numeric',year:'numeric'});
export default function OnboardingPanel({data:w,execute,invite,demo,view}:Props){
 const [decisions,setDecisions]=useState<Record<string,string>>({});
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
 const unlinkedOptions=unlinked.map(m=>({value:m.id,label:m.name}));
 const visibleMembers=[...new Map([...w.directory,...w.departments.flatMap(d=>d.members)].map(m=>[m.id,m])).values()]
  .filter(m=>m.id!==w.self.id).map(m=>({value:m.id,label:m.name}));
 const pending=data.requests.filter(r=>r.status==='pending'),reviewed=data.requests.filter(r=>r.status!=='pending').slice(0,10);
 const status=message&&<p role="status" className="ui-notice member-message">{message}</p>;
 if(view==='placement')return <EnrollmentPanel data={w} execute={execute} demo={demo}/>;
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
 {pending.map(r=><form className="ui-glass member-request" key={r.id} onSubmit={e=>void submit(e,'access.review',{id:r.id})}>
 <Row lead={<IconBox>{initialsOf(r.name)}</IconBox>} title={r.name} detail={r.email} end={<Tag>Pending</Tag>}/>
 <dl className="ui-pairs"><dt>Requested</dt><dd>{day(r.createdAt)}</dd><dt>Verification</dt><dd>Not yet recorded</dd></dl>
 <OnboardingPicker label="Decision" name="decision" value={decisions[r.id]??'approved'}
  onChange={value=>setDecisions({...decisions,[r.id]:value})}
  options={[{value:'approved',label:'Approve after verification'},{value:'rejected',label:'Reject request'}]}/>
 <OnboardingPicker label="Existing unlinked member" name="memberId" required disabled={decisions[r.id]==='rejected'}
  placeholder="Choose the verified member" options={unlinkedOptions}/>
 <OnboardingPicker label="Identity verified" name="verified" defaultFirst
  options={[{value:'no',label:'Not yet verified'},{value:'yes',label:"I independently verified this person's identity"}]}/><Reason/>
 <button disabled={busy||(!unlinked.length&&decisions[r.id]!=='rejected')}>Record review</button></form>)}
 {!pending.length&&<div className="ui-glass ui-glass-tight"><p className="member-quiet member-pad">No pending requests.</p></div>}
 {!!reviewed.length&&<div className="ui-glass ui-glass-tight member-reviewed"><SectionHeader level={3} title="Reviewed"/><ul className="ui-list">{reviewed.map(r=><li key={r.id}><Row lead={<IconBox>{initialsOf(r.name)}</IconBox>} title={r.name} detail={r.email} end={<Tag tone={r.status==='approved'?'success':undefined}>{r.status}</Tag>}/></li>)}</ul></div>}
 <div className="ui-glass member-callout"><ShieldCheck size={24}/><div><strong>Access is deliberate</strong><p>Verify the person before matching an existing record. Approval alone never signs anyone in.</p></div></div>
 </section>}
 {w.permissions.memberManagement&&<Glass className="member-card" aria-labelledby="invitations-title"><SectionHeader id="invitations-title" title="Member invitations"/><p className="member-quiet">Invite only a verified person using their own email. Each invitation links one existing member record.</p>
 {!!unlinked.length&&<form onSubmit={e=>void deliver(e)}><OnboardingPicker label="Existing member" name="memberId" options={unlinkedOptions} required defaultFirst/><label>Verified personal email<input type="email" name="email" maxLength={254} required placeholder={demo?'test-109@example.invalid':'Personal email'}/></label><Reason/>
 <button disabled={busy}>{demo?'Simulate invitation':'Send invitation'}</button><p className="fine-print">If delivery fails, retry the unchanged form. Changing the member, email, or reason creates a new invitation and revokes the previous one.</p></form>}
 {!unlinked.length&&<p className="member-quiet">No active unlinked members in your scope.</p>}
 {!!unlinked.length&&(demo||w.features?.bulkInvites===true)&&<details className="member-disclosure"><summary>Invite several members</summary><BulkInvite people={unlinked} demo={demo} invite={invite} place={p=>unitPath(w,p.unitId)}
  invited={new Set(data.invitations.filter(i=>!i.consumedAt&&!i.revokedAt&&new Date(i.expiresAt).getTime()>Date.now()).map(i=>i.memberId))}/></details>}
 {data.invitations.map(i=>{const person=w.managedMembers.find(m=>m.id===i.memberId);return <article className="sub-card" key={i.id}><Row lead={<IconBox>{initialsOf(person?.name??'Member')}</IconBox>} title={person?.name??'Authorized member'} detail={i.email} end={<Tag tone={i.consumedAt?'success':undefined}>{i.consumedAt?'Activated':i.revokedAt?'Revoked':i.delivery}</Tag>}/>{person&&<p className="fine-print">{unitPath(w,person.unitId)}</p>}<p className="fine-print">Expires {new Date(i.expiresAt).toLocaleString()}</p>{!i.consumedAt&&!i.revokedAt&&<form onSubmit={e=>void submit(e,'invitation.revoke',{id:i.id})}><Reason/><button className="secondary" disabled={busy}>Revoke invitation</button></form>}</article>;})}
 </Glass>}
 {w.permissions.technical&&<Glass className="member-card" aria-labelledby="accounts-title"><SectionHeader id="accounts-title" title="Sign-in account controls"/><p className="member-quiet">Technical access is separate from membership status. Names, contacts, and ministry details are not added to this account list.</p>
 {data.accounts.map(a=><details className="member-disclosure" key={a.memberId}><summary>{a.username} · {a.enabled?'Enabled':'Suspended'}</summary><form onSubmit={e=>void submit(e,'account.access',{memberId:a.memberId,enabled:a.enabled?'false':'true'})}><Reason/><button disabled={busy||a.memberId===w.self.id}>{a.enabled?'Suspend sign-in access':'Enable fresh sign-in'}</button><p className="fine-print">Self-suspension is blocked. Re-enabling requires a fresh sign-in and does not change church membership status.</p></form></details>)}
 {!data.accounts.length&&<p className="member-quiet">No sign-in accounts in your view.</p>}
 </Glass>}
 </>;
}
const plural=(n:number,word:string)=>n+' '+word;
function Reason(){return <label>Reason for this change<input name="reason" minLength={5} maxLength={500} required placeholder="Document verification or the change"/></label>;}
