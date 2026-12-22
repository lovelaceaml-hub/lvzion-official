import {notFound,redirect} from 'next/navigation';
import {requireMember} from '../../../lib/server/supabase';
import {parseModuleFeed} from '../../../lib/app-runtime';
import MorningPrayerLive from '../../../components/morning-prayer/MorningPrayerLive';
import MorningPrayerTeams from '../../../components/morning-prayer/MorningPrayerTeams';
import {parseWorkMissionTeam} from '../../../components/morning-prayer/shared';
import {signInTo} from '../../../lib/sign-in-return';
export const dynamic='force-dynamic';
export const metadata={title:'Morning Prayer · LV Zion Official',robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{team?:string|string[]}>}){
 let client;try{client=await requireMember();}catch{redirect(signInTo('work-mission-prayer'));}
 const {data,error}=await client.rpc('member_module_home');
 if(error)notFound();
 try{const feed=parseModuleFeed(data);
  if(!feed.modules.some(m=>m.route==='/modules/work-mission-prayer'))notFound();
 }catch{notFound();}
 if(process.env.LVZ_WORK_MISSION_TEAMS_ENABLED==='true'){
  const {team}=await searchParams;
  return <MorningPrayerTeams initialTeam={parseWorkMissionTeam(team)}/>;
 }
 return <MorningPrayerLive/>;
}