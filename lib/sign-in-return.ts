/**
 * Where a member goes after signing in: the app they were opening, or Home.
 * Only these names are accepted, never an address, so a link cannot use sign-in to send anyone elsewhere.
 */
const APPS=['announcements','concert','contacts','continuous-display','gospel-planning','group-goals','guidance-teachers','mothers-love','preaching','study-rooms','work-mission-prayer','worship-duty'] as const;
export type ReturnApp=typeof APPS[number];
/** The sign-in link for an app's own page. */
export const signInTo=(app:ReturnApp)=>'/sign-in?continue='+app;
/** The app's path for a name on the list; null for anything else. */
export function returnPath(name:unknown):string|null{const app=APPS.find(a=>a===name);return app?'/modules/'+app:null;}
/** The sign-in link for the page being shown: back to its app, or plain sign-in anywhere else. */
export function signInFrom(path:string|null):string{const app=APPS.find(a=>path==='/modules/'+a||path?.startsWith('/modules/'+a+'/'));return app?signInTo(app):'/sign-in';}
