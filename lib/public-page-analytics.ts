type AnalyticsEvent={type:'pageview'|'event';url:string};

const origin='https://lvz.app';
const path='/install';

/** Deliberately exclude referrals, custom events, parameterized URLs and all other routes. */
export function publicInstallPageview(event:AnalyticsEvent,locationHref:string,referrer:string):AnalyticsEvent|null{
 if(event.type!=='pageview'||referrer||locationHref!==origin+path)return null;
 try{
  const url=new URL(event.url,origin);
  if(url.href!==origin+path)return null;
  return {type:'pageview',url:origin+path};
 }catch{return null;}
}
