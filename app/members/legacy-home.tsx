'use client';
import type {ReactNode} from 'react';
import UnassignedMember from '../../components/unassigned-member';
import MemberHome from '../../components/member-home';
import type{Workspace}from'../../lib/contracts';
import AuthShell from '../../components/auth-shell';
import {postJson} from '../../lib/post-json';
import {useMemberFeed,useMemberWorkspace} from '../../lib/use-member-workspace';

export default function Members({talkReportNeed,openWeek,workMissionTeams}:{workMissionTeams?:boolean;talkReportNeed?:ReactNode;openWeek?:boolean}){
 const {data,error}=useMemberWorkspace();
 if(!data)return <AuthShell mark={false} title={openWeek?"My Week":"Home"}>
  <p role="status" className="ui-notice">{error||'Loading…'}</p>
  {error&&<a className="ui-button ui-button-block lvz-auth-action" href="/sign-in">Sign in</a>}
 </AuthShell>;
 if(data.self.status==='intake'&&!data.permissions.organization)return <UnassignedMember data={data}/>;
 return <HomeWithFeed workMissionTeams={workMissionTeams} key={data.self.id} data={data} talkReportNeed={talkReportNeed} openWeek={openWeek}/>;
}

function HomeWithFeed({data,talkReportNeed,openWeek,workMissionTeams}:{workMissionTeams?:boolean;data:Workspace;talkReportNeed?:ReactNode;openWeek?:boolean}){
 const [experience,setExperience,experienceReady,experienceFailed]=useMemberFeed(data);
 return <MemberHome workMissionTeams={workMissionTeams} workspace={data} manageHref="/members/manage" experience={experience} experienceReady={experienceReady} experienceFailed={experienceFailed} talkReportNeed={talkReportNeed} openWeek={openWeek}
 onModuleNoticeRead={async noticeId=>{
  const response=await postJson('/api/members/experience/notices',{noticeId});
  if(!response.ok)throw new Error('Notification update failed.');
  setExperience(current=>({...current,notifications:current.notifications.map(n=>n.id===noticeId?{...n,readAt:new Date().toISOString()}:n)}));
 }}/>;

}
