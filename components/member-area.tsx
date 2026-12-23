'use client';
import type {ReactNode} from 'react';
import type {Workspace} from '../lib/contracts';
import {canManage} from '../lib/member-experience';
import {signInFrom} from '../lib/sign-in-return';
import {MANAGE, MY_GROUP, PROFILE, type MemberLocation} from '../lib/home/member-area';
import {postJson} from '../lib/post-json';
import {useMemberFeed,useMemberWorkspace} from '../lib/use-member-workspace';
import AuthShell from './auth-shell';
import MemberAreaFrame from './member-area-frame';
import MemberHome from './member-home';
import MemberWorkspace from './member-workspace';
import UnassignedMember from './unassigned-member';

const returnPages: Partial<Record<MemberLocation['page'], string>> = {manage: MANAGE, people: MY_GROUP, profile: PROFILE};

export default function MemberArea({location,talkActivity,talkReportNeed,workMissionTeams}:{workMissionTeams?:boolean;location:MemberLocation;talkActivity?:ReactNode;talkReportNeed?:ReactNode}){
 const {data,error,refresh}=useMemberWorkspace();
 async function submit(path:string,input:unknown,fallback:string){
  const response=await postJson(path,input);
  const result=await response.json();
  if(!response.ok)throw new Error(result?.error??fallback);
  await refresh();
 }
 if(!data)return <AuthShell mark={false} eyebrow="Your community" title="LV Zion">
  <p role="status" className="ui-notice">{error||'Loading…'}</p>
  {error&&<><button className="ui-button ui-button-secondary" onClick={()=>void refresh().catch(()=>{})}>Try again</button>
   <a className="ui-button ui-button-block lvz-auth-action" href={signInFrom(returnPages[location.page] ?? null)}>Sign in</a></>}
 </AuthShell>;
 return <MemberAreaContent workMissionTeams={workMissionTeams} key={data.self.id} data={data} location={location} submit={submit} talkActivity={talkActivity} talkReportNeed={talkReportNeed}/>;
}

function MemberAreaContent({data,location,submit,talkActivity,talkReportNeed,workMissionTeams}:{workMissionTeams?:boolean;data:Workspace;location:MemberLocation;submit:(path:string,input:unknown,fallback:string)=>Promise<void>;talkActivity?:ReactNode;talkReportNeed?:ReactNode}){
 const [feed,setFeed,ready,failed]=useMemberFeed(data);
 const open=canManage(data);
 const canManageArea=open||feed.modules.some(m=>m.canManage);
 const hasGroup=data.self.groupId!==null||data.permissions.organization;
 const {tool}=location;
 const page=location.workspaceDefault&&!canManageArea?'week':location.page;
 const frame=<MemberAreaFrame page={page} name={data.self.name} hasGroup={hasGroup} canManage={canManageArea}/>;
 if(data.self.status==='intake'&&!data.permissions.organization&&(page==='profile'||page==='people'))
  return <UnassignedMember data={data} frame={frame}/>;
 if(page==='people'||page==='profile'||page==='manage')return <MemberWorkspace workMissionTeams={workMissionTeams} data={data} areaPage={page} requestedTool={tool}
  frame={frame} areaFeed={feed} areaFeedReady={ready} areaFeedFailed={failed}
  merge={command=>submit('/api/members/duplicates',command,'The match could not be saved.')}
    invite={input=>submit('/api/members/invitations',input,'Invitation rejected.')}
  execute={command=>submit('/api/members/command',command,'Change rejected.')}/>;
 return <MemberHome workMissionTeams={workMissionTeams} workspace={data} manageHref="/members/manage" frame={frame} areaPage={page} calendar={location.calendar} talkActivity={talkActivity} talkReportNeed={talkReportNeed}
  experience={feed} experienceReady={ready} experienceFailed={failed}
  onModuleNoticeRead={async noticeId=>{
   const response=await postJson('/api/members/experience/notices',{noticeId});
   if(!response.ok)throw new Error('Notification update failed.');
   setFeed(current=>({...current,notifications:current.notifications.map(n=>n.id===noticeId?{...n,readAt:new Date().toISOString()}:n)}));
  }}/>;
}
