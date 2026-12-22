import {notFound,redirect} from 'next/navigation';
import {requireMember} from '../../../lib/server/supabase';
import {parseModuleFeed} from '../../../lib/app-runtime';
import MorningPrayerLive from '../../../components/morning-prayer/MorningPrayerLive';
import MorningPrayerTeams from '../../../components/morning-prayer/MorningPrayerTeams';
import {parseWorkMissionTeam} from '../../../components/morning-prayer/shared';
import {signInTo,workMissionSignInTo} from '../../../lib/sign-in-return';
export const dynamic='force-dynamic';
export const metadata={title:'Morning Prayer · LV Zion Official',robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{team?:string|string[]}>}){
 const teamsEnabled=process.env.LVZ_WORK_MISSION_TEAMS_ENABLED==='true';
 const team=teamsEnabled?parseWorkMissionTeam((await searchParams).team):null;
 let client;try{client=await requireMember();}catch{redirect(team?workMissionSignInTo(team,teamsEnabled):signInTo('work-mission-prayer'));}
 const {data,error}=await client.rpc('member_module_home');
 if(error)notFound();
 try{const feed=parseModuleFeed(data);
  if(!feed.modules.some(m=>m.route==='/modules/work-mission-prayer'))notFound();
 }catch{notFound();}
 if(teamsEnabled)return <MorningPrayerTeams initialTeam={team}/>;
 return <MorningPrayerLive/>;
}