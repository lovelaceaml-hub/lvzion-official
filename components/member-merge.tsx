'use client';
/**
 * Manage › Duplicates: the roster check and duplicate merge (one app plan, Phase 0: ac-p03, ac-p05).
 * Pairs of records that share a name, a private email or a phone number. Pastoral staff, member administrators and
 * the owner choose which record to keep and merge the other into it, with a reason; every merge can be undone.
 * A match is only a hint: names alone never prove who someone is.
 */
import {useRef,useState} from 'react';
import {EmptyState,Row,SectionHeader,Tag} from './ui-kit';
import {UsersRound} from './home-icons';
import {postJson} from '../lib/post-json';
import {needsCheck,reasonText,rosterLines,suggestedKeep,type DuplicatePair,type MergeCommand,type MergeEntry,type PairMember,type RosterCheck} from '../lib/member-merge';

type Props={check:RosterCheck;reload:()=>Promise<void>};
const pairKey=(p:DuplicatePair)=>p.a.id+':'+p.b.id;
const who=(m:PairMember)=>`${m.place}${m.status==='intake'?' · new signup':''}${m.hasLogin?' · has a login':' · no login'}`;

export default function MemberMerge({check,reload}:Props){
 const [openKey,setOpenKey]=useState<string|null>(null);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [check2,setCheck2]=useState<MergeCommand|null>(null);
 const retry=useRef<{body:string;id:string}|null>(null);
 /** One request id per change; tapping again after a dropped connection resends the same request. */
 async function send(command:MergeCommand,done:string){
  const body=JSON.stringify(command);if(retry.current?.body!==body)retry.current={body,id:crypto.randomUUID()};
  setBusy(true);setMessage('');setCheck2(null);
  try{
   const r=await postJson('/api/members/duplicates',{...command,requestId:retry.current.id});const d=await r.json().catch(()=>({}));
   if(!r.ok&&command.action==='merge'&&!command.checked&&needsCheck(String(d.error)))setCheck2({...command,checked:true});
   if(!r.ok){setMessage(typeof d.error==='string'?d.error:'The change could not be saved.');return false;}
   retry.current=null;setMessage(done);setOpenKey(null);await reload();return true;
  }catch{setMessage('No connection. Tap again to retry the same change.');return false;}
  finally{setBusy(false);}
 }
 const live=check.merges.filter(g=>!g.undoneAt),past=check.merges.filter(g=>g.undoneAt);
 return <div className="drive merge">
  {message&&<p role="status" className="ui-notice member-message">{message}</p>}
  {check2&&<button type="button" className="ui-button ui-button-block" disabled={busy} onClick={()=>void send(check2,'Merged. You can undo it below.')}>I checked in person. Merge</button>}
  <section aria-labelledby="roster-title"><SectionHeader id="roster-title" title="Roster check"/>
   <dl className="member-metrics" aria-label="Roster check">{rosterLines(check.counts).map(l=><div key={l.label}><dt>{l.label}</dt><dd>{l.value}</dd>{l.note&&<dd className="member-metric-note">{l.note}</dd>}</div>)}</dl>
  </section>

  <section aria-labelledby="pairs-title"><SectionHeader id="pairs-title" title="Possible duplicates" note={check.pairs.length?`${check.pairs.length} ${check.pairs.length===1?'pair':'pairs'}`:undefined}/>
   {check.pairs.length?<ul className="ui-list drive-rows">{check.pairs.map(p=>{const k=pairKey(p);
    return <li key={k}>
     <Row title={p.a.name===p.b.name?p.a.name:`${p.a.name} and ${p.b.name}`} detail={reasonText(p.reasons)}
      end={p.a.hasLogin&&p.b.hasLogin?<Tag tone="warning">Two logins</Tag>:undefined} onClick={()=>setOpenKey(openKey===k?null:k)}/>
     {openKey===k&&<PairEditor pair={p} busy={busy} onSend={c=>send(c,'Merged. You can undo it below.')}/>}
    </li>;})}</ul>
   :<EmptyState icon={<UsersRound/>} title="No duplicates found">No matching names, emails or phone numbers.</EmptyState>}
  </section>

  {live.length>0&&<section aria-labelledby="merged-title"><SectionHeader id="merged-title" title="Merged"/>
   <ul className="ui-list drive-rows">{live.map(g=><li key={g.id}><MergedRow entry={g} busy={busy} onUndo={reason=>send({action:'undo',mergeId:g.id,reason},'Merge undone. Both records are back.')}/></li>)}</ul>
  </section>}
  {past.length>0&&<section aria-labelledby="undone-title"><SectionHeader id="undone-title" title="Undone"/>
   <ul className="ui-list drive-rows">{past.map(g=><li key={g.id}><Row title={`${g.merged.name} into ${g.kept.name}`} detail={`Undone ${new Date(g.undoneAt!).toLocaleDateString(undefined,{month:'short',day:'numeric'})}`} end={<Tag>Undone</Tag>}/></li>)}</ul>
  </section>}
  <p className="fine-print">A merge moves the login, contacts (when the kept record has none) and match list rows, and makes the other record inactive. History stays. Records that already have their own bookings, duties or other entries are not merged here.</p>
 </div>;
}

function PairEditor({pair,busy,onSend}:{pair:DuplicatePair;busy:boolean;onSend:(c:MergeCommand)=>Promise<boolean>}){
 const [keep,setKeep]=useState(suggestedKeep(pair));const [reason,setReason]=useState('');
 const kept=keep===pair.a.id?pair.a:pair.b,away=keep===pair.a.id?pair.b:pair.a;
 return <div className="drive-editor">
  <fieldset className="merge-choice"><legend>Record to keep</legend>
   {[pair.a,pair.b].map(m=><label key={m.id} className="merge-option"><input type="radio" name={`keep-${pair.a.id}`} value={m.id} checked={keep===m.id} disabled={busy} onChange={()=>setKeep(m.id)}/><span><strong>{m.name}</strong><small>{who(m)}</small></span></label>)}
  </fieldset>
  <p className="fine-print">Matching names alone do not verify identity.</p>
  <label className="ui-field">How do you know it is the same person?<input className="ui-input" value={reason} maxLength={300} disabled={busy} onChange={e=>setReason(e.target.value)} placeholder="For example: confirmed with them at church"/></label>
  <p className="fine-print">{away.name} will become inactive{away.hasLogin?' and its login will move to the kept record':''}. You can undo this.</p>
  <button type="button" className="ui-button" disabled={busy||reason.trim().length<5} onClick={()=>void onSend({action:'merge',keepId:kept.id,mergeId:away.id,reason})}>{busy?'Merging…':`Merge into ${kept.name}`}</button>
 </div>;
}

function MergedRow({entry,busy,onUndo}:{entry:MergeEntry;busy:boolean;onUndo:(reason:string)=>Promise<boolean>}){
 const [open,setOpen]=useState(false);const [reason,setReason]=useState('');
 return <>
  <Row title={`${entry.merged.name} into ${entry.kept.name}`} detail={`${entry.reason}${entry.mergedBy?` · ${entry.mergedBy}`:''}, ${new Date(entry.mergedAt).toLocaleDateString(undefined,{month:'short',day:'numeric'})}`}
   end={<Tag tone="success">Merged</Tag>} onClick={()=>setOpen(!open)}/>
  {open&&<div className="drive-editor drive-actions">
   <label className="ui-field">Why the merge is undone<input className="ui-input" value={reason} maxLength={300} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>
   <button type="button" className="ui-button ui-button-secondary" disabled={busy||reason.trim().length<5} onClick={()=>void onUndo(reason)}>Undo merge</button>
  </div>}
 </>;
}
