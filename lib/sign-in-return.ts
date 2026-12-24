/**
 * Where a member goes after signing in: the app they were opening, or Home.
 * Only these names are accepted, never an address, so a link cannot use sign-in to send anyone elsewhere.
 */
const APPS=['announcements','concert','contacts','continuous-display','gospel-planning','group-goals','guidance-teachers','media-team','mothers-love','preaching','study-rooms','work-mission-prayer','worship-duty'] as const;
import {MANAGE, MY_GROUP, PROFILE} from './home/member-area.ts';

const PAGE_RETURNS=[
 ['studio','/studio'],
 ['studio-workbench','/studio/workbench'],
 ['members-manage',MANAGE],
 ['members-people',MY_GROUP],
 ['members-profile',PROFILE],
 ['members-help-card','/members/help-card'],
 ['talk','/talk'],
 ['talk-activity','/talk/activity'],
 ['talk-saved','/talk/saved'],
 ['talk-scheduled','/talk/scheduled'],
 ['talk-threads','/talk/threads'],
 ['talk-settings','/talk/settings'],
 ['talk-reports','/talk/reports'],
] as const;
const WORK_MISSION_RETURNS=[
 ['work-mission-brothers','/modules/work-mission-prayer?team=brothers'],
 ['work-mission-sisters','/modules/work-mission-prayer?team=sisters'],
] as const;
export type ReturnApp=typeof APPS[number]|typeof PAGE_RETURNS[number][0]|typeof WORK_MISSION_RETURNS[number][0];
/** The sign-in link for an app's own page. */
export const signInTo=(app:ReturnApp)=>'/sign-in?continue='+app;
/** The internal path for a name on the list; null for anything else. */
export function returnPath(name:unknown,workMissionTeams=false):string|null{
 if(workMissionTeams){
  const team=WORK_MISSION_RETURNS.find(([key])=>key===name);
  if(team)return team[1];
 }
 if(name==='guidance-teachers')return '/modules/worship-duty';
 const app=APPS.find(a=>a===name);
 return app?'/modules/'+app:PAGE_RETURNS.find(([key])=>key===name)?.[1]??null;
}
/** The Work Mission page forwards only a server-enabled, exact team name. */
export function workMissionSignInTo(team:unknown,workMissionTeams=false):string{
 if(workMissionTeams&&team==='brothers')return signInTo(WORK_MISSION_RETURNS[0][0]);
 if(workMissionTeams&&team==='sisters')return signInTo(WORK_MISSION_RETURNS[1][0]);
 return signInTo('work-mission-prayer');
}
/** The sign-in link for the page being shown, using only fixed return destinations. */
export function signInFrom(path:string|null):string{
 if(path==='/members/manage')return signInTo('members-manage');
 const page=PAGE_RETURNS.find(([,destination])=>path===destination);
 if(page)return signInTo(page[0]);
 const app=APPS.find(a=>path==='/modules/'+a||path?.startsWith('/modules/'+a+'/'));
 return app?signInTo(app):'/sign-in';
}
