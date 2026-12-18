'use client';
/**
 * Our Group, Gospel roles section (Our Group managers only): Publisher and Overseer grants that came from
 * Groups & Gospel Planning in the group merge. Being a manager does not open any plan, follow-up or request.
 * Scheduler and meeting places moved to the Preaching module.
 */
import {useState} from 'react';
import Picker from '../picker';
import type {Capability,Workspace} from '../../lib/gospel-planning/contract';
import {CardAction,Empty,Section,Sheet,useConfirm} from './kit';
import type {LeaderSend} from './gospel-plan';

const roleLabel:Record<Capability,string>={publish:'Publisher',oversee:'Overseer'};
const roleHelp:Record<Capability,string>={
 publish:'A current group leader who may publish the group plan.',
 oversee:'Answers Requests for Overseer sent from one group.'};

export default function GospelRoles({data,error,send,busy}:{data:Workspace|null;error:string|null;send:LeaderSend;busy:boolean}){
 const confirm=useConfirm();
 const [adding,setAdding]=useState(false);
 const [memberId,setMemberId]=useState(''),[capability,setCapability]=useState<Capability>('publish'),[groupId,setGroupId]=useState('');
 if(!data)return error?<Empty title={error}/>:<p className="gg-loading-status" role="status">Opening Gospel roles…</p>;
 const m=data.manage;
 if(!m)return <Empty title="Only Our Group managers assign Gospel roles."/>;
 const member=m.members.find(x=>x.id===memberId);
 return <div className="gg-stack">
  <Section title="Gospel roles" note="Leadership comes from member appointments. These roles add Gospel plan authority on top. Managing does not open any plan, follow-up or request."
   action={<CardAction onClick={()=>{setMemberId('');setCapability('publish');setGroupId('');setAdding(true);}}>Assign role</CardAction>}>
   {m.grants.length?<ul className="gg-rows">{m.grants.map(g=><li key={g.id}><div className="gg-row">
    <strong>{g.member} · {roleLabel[g.capability]}</strong>
    <span className="gg-row-meta">{g.group??'Their own group'}{g.effective?'':' · not active now, check placement or appointment'}</span>
    <button type="button" className="ui-button ui-button-quiet gg-row-end" disabled={busy}
     onClick={()=>confirm({title:'End this role?',message:'End '+roleLabel[g.capability]+' for '+g.member+'.',action:'End role',run:()=>{void send('capability.end',{id:g.id});}})}>End</button>
   </div></li>)}</ul>:<Empty title="No Gospel roles yet."/>}
  </Section>
  <Sheet open={adding} title="Assign a Gospel role" onClose={()=>setAdding(false)}>
   <form className="gg-form" onSubmit={async e=>{e.preventDefault();
    const payload:Record<string,unknown>={memberId,capability};
    if(groupId&&(capability==='oversee'||groupId!==member?.groupId))payload.groupId=groupId;
    if(await send('capability.grant',payload))setAdding(false);}}>
    <Picker label="Member" value={memberId} placeholder="Choose a member" onChange={v=>{setMemberId(v);setGroupId('');}}
     options={m.members.map(x=>({value:x.id,label:x.name+(x.group?' · '+x.group:' · not placed')+(x.groupLeader?' · group leader':'')}))}/>
    <Picker label="Role" value={capability} onChange={v=>{setCapability(v as Capability);setGroupId('');}}
     options={(['publish','oversee'] as const).map(c=>({value:c,label:roleLabel[c]}))}/>
    <p className="gg-fine">{roleHelp[capability]}</p>
    {capability==='publish'&&member?.groupId&&<Picker label="Group" value={groupId} onChange={setGroupId}
     options={[{value:'',label:'Their own group ('+member.group+')'},...m.groups.filter(g=>g.id!==member.groupId).map(g=>({value:g.id,label:g.category+' · '+g.name+' (a group they lead)'}))]}/>}
    {capability==='oversee'&&<Picker label="Group they oversee" value={groupId} placeholder="Choose a group" onChange={setGroupId}
     options={m.groups.map(g=>({value:g.id,label:g.category+' · '+g.name}))}/>}
    {capability==='publish'&&member&&!member.groupLeader&&<p className="ui-notice" data-tone="warning">Publisher needs a current group leader appointment.</p>}
    <button className="ui-button ui-button-block" disabled={busy||!memberId||(capability==='oversee'&&!groupId)}>Assign role</button>
   </form>
  </Sheet>
 </div>;
}
