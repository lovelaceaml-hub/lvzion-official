'use client';
import {useState} from 'react';
import type {Workspace} from '../lib/contracts';
import {groupPath,unitPath} from '../lib/organization';
import {MemberFormPicker} from './placement-picker';
export default function LeadershipForm({data:w,busy,onSubmit}:{data:Workspace;busy:boolean;onSubmit:(e:React.FormEvent<HTMLFormElement>)=>void}){
 const [memberId,setMemberId]=useState(''),[role,setRole]=useState('unit_leader'),[scope,setScope]=useState({member:'',unit:'',group:''});
 const members=w.managedMembers.filter(p=>p.id!==w.self.id&&p.status==='active');
 const member=members.find(m=>m.id===memberId);
 // Leadership is independent of the member's own placement: any active unit or group may be chosen.
 // The member's own unit and group are only the starting choice.
 const chosen=scope.member===memberId?scope:{member:memberId,unit:member?.unitId??'',group:member?.groupId??''};
 const unit=w.units.find(u=>u.id===chosen.unit),group=w.groups.find(g=>g.id===chosen.group);
 return <form onSubmit={onSubmit}>
 <MemberFormPicker label="Member" name="memberId" required disabled={busy} value={member?.id??''}
  options={[{value:'',label:'Choose an active member'},...members.map(p=>({value:p.id,label:p.name}))]} onChange={setMemberId}/>
 <MemberFormPicker label="Role" name="role" disabled={busy} value={role} onChange={setRole}
  options={[{value:'unit_leader',label:'Unit leader'},{value:'group_leader',label:'Group leader'},
   {value:'pastoral_staff',label:'Pastoral staff'},{value:'member_administrator',label:'Member administrator'}]}/>
 {role==='unit_leader'&&<MemberFormPicker label="Unit scope" name="unitId" required disabled={busy} value={unit?.id??''}
  options={[{value:'',label:'Choose the unit they lead'},...w.units.map(u=>({value:u.id,label:unitPath(w,u.id)}))]}
  onChange={unitId=>setScope({...chosen,unit:unitId})}/>}
 {role==='group_leader'&&<MemberFormPicker label="Group scope" name="groupId" required disabled={busy} value={group?.id??''}
  options={[{value:'',label:'Choose the group they lead'},...w.groups.map(g=>({value:g.id,label:groupPath(w,g.id)}))]}
  onChange={groupId=>setScope({...chosen,group:groupId})}/>}
 {!members.length&&<p>Verify and place a member before appointing them.</p>}
 <label>Reason for this change<input name="reason" required minLength={5} maxLength={500}/></label><button disabled={busy||!members.length}>{busy?'Saving…':'Record appointment'}</button>
 <p className="fine-print">Leaders can serve outside their own placement. Appointments stay active until an authorized person ends them.</p></form>;
}
