'use client';
/**
 * Manage › Match list: the onboarding drive (one app plan, Phase 0). Each name from the duty app sits next to the
 * lvz.app member record it belongs to. Group leaders, pastoral staff and member administrators confirm a match,
 * change it, or send the name to the queue; the owner adds names, leaves a name out and approves the whole list.
 * A suggestion is only a same-name hint: names alone never prove who someone is.
 */
import {useMemo,useRef,useState} from 'react';
import Picker from './picker';
import {EmptyState,Glass,IconBox,Row,SearchField,SectionHeader,StatGrid,StatTile,Tag,initialsOf} from './ui-kit';
import {ShieldCheck,UsersRound} from './home-icons';
import {postJson} from '../lib/post-json';
import {loadBatches,namesFromPaste,readinessLines,type Drive,type MatchCommand,type MatchRow} from '../lib/onboarding-drive';

type Props={drive:Drive;reload:()=>Promise<void>};
type Filter='todo'|'queue'|'done';
const stateTag=(r:MatchRow)=>r.state==='confirmed'?<Tag tone="success">Matched</Tag>:r.state==='exception'?<Tag tone="warning">In the queue</Tag>:r.state==='skipped'?<Tag>Left out</Tag>:<Tag>To check</Tag>;

export default function OnboardingDrive({drive,reload}:Props){
 const [filter,setFilter]=useState<Filter>(drive.readiness.exceptions?'queue':'todo');
 const [search,setSearch]=useState('');const [openId,setOpenId]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [paste,setPaste]=useState('');
 const retry=useRef<{body:string;id:string}|null>(null);
 const members=useMemo(()=>new Map(drive.members.map(m=>[m.id,m])),[drive.members]);
 const locked=Boolean(drive.approval);
 const query=search.trim().toLowerCase();
 const rows=drive.rows.filter(r=>(filter==='queue'?r.state==='exception':filter==='todo'?r.state==='open':r.state==='confirmed'||r.state==='skipped')&&(!query||r.name.toLowerCase().includes(query)||(r.memberId&&members.get(r.memberId)?.name.toLowerCase().includes(query))));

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
   <StatGrid label="Drive readiness">{readinessLines(ready).map(l=><StatTile key={l.label} label={l.label} value={l.value} note={l.note}/>)}</StatGrid>
  </section>

  <p className="fine-print"><a className="ui-link" href="/members/help-card">Lobby help card with the sign-in QR</a> · print it for the church lobby. The QR opens Request access, so nobody gets a second record.</p>

  {drive.approval&&<Glass className="member-card member-callout"><ShieldCheck size={24}/><div><strong>Approved{drive.approval.approvedBy?` by ${drive.approval.approvedBy}`:''}</strong><p>{drive.approval.rows} names, {new Date(drive.approval.approvedAt).toLocaleDateString(undefined,{month:'long',day:'numeric'})}. The list is locked.{drive.owner?' Withdraw the approval to change it.':''}</p>
   {drive.owner&&<WithdrawForm busy={busy} onSend={note=>send({action:'withdraw',note},'Approval withdrawn. The list is open again.')}/>}</div></Glass>}

  <section aria-labelledby="drive-list-title"><SectionHeader id="drive-list-title" title="Duty app names" note={drive.rows.length?`${drive.rows.length} names`:undefined}/>
   {drive.rows.length>0&&<>
    <div className="ui-segmented drive-filter" role="group" aria-label="Show">{([['todo',`To check · ${ready.open}`],['queue',`Queue · ${ready.exceptions}`],['done',`Done · ${ready.confirmed+ready.skipped}`]] as [Filter,string][]).map(([k,l])=><button type="button" key={k} aria-pressed={filter===k} onClick={()=>{setFilter(k);setOpenId(null);}}>{l}</button>)}</div>
    <SearchField label="Find a name" placeholder="Find a name" value={search} onChange={e=>setSearch(e.target.value)}/>
   </>}
   {rows.length?<ul className="ui-list drive-rows">{rows.map(r=>{const m=r.memberId?members.get(r.memberId):r.suggestedId?members.get(r.suggestedId):undefined;
    return <li key={r.id}>
     <Row lead={<IconBox>{initialsOf(r.name)}</IconBox>} title={r.name}
      detail={r.state==='confirmed'&&m?`${m.name} · ${m.place}${m.hasLogin?'':' · no login yet'}`:r.state==='open'&&m?`Suggested: ${m.name} · ${m.place}`:r.note??(r.state==='open'?'No suggestion':undefined)}
      end={<>{r.sharedRecord&&<Tag tone="warning">Shares a record</Tag>}{stateTag(r)}</>} onClick={locked?undefined:()=>setOpenId(openId===r.id?null:r.id)}/>
     {openId===r.id&&!locked&&<RowEditor row={r} drive={drive} busy={busy} onSend={async c=>{if(await send(c,'Saved.'))setOpenId(null);}}/>}
    </li>;})}</ul>
    :<EmptyState icon={<UsersRound/>} title={drive.rows.length?'Nothing here':'No names yet'}>{drive.rows.length?(query?'Try another spelling.':filter==='queue'?'No names are waiting in the queue.':filter==='todo'?'Every name has been checked.':'Nothing has been decided yet.'):drive.owner?'Add the duty app names below to start.':'The owner adds the duty app names. They appear here to check.'}</EmptyState>}
  </section>

  {drive.owner&&!locked&&<section aria-labelledby="drive-owner-title"><SectionHeader id="drive-owner-title" title="Owner"/>
   <Glass className="member-card">
    <label className="ui-field">Add names from the duty app<textarea className="ui-input drive-paste" rows={5} value={paste} onChange={e=>setPaste(e.target.value)} placeholder="One name per line, already corrected with the duty app's name fixes"/></label>
    <button type="button" className="ui-button ui-button-secondary" disabled={busy||!paste.trim()} onClick={()=>void load()}>Add names</button>
    <p className="fine-print">Names stay in this app only. A name that exactly matches one member record is suggested, never confirmed by itself.</p>
    <button type="button" className="ui-button ui-button-block" disabled={busy||!ready.rows||ready.open+ready.exceptions>0} onClick={()=>void send({action:'approve'},'List approved and locked.')}>Approve the list</button>
    {ready.rows>0&&ready.open+ready.exceptions>0&&<p className="fine-print">Approve once every name is matched or left out ({ready.open+ready.exceptions} to go).</p>}
   </Glass>
  </section>}
 </div>;
}

function RowEditor({row,drive,busy,onSend}:{row:MatchRow;drive:Drive;busy:boolean;onSend:(c:MatchCommand)=>Promise<void>}){
 const [memberId,setMemberId]=useState(row.memberId??row.suggestedId??'');const [find,setFind]=useState('');const [note,setNote]=useState('');
 const q=find.trim().toLowerCase();
 const options=drive.members.filter(m=>!q||m.name.toLowerCase().includes(q)||m.id===memberId).map(m=>({value:m.id,label:`${m.name} · ${m.place}${m.status==='intake'?' · unassigned':''}`}));
 const v=row.version;
 return <div className="drive-editor ui-glass">
  {row.state!=='confirmed'&&row.state!=='skipped'&&<>
   <SearchField label="Find a member record" placeholder="Find a member record" value={find} onChange={e=>setFind(e.target.value)}/>
   <Picker label="Member record" value={memberId} options={options} onChange={setMemberId} placeholder="Choose the member"/>
   <button type="button" className="ui-button" disabled={busy||!memberId} onClick={()=>void onSend({action:'confirm',id:row.id,expectedVersion:v,memberId})}>{row.suggestedId&&memberId===row.suggestedId?'Confirm':'Match to this record'}</button>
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
