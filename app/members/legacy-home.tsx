'use client';
import type {ReactNode} from 'react';
import UnassignedMember from '../../components/unassigned-member';
import MemberHome from '../../components/member-home';
import type{Workspace}from'../../lib/contracts';
import AuthShell from '../../components/auth-shell';
import {postJson} from '../../lib/post-json';
import {useMemberFeed,useMemberWorkspace} from '../../lib/use-member-workspace';

export default function Members({talkReportNeed}:{talkReportNeed?:ReactNode}){
 const {data,error}=useMemberWorkspace();
 if(!data)return <AuthShell mark={false} eyebrow="Your community" title="My Week">
  <p role="status" className="ui-notice">{error||'Loading your authorized member space…'}</p>
  {error&&<a className="ui-button ui-button-block lvz-auth-action" href="/sign-in">Sign in</a>}
 </AuthShell>;
 if(data.self.status==='intake'&&!data.permissions.organization)return <UnassignedMember data={data}/>;
 return <HomeWithFeed key={data.self.id} data={data} talkReportNeed={talkReportNeed}/>;
}

function HomeWithFeed({data,talkReportNeed}:{data:Workspace;talkReportNeed?:ReactNode}){
 const [experience,setExperience,experienceReady,experienceFailed]=useMemberFeed(data);
 return <MemberHome workspace={data} manageHref="/members/manage" experience={experience} experienceReady={experienceReady} experienceFailed={experienceFailed} talkReportNeed={talkReportNeed}
 onModuleNoticeRead={async noticeId=>{
  const response=await postJson('/api/members/experience/notices',{noticeId});
  if(!response.ok)throw new Error('Notification update failed.');
  setExperience(current=>({...current,notifications:current.notifications.map(n=>n.id===noticeId?{...n,readAt:new Date().toISOString()}:n)}));
 }}/>;

}
