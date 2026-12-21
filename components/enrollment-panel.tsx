'use client';
import {useRef,useState} from 'react';
import type {Command,Workspace} from '../lib/contracts';
import OnboardingPicker from './onboarding-picker';
import {groupPath,placementChoice,unitPath} from '../lib/organization';
import {EmptyState,IconBox,Row,SectionHeader,initialsOf} from './ui-kit';
import {UsersRound} from './home-icons';
/** Atlas organization-placement: a member summary card, then the placement fields and one primary action. */
export default function EnrollmentPanel({data:w,execute,demo=false}:{data:Workspace;execute:(c:Command)=>Promise<void>;demo?:boolean}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const retry=useRef<{body:string;id:string}|null>(null);
 async function submit(e:React.FormEvent<HTMLFormElement>,action:'enrollment.assign'|'enrollment.reject',memberId:string){
  e.preventDefault();const payload={...Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>,memberId};
  const body=JSON.stringify({action,payload});if(retry.current?.body!==body)retry.current={body,id:crypto.randomUUID()};
  setBusy(true);setMessage('');try{await execute({action,payload,requestId:retry.current.id});retry.current=null;setMessage(demo?'Fictional decision recorded.':action==='enrollment.assign'?'Member verified and assigned.':'Signup declined. History retained.');}catch(e){setMessage(e instanceof Error?e.message:'Change unavailable. Retry the unchanged form.');}finally{setBusy(false);}
 }
 if(!w.permissions.organization)return null;
 const waiting=w.unassignedMembers??[];
 return <section className="member-card member-enrollment" aria-labelledby="enrollment-title"><SectionHeader id="enrollment-title" title="Unassigned members" note={waiting.length?waiting.length+' waiting':undefined}/>
  {message&&<p role="status" className="ui-notice member-message">{message}</p>}
 {waiting.map(m=><article className="member-enrollee" key={m.id} aria-label={m.name}>
  <div className="ui-glass ui-glass-tight"><Row lead={<IconBox>{initialsOf(m.name)}</IconBox>} title={m.name} detail={m.email??undefined}/>
   {m.firstName&&m.lastName&&<dl className="ui-pairs"><dt>First name</dt><dd>{m.firstName}</dd><dt>Last name</dt><dd>{m.lastName}</dd></dl>}</div>
  <form className="ui-glass" onSubmit={e=>void submit(e,'enrollment.assign',m.id)}>
   <EnrollmentPlacement data={w}/>
   <OnboardingPicker label="Membership and identity verified" name="verified" defaultFirst required
    options={[{value:'no',label:'Not yet verified'},{value:'yes',label:'I independently verified membership and identity'}]}/>
   <label>Verification and placement reason<input name="reason" required minLength={5} maxLength={500} /></label><button className="member-primary" disabled={busy||!(w.units.some(u=>u.canManage)||w.groups.some(g=>g.canManage))}>Verify and assign member</button>
   <p className="fine-print">Verify membership and check for an existing record before assigning. Email confirmation only verifies the address.</p>
  </form>
  <details className="member-disclosure ui-glass ui-glass-tight"><summary>Decline this signup</summary><p className="member-quiet">Decline an unverified or duplicate signup. This keeps existing records and the decision history.</p><form onSubmit={e=>void submit(e,'enrollment.reject',m.id)}><label>Reason for declining<input name="reason" required minLength={5} maxLength={500}/></label><button className="secondary" disabled={busy}>Decline signup</button></form></details>
 </article>)}
 {!waiting.length&&<div className="ui-glass ui-glass-tight"><EmptyState icon={<UsersRound/>} title="No members are waiting for initial placement.">New signups appear here after they confirm their email.</EmptyState></div>}
 </section>;
}


/** The enrollment form uses the same placement choices as member management. */
function EnrollmentPlacement({data}:{data:Workspace}){
 const [choice,setChoice]=useState({categoryId:'',groupId:'',unitId:''});
 const {category,groups,group,units,unit,groupOnly}=placementChoice(data,choice,true);
 const options=(items:{id:string;name:string}[])=>items.map(item=>({value:item.id,label:item.name}));
 return <fieldset className="placement-picker">
  <legend>Choose placement</legend>
  <OnboardingPicker label="Age category" value={category?.id??''} options={options(data.categories)} required
   placeholder="Choose age category" onChange={categoryId=>setChoice({categoryId,groupId:'',unitId:''})}/>
  <OnboardingPicker label="Group" name="groupId" value={group?.id??''} options={options(groups)} required disabled={!category}
   placeholder="Choose group" onChange={groupId=>setChoice({...choice,groupId,unitId:''})}/>
  {category&&!groups.length&&<p className="fine-print">This age category has no groups yet.</p>}
  <OnboardingPicker label={groupOnly?'Unit (optional)':'Unit'} name={unit?'unitId':undefined} value={unit?.id??''}
   options={groupOnly?[{value:'',label:'No unit (group only)'},...options(units)]:options(units)}
   required={!!group&&!groupOnly} disabled={!group} placeholder="Choose unit"
   onChange={unitId=>setChoice({...choice,unitId})}/>
  {group&&!units.length&&!groupOnly&&<p className="fine-print">No available units in this group. Choose another group or ask an authorized administrator to add a unit.</p>}
  <p className="placement-path" aria-live="polite">{unit?unitPath(data,unit.id):group&&groupOnly?groupPath(data,group.id)+' / No unit':'No group selected.'}</p>
 </fieldset>;
}
