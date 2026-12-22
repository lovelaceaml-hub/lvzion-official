'use client';
import {useState} from 'react';
import AuthShell from '../../components/auth-shell';
import OnboardingPicker from '../../components/onboarding-picker';
import UnassignedMember from '../../components/unassigned-member';
import MemberHome from '../../components/member-home';
import {SAMPLE_HOME} from '../../lib/demo-home';
import MemberWorkspace from '../../components/member-workspace';
import {unassignedPreview,enrollmentLeaderPreview,applyEnrollmentPreview,fictionalEnrollment} from '../../lib/enrollment-demo';
export default function EnrollmentPreview(){const [leader,setLeader]=useState(false),[w,setW]=useState(enrollmentLeaderPreview);const person=w.managedMembers.find(m=>m.id===fictionalEnrollment.id);const own=unassignedPreview();
 return <>
 <div className="demo-selector"><OnboardingPicker label="Fictional signup lifecycle" value={leader?'leader':'member'} onChange={value=>setLeader(value==='leader')}
  options={[{value:'member',label:'New member: Unassigned'},{value:'leader',label:'Authorized membership leader'}]}/>
 <button type="button" onClick={()=>setW(enrollmentLeaderPreview())}>Reset fictional signup</button><p><a href="/sign-up">View signup form</a></p></div>
 {leader?<MemberWorkspace data={w} demo execute={async c=>{const result=applyEnrollmentPreview(w,c);setW(result);}}/>:person?.status==='active'?<MemberHome manageHref="/enrollment-preview" workspace={{...own,self:{...person,groupId:person.groupId??null,unitId:person.unitId??null},groups:w.groups.filter(g=>g.id===person.groupId),units:w.units.filter(u=>u.parentId===person.groupId),directory:[person],enrollment:{state:'assigned',placementHistory:[]}}} sample={SAMPLE_HOME}/>:person?.status==='inactive'?<AuthShell title="Signup declined"><p>This fictional account cannot open member apps. The leader’s decision stays in history.</p></AuthShell>:<UnassignedMember data={own} demo/>}
 </>;}
