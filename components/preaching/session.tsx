'use client';
/** One session: its status, people and place, and the next step for this member or leader. */
import {Check,MapPin,UsersRound} from '../home-icons';
import {Tag} from '../ui-kit';
import {countTotal,dayLabel,nextAction,sessionDay,sessionStatus,timeRange,vegasDay,type Session} from '../../lib/preaching/contract';
import {StatusTag,type Send} from './shared';

export type Open=(kind:'change'|'place'|'result'|'reject',session:Session)=>void;

export function SessionRow({session,now,onOpen,selected}:{session:Session;now:number;onOpen:()=>void;selected?:boolean}){
 const status=sessionStatus(session,now),others=session.participants.filter(p=>!p.self||!session.mine);
 return <button type="button" className="pr-row" aria-current={selected?'true':undefined} onClick={onOpen}>
  <span className="pr-when"><strong>{dayLabel(sessionDay(session))}</strong><small>{timeRange(session.start,session.end)}</small></span>
  <span className="pr-what"><strong>{session.place?.label??'Place removed'}</strong>
   <small>{others.length?(session.mine?'With ':'')+others.map(p=>p.name).join(', '):'Partner needed'}</small>
   <span className="pr-row-tags"><StatusTag status={status}/></span></span>
 </button>;
}

export function SessionDetail({session,now,send,busy,onOpen}:{session:Session;now:number;send:Send;busy:boolean;onOpen:Open}){
 const status=sessionStatus(session,now),self=session.participants.find(p=>p.self),step=nextAction(session,now);
 const future=Date.parse(session.start)>now,open=session.phase==='published'||session.phase==='proposal';
 const canEdit=open&&future&&!session.report&&(session.leads||(session.createdBySelf&&session.mine));
 const canPlace=open&&future&&!session.report&&session.mine&&!canEdit;
 // Day-of check: on the session's day, for a partner who confirmed this version, until it ends.
 const dayOpen=session.phase==='published'&&self?.response==='accepted'&&sessionDay(session)===vegasDay(new Date(now))&&Date.parse(session.end)>now;
 const check=(answer:'coming'|'cannot')=>self&&send('day.check',{id:session.id,expected:session.version,expectedCheck:self.dayCheck?.version??0,answer});
 const respond=(response:'accepted'|'declined')=>self&&send('session.respond',{id:session.id,expected:session.version,expectedResponse:self.responseVersion,response});
 return <article className="pr-detail" aria-label="Session">
  <div className="pr-detail-head"><StatusTag status={status}/>{session.origin!=='member'&&<Tag>Planned by a leader</Tag>}</div>
  <h3>{dayLabel(sessionDay(session),'long')}</h3>
  <p className="pr-detail-time">{timeRange(session.start,session.end)}</p>
  <p className="pr-quiet">{status.detail}</p>
  <dl className="pr-facts">
   <div><dt><MapPin size={18}/><span className="ui-visually-hidden">Place</span></dt><dd>{session.place?<>{session.place.label}{(session.place.area||session.place.region)&&<small>{[session.place.area,session.place.region].filter(Boolean).join(', ')}</small>}{session.place.address&&<small>{session.place.address}</small>}</>:'Place removed'}</dd></div>
   <div><dt><UsersRound size={18}/><span className="ui-visually-hidden">People</span></dt><dd>
    <ul className="pr-people">{session.participants.map(p=><li key={p.id}><span>{p.self?'You':p.name}</span>
     {session.phase==='published'&&<small data-tone={p.response==='declined'?'danger':undefined}>{p.response==='accepted'?'Confirmed':p.response==='declined'?'Declined':p.reconfirm?'Confirming again':'Not answered yet'}</small>}
     {session.leads&&!p.self&&p.free===false&&future&&<small>Outside their availability</small>}
     {p.dayCheck&&<small data-tone={p.dayCheck.answer==='cannot'?'danger':undefined}>{p.dayCheck.answer==='coming'?'Coming today':'Cannot go today'}</small>}</li>)}</ul>
   </dd></div>
  </dl>
  {dayOpen&&self&&<div className="pr-daycheck" role="group" aria-label="Are you still going today?">
   <strong>Are you still going today?</strong>
   <div className="pr-actions"><button type="button" className="ui-button" aria-pressed={self.dayCheck?.answer==='coming'} disabled={busy} onClick={()=>void check('coming')}><Check size={18}/>Coming</button>
    <button type="button" className="ui-button ui-button-secondary" aria-pressed={self.dayCheck?.answer==='cannot'} disabled={busy} onClick={()=>void check('cannot')}>Cannot go</button></div>
   <small>Cannot go alerts your partners and leaders. The session stays scheduled.</small></div>}
  {session.changeReason&&<p className="pr-quiet">Last change: {session.changeReason}</p>}
  {session.report&&<div className="pr-report"><strong>{session.report.outcome==='completed'?'We went':'Not held'}</strong>{countTotal(session.report.counts)>0&&<span>{countTotal(session.report.counts)} {countTotal(session.report.counts)===1?'person':'people'} preached to</span>}{session.report.note&&<p>{session.report.note}</p>}
   <small>Recorded by {session.report.authorSelf?'you':session.report.author}{session.report.corrected?' · corrected':''}</small></div>}
  <div className="pr-actions">
   {step==='respond'&&<><button type="button" className="ui-button" disabled={busy} onClick={()=>void respond('accepted')}><Check size={18}/>Confirm</button>
    <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void respond('declined')}>I can't</button></>}
   {step==='report'&&<button type="button" className="ui-button" disabled={busy} onClick={()=>onOpen('result',session)}>Record result</button>}
   {session.report&&session.mine&&self?.response==='accepted'&&<button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>onOpen('result',session)}>Correct result</button>}
   {self?.response==='accepted'&&!session.createdBySelf&&future&&session.phase==='published'&&!session.report&&<button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>{if(window.confirm('Tell your partners you can no longer go?'))void respond('declined');}}>I can no longer go</button>}
   {self?.response==='declined'&&future&&session.phase==='published'&&<button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>void respond('accepted')}>I can go after all</button>}
   {session.leads&&session.phase==='proposal'&&future&&<button type="button" className="ui-button" disabled={busy} onClick={()=>void send('session.publish',{id:session.id,expected:session.version})}>Publish</button>}
   {session.leads&&session.phase==='published'&&!session.reviewed&&future&&<button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={()=>void send('session.review',{id:session.id,expected:session.version})}>Looks good</button>}
   {canEdit&&<button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>onOpen('change',session)}>Change</button>}
   {canPlace&&<button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>onOpen('place',session)}>Change place</button>}
   {session.leads&&open&&future&&!session.report&&<button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>onOpen('reject',session)}>Do not approve</button>}
   {canEdit&&<button type="button" className="ui-button ui-button-quiet" disabled={busy} onClick={()=>{if(window.confirm('Cancel this session? Partners are told.'))void send('session.cancel',{id:session.id,expected:session.version});}}>Cancel session</button>}
  </div>
 </article>;
}
