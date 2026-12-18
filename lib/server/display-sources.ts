import 'server-only';
import {parseDisplayNotices,parseDisplayServices,type DisplayNotices,type DisplayServices} from '../continuous-display/live-contract.ts';
import {churchToday} from '../continuous-display/rooms.ts';

/**
 * The church TV's lvz.app sources besides rooms and Mother's Love: the Announcements TV list (an-p07) and today's
 * services with the departments serving (cd-f17, no names). Both are read on the server with the service role,
 * only while a published slide needs them, at most once a minute per server, and never from another site.
 * A failed read shows nothing for that slide (the TV skips it) and is tried again at the next read.
 */
type Cached<T>={at:number;key:string;result:Promise<T|null>};
let notices:Cached<DisplayNotices>|undefined,services:Cached<DisplayServices>|undefined;
const FRESH_MS=60000;

async function readNotices():Promise<unknown>{
 const {tvAnnouncements}=await import('../announcements/tv');
 const feed=await tvAnnouncements();
 return{items:feed.items.slice(0,20).map(i=>({id:i.id,title:i.title,body:i.body}))};
}
async function readServices():Promise<unknown>{
 const {authAdminClient}=await import('./supabase');
 const {data,error}=await authAdminClient().rpc('display_tv_services_today');
 if(error)throw Error('Services unavailable.');
 return data;
}
export function tvNotices(now=Date.now(),read=readNotices):Promise<DisplayNotices|null>{
 const key=churchToday(now);
 if(!notices||notices.key!==key||now<notices.at||now-notices.at>=FRESH_MS)
  notices={at:now,key,result:read().then(parseDisplayNotices).catch(()=>null)};
 return notices.result;
}
export function tvServices(now=Date.now(),read=readServices):Promise<DisplayServices|null>{
 const key=churchToday(now);
 if(!services||services.key!==key||now<services.at||now-services.at>=FRESH_MS)
  services={at:now,key,result:read().then(v=>{const s=parseDisplayServices(v);if(s&&s.date!==key)throw Error('Stale services.');return s;}).catch(()=>null)};
 return services.result;
}
/** The release this server runs, so a TV left open reloads itself after a new release (cd-f19). */
export function releaseId():string{
 return(process.env.VERCEL_DEPLOYMENT_ID||process.env.VERCEL_GIT_COMMIT_SHA||'local').replace(/[^A-Za-z0-9_-]/g,'').slice(0,64)||'local';
}
