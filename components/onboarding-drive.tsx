'use client';
/**
 * Manage › Match list: the onboarding drive (one app plan, Phase 0). Each name from the duty app sits next to the
 * lvz.app member record it belongs to. Group leaders, pastoral staff and member administrators confirm a match,
 * change it, or send the name to the queue; the owner adds names, leaves a name out and approves the whole list.
 * A suggestion is only a name lead: names alone never prove who someone is.
 */
import {matchListHints,type MatchHint} from '../lib/onboarding-match-hints';
import {useEffect,useMemo,useRef,useState} from 'react';
import Picker from './picker';
import {EmptyState,Glass,Row,SearchField,SectionHeader,Tag} from './ui-kit';
import {ShieldCheck,UsersRound} from './home-icons';
import {postJson} from '../lib/post-json';
import {loadBatches,namesFromPaste,parseRosterReview,readinessLines,type Drive,type MatchCommand,type MatchRow,type RosterReview} from '../lib/onboarding-drive';

type Props={drive:Drive;reload:()=>Promise<void>};
type Filter='todo'|'queue'|'done';
const stateTag=(r:MatchRow)=>r.state==='confirmed'?<Tag tone="success">Matched</Tag>:r.state==='exception'?<Tag tone="warning">In the queue</Tag>:r.state==='skipped'?<Tag>Left out</Tag>:<Tag>To check</Tag>;

export default function OnboardingDrive({drive,reload}:Props){
 const [filter,setFilter]=useState<Filter>(drive.approval?'done':drive.readiness.exceptions?'queue':'todo');
 const [search,setSearch]=useState('');const [openId,setOpenId]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [paste,setPaste]=useState('');
 const retry=useRef<{body:string;id:string}|null>(null);
 const hints=useMemo(()=>matchListHints(drive),[drive]);
 const members=useMemo(()=>new Map(drive.members.map(m=>[m.id,m])),[drive.members]);
 const locked=Boolean(drive.approval);
 const query=search.trim().toLowerCase();
 const rows=drive.rows.filter(r=>(filter==='queue'?r.state==='exception':filter==='todo'?r.state==='open':r.state==='confirmed'||r.state==='skipped')&&(!query||r.name.toLowerCase().includes(query)||(r.memberId&&members.get(r.memberId)?.name.toLowerCase().includes(query))));

 const selected=drive.owner?rows.find(r=>r.id===openId&&r.state==='confirmed'):undefined;

 /** One request id per change; tapping again after a dropped connection resends the same request. */
 async function send(command:MatchCommand,done?:string){
  const body=JSON.stringify(command);if(retry.current?.body!==body)retry.current={body,id:crypto.randomUUID()};
  setBusy(true);setMessage('');
  try{
   const r=await postJson('/api/members/drive',{...command,requestId:retry.current.id});const d=await r.json().catch(()=>({}));
   if(!r.ok){setMessage(typeof d.error==='string'?d.error:'The change could not be saved.');if(r.status===409){retry.current=null;await reload();}return false;}
   retry.current=null;if(done)setMessage(done);await reload();return d as Record<string,unknown>;
  }catch{setMessage('No connection. Tap again to retry the same change.');return false;}
  finally{setBusy(false);}
 }
 async function load(){
  const {names,skipped}=namesFromPaste(paste);if(!names.length){setMessage('Paste at least one name.');return;}
  let added=0,listed=0;
  for(const batch of loadBatches(names)){const d=await send({action:'load',names:batch});if(!d)return;added+=Number(d.added)||0;listed+=Number(d.alreadyListed)||0;}
  setPaste('');setMessage(`${added} added${listed?`, ${listed} already listed`:''}${skipped?`, ${skipped} skipped (repeated or too short)`:''}.`);
 }

 const ready=drive.readiness;
 return <div className="drive">
  {message&&<p role="status" className="ui-notice member-message">{message}</p>}
  <section aria-labelledby="drive-ready-title"><SectionHeader id="drive-ready-title" title="Readiness"/>
   <dl className="member-metrics" aria-label="Drive readiness">{readinessLines(ready).map(l=><div key={l.label}><dt>{l.label}</dt><dd>{l.value}</dd>{l.note&&<dd className="member-metric-note">{l.note}</dd>}</div>)}</dl>
  </section>

  <p className="fine-print"><a className="ui-link" href="/members/help-card">Lobby help card</a> · print it for the church lobby. The QR opens Request access.</p>

  {drive.approval&&<Glass className="member-card member-callout"><ShieldCheck size={24}/><div><strong>Approved{drive.approval.approvedBy?` by ${drive.approval.approvedBy}`:''}</strong><p>{drive.approval.rows} names, {new Date(drive.approval.approvedAt).toLocaleDateString(undefined,{month:'long',day:'numeric'})}. The list is locked.{drive.owner?' Withdraw the approval to change it.':''}</p>
   {drive.owner&&<WithdrawForm busy={busy} onSend={note=>send({action:'withdraw',note},'Approval withdrawn. The list is open again.')}/>}</div></Glass>}

  <section aria-labelledby="drive-list-title"><SectionHeader id="drive-list-title" title="Duty app names" note={drive.rows.length?`${drive.rows.length} names`:undefined}/>
   {drive.rows.length>0&&<>
    <div className="ui-segmented drive-filter" role="group" aria-label="Show">{([['todo',`To check · ${ready.open}`],['queue',`Queue · ${ready.exceptions}`],['done',`Done · ${ready.confirmed+ready.skipped}`]] as [Filter,string][]).map(([k,l])=><button type="button" key={k} aria-pressed={filter===k} onClick={()=>{setFilter(k);setOpenId(null);}}>{l}</button>)}</div>
    <SearchField label="Find a name" placeholder="Find a name" value={search} onChange={e=>setSearch(e.target.value)}/>
   </>}
   <div className="member-duo-panes">
   {rows.length?<ul className="ui-list drive-rows">{rows.map(r=>{
    const hint=hints.get(r.id);
    const candidateId=hint&&'memberId' in hint?hint.memberId:undefined;
    const m=members.get(r.memberId??candidateId??'');
    const suggestion=m&&candidateId
     ?`${hint?.kind==='initial'?'Check surname initial':hint?.kind==='tokens'?'Check name tokens':hint?.kind==='first'?'Possible match':'Suggested'}: ${m.name} · ${m.place}`
     :hint?.kind==='ambiguous'?'Several records match. Check placement and identity.'
      :hint?.kind==='used'?'Matching record is already used. Verify before sharing it.'
      :'No suggestion';
    return <li key={r.id}>
     <Row title={r.name}
      detail={r.state==='confirmed'&&m?`${m.name} · ${m.place}${m.hasLogin?'':' · no login yet'}`:r.note??(r.state==='open'?suggestion:undefined)}
      end={<>{r.sharedRecord&&<Tag tone="warning">Shares a record</Tag>}{stateTag(r)}</>} onClick={locked&&!(drive.owner&&r.state==='confirmed')?undefined:()=>setOpenId(openId===r.id?null:r.id)}/>
     {openId===r.id&&!locked&&selected?.id!==r.id&&<RowEditor key={r.version+':'+(candidateId??hint?.kind??'')} row={r} hint={hint} drive={drive} busy={busy} onSend={async c=>{if(await send(c,'Saved.'))setOpenId(null);}}/>}
    </li>;})}</ul>
    :<EmptyState icon={<UsersRound/>} title={drive.rows.length?'Nothing here':'No names yet'}>{drive.rows.length?(query?'Try another spelling.':filter==='queue'?'No names are waiting in the queue.':filter==='todo'?'Every name has been checked.':'Nothing has been decided yet.'):drive.owner?'Add duty app names to start.':'The owner adds the duty app names. They appear here to check.'}</EmptyState>}
   {selected&&<section aria-labelledby="roster-review-title">
    <RosterReviewPanel key={`${selected.id}:${selected.version}:${drive.approval?.approvedAt}:${drive.approval?.current}`} row={selected} reload={reload}/>
    {!locked&&<details>
     <summary className="ui-button ui-button-secondary">Review identity match</summary>
     <RowEditor key={`${selected.id}:${selected.version}`} row={selected} drive={drive} busy={busy} onSend={async c=>{if(await send(c,'Saved.'))setOpenId(null);}}/>
    </details>}
   </section>}
   </div>
  </section>

  {drive.owner&&!locked&&<section aria-labelledby="drive-owner-title"><SectionHeader id="drive-owner-title" title="Owner"/>
   <Glass className="member-card">
    <label className="ui-field">Add names from the duty app<textarea className="ui-input drive-paste" rows={5} value={paste} onChange={e=>setPaste(e.target.value)} placeholder="One corrected name per line"/></label>
    <button type="button" className="ui-button ui-button-secondary" disabled={busy||!paste.trim()} onClick={()=>void load()}>Add names</button>
    <p className="fine-print">Names stay in this app only. Name leads need independent verification before confirmation.</p>
    <button type="button" className="ui-button ui-button-block" disabled={busy||!ready.rows||ready.open+ready.exceptions>0} onClick={()=>void send({action:'approve'},'List approved and locked.')}>Approve the list</button>
    {ready.rows>0&&ready.open+ready.exceptions>0&&<p className="fine-print">Approve once every name is matched or left out ({ready.open+ready.exceptions} to go).</p>}
   </Glass>
  </section>}
 </div>;
}

const rosterReviewMessages:Record<RosterReview['result'],string>={
 'nothing-to-attach':'No held duties to attach for this match.',
 'different-member':'An earlier attachment points to a different member. Ask the coordinator to reconcile it.',
 'list-approval':'Finish the remaining matches and approve the list before running the attachment check.',
 'renew-approval':'Withdraw the outdated approval, review the list and approve it again.',
 'module-unavailable':'Worship Duty must be available to the approving owner before attachment.',
 'preview-passed':'Dry run passed. The coordinator can review this match for final attachment.',
 'service-unpublished':'A held service is no longer published. Review its status with the coordinator.',
 'upcoming-overlap':'Upcoming conflict. The member already serves at an overlapping service.',
 'upcoming-eligibility':'Upcoming conflict. Check the member’s duty qualifications and roster placement.',
 'upcoming-availability':'Upcoming conflict. Check the member’s availability for the service.',
 'upcoming-conflict':'Upcoming conflict. Review the member’s other duties on the service.',
 'slot-conflict':'A held duty did not pass validation. Ask the coordinator to review the affected services.',
};

function RosterReviewPanel({row,reload}:{row:MatchRow;reload:()=>Promise<void>}){
 const heading=useRef<HTMLHeadingElement>(null);
 const [review,setReview]=useState<RosterReview|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{heading.current?.focus();},[]);

 async function check(){
  setBusy(true);setError('');setReview(null);
  try{
   const response=await postJson('/api/members/drive/roster',{id:row.id,expectedVersion:row.version});
   const data=await response.json();
   if(!response.ok){
    setError(typeof data.error==='string'?data.error:'Roster review is unavailable. Try again.');
    if(response.status===409)await reload();
    return;
   }
   const result=parseRosterReview(data);
   if(result)setReview(result);
   else setError('Roster review is unavailable. Try again.');
  }catch{setError('Roster review is unavailable. Try again.');}
  finally{setBusy(false);}
 }

 return <>
  <h2 id="roster-review-title" ref={heading} tabIndex={-1}>Roster review</h2>
  <p>{row.name}</p>
  <div className="drive-actions">
   <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void check()}>{busy?'Checking…':'Check held duties'}</button>
  </div>
  <div role="status" className="fine-print">
   {busy?'Checking held duties…':error}
   {review&&<>
    <p>Held duties · {review.historical} historical · {review.upcoming} upcoming</p>
    {review.previouslyAttached>0&&<p>Previously attached · {review.previouslyAttached}</p>}
    <p>{rosterReviewMessages[review.result]}</p>
    {review.historical+review.upcoming>0&&<p>Held slots stay occupied until final attachment.</p>}
   </>}
  </div>
 </>;
}

function RowEditor({row,hint,drive,busy,onSend}:{row:MatchRow;hint?:MatchHint;drive:Drive;busy:boolean;onSend:(c:MatchCommand)=>Promise<void>}){
 const [memberId,setMemberId]=useState(row.memberId??(hint?.kind==='exact'?hint.memberId:''));const [find,setFind]=useState('');const [note,setNote]=useState('');
 const q=find.trim().toLowerCase();
 const options=drive.members.filter(m=>!q||m.name.toLowerCase().includes(q)||m.place.toLowerCase().includes(q)||m.id===memberId).map(m=>({value:m.id,label:`${m.name} · ${m.place}${m.status==='intake'?' · unassigned':''}`}));
 const v=row.version;
 return <div className="drive-editor">
  {row.state!=='confirmed'&&row.state!=='skipped'&&<>
   <SearchField label="Find a member record" placeholder="Find a member record" value={find} onChange={e=>setFind(e.target.value)}/>
   <Picker label="Member record" value={memberId} options={options} onChange={setMemberId} placeholder="Choose the member"/>
   <button type="button" className="ui-button" disabled={busy||!options.some(option=>option.value===memberId)} onClick={()=>void onSend({action:'confirm',id:row.id,expectedVersion:v,memberId})}>{hint?.kind==='exact'&&memberId===hint.memberId?'Confirm':'Match to this record'}</button>
  </>}
  <label className="ui-field">Reason<input className="ui-input" value={note} maxLength={300} onChange={e=>setNote(e.target.value)} placeholder={row.state==='open'?'Why it goes to the queue':'Why'}/></label>
  <div className="drive-actions">
   {row.state==='open'&&<button type="button" className="ui-button ui-button-secondary" disabled={busy||!note.trim()} onClick={()=>void onSend({action:'exception',id:row.id,expectedVersion:v,note})}>Not this person or not sure</button>}
   {row.state!=='open'&&<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void onSend({action:'reopen',id:row.id,expectedVersion:v})}>Start over</button>}
   {drive.owner&&row.state!=='skipped'&&<button type="button" className="ui-button ui-button-secondary" disabled={busy||!note.trim()} onClick={()=>void onSend({action:'skip',id:row.id,expectedVersion:v,note})}>Leave out</button>}
   {drive.owner&&row.state==='open'&&<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void onSend({action:'remove',id:row.id,expectedVersion:v})}>Remove</button>}
  </div>
  {row.decidedBy&&<p className="fine-print">Last decided by {row.decidedBy}{row.decidedAt?`, ${new Date(row.decidedAt).toLocaleDateString(undefined,{month:'short',day:'numeric'})}`:''}.</p>}
 </div>;
}

function WithdrawForm({busy,onSend}:{busy:boolean;onSend:(note:string)=>Promise<unknown>}){
 const [note,setNote]=useState('');
 return <div className="drive-actions"><input className="ui-input" aria-label="Why the approval is withdrawn" value={note} maxLength={300} onChange={e=>setNote(e.target.value)} placeholder="Why"/><button type="button" className="ui-button ui-button-secondary" disabled={busy||!note.trim()} onClick={()=>void onSend(note)}>Withdraw approval</button></div>;
}
