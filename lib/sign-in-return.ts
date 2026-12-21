import {GUIDANCE} from './worship-duty/guidance.ts';
/**
 * Where a member goes after signing in: the app they were opening, or Home.
 * Only these names are accepted, never an address, so a link cannot use sign-in to send anyone elsewhere.
 */
const APPS=['announcements','concert','contacts','continuous-display','gospel-planning','group-goals','guidance-teachers','media-team','mothers-love','preaching','study-rooms','work-mission-prayer','worship-duty'] as const;
const TALK_RETURNS=[
 ['talk','/talk'],
 ['talk-activity','/talk/activity'],
 ['talk-saved','/talk/saved'],
 ['talk-scheduled','/talk/scheduled'],
 ['talk-threads','/talk/threads'],
 ['talk-settings','/talk/settings'],
 ['talk-reports','/talk/reports'],
] as const;
export type ReturnApp=typeof APPS[number]|typeof TALK_RETURNS[number][0];
/** The sign-in link for an app's own page. */
export const signInTo=(app:ReturnApp)=>'/sign-in?continue='+app;
/** The internal path for a name on the list; null for anything else. */
export function returnPath(name:unknown):string|null{
 if(name==='guidance-teachers')return GUIDANCE;
 const app=APPS.find(a=>a===name);
 return app?'/modules/'+app:TALK_RETURNS.find(([key])=>key===name)?.[1]??null;
}
/** The sign-in link for the page being shown, using only fixed return destinations. */
export function signInFrom(path:string|null):string{
 if(path===GUIDANCE)return signInTo('guidance-teachers');
 const talk=TALK_RETURNS.find(([,destination])=>path===destination);
 if(talk)return signInTo(talk[0]);
 const app=APPS.find(a=>path==='/modules/'+a||path?.startsWith('/modules/'+a+'/'));
 return app?signInTo(app):'/sign-in';
}
