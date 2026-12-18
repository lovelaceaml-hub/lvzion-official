'use client';
import UnassignedMember from '../../components/unassigned-member';
import MemberHome from '../../components/member-home';
import type{Workspace}from'../../lib/contracts';
import AuthShell from '../../components/auth-shell';
import {postJson} from '../../lib/post-json';
import {useMemberFeed,useMemberWorkspace} from '../../lib/use-member-workspace';

export default function Members(){
 const {data,error}=useMemberWorkspace();
 if(!data)return <AuthShell mark={false} eyebrow="Your community" title="My Week">
  <p role="status" className="ui-notice">{error||'Loading your authorized member space…'}</p>
  {error&&<a className="ui-button ui-button-block lvz-auth-action" href="/sign-in">Sign in</a>}
 </AuthShell>;
 if(data.self.status==='intake'&&!data.permissions.organization)return <UnassignedMember data={data}/>;
 return <HomeWithFeed key={data.self.id} data={data}/>;
}

function HomeWithFeed({data}:{data:Workspace}){
 const [experience,setExperience,experienceReady]=useMemberFeed(data);
 return <MemberHome workspace={data} manageHref="/members/manage" experience={experience} experienceReady={experienceReady}
 onFavoriteUpdate={async(moduleIds,expectedVersion)=>{
  const response=await postJson('/api/members/experience/favorites',{moduleIds,expectedVersion});
  if(!response.ok)throw new Error('Favorites could not be updated.');
  const result=await response.json();
  setExperience(current=>({...current,favorites:result.favorites,favoriteVersion:result.favoriteVersion}));
  return result;
 }}
 onModuleNoticeRead={async noticeId=>{
  const response=await postJson('/api/members/experience/notices',{noticeId});
  if(!response.ok)throw new Error('Notification update failed.');
  setExperience(current=>({...current,notifications:current.notifications.map(n=>n.id===noticeId?{...n,readAt:new Date().toISOString()}:n)}));
 }}/>;

}
