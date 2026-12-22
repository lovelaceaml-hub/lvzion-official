// A fictional week for My Week on /members. The app's own request handlers run here against a small in-memory
// stand-in for the database, so request and response checks are the real ones; nothing reaches a server.
// The database rules themselves are tested in tests/my-week-database.test.ts.
import type {Page} from '@playwright/test';
import {demoWorkspace,id,initialDemo} from '../../lib/demo';
import {handleWorshipRequest} from '../../lib/worship-duty/http-handler';
import {handleCoverRequest} from '../../lib/worship-duty/cover-handler';
import {handleContactsRequest} from '../../lib/contacts/http-service';

/** Tuesday, December 15, 2026, 10:00 AM in Las Vegas. */
export const NOW='2026-12-15T18:00:00.000Z';
export type Variant='ordinary'|'cover'|'empty';
export type Options={variant?:Variant;actor?:number;migrated?:boolean;fail?:('worship'|'prayer')[];path?:string;twice?:boolean;waitForWeek?:boolean;manageDuty?:boolean;
 /** A pinned announcement title: adds the Announcements app with that notice pinned. */
 pinned?:string;
 /** Adds a fictional all-day item today. */
 allDay?:boolean|string;
 /** Adds the approved Mother's Love app to Home. */
 mothersLove?:boolean; prayerTeams?:boolean; failedPrayerTeam?:'brothers'|'sisters'};
const uid=(n:number)=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const modules=[['Study Rooms','/modules/study-rooms'],['Worship Duty','/modules/worship-duty'],['Contacts','/modules/contacts'],['Morning Prayer','/modules/work-mission-prayer']].map(([name,route],i)=>({id:uid(i+1),name,shortName:name.slice(0,12),description:'Fictional example.',accent:'#111113',status:'approved',route,canManage:false}));
type Cell={dutyId:string;mine:boolean;filled:boolean};
type Service={id:string;worship:string;period:string;startsAt:string;endsAt:string;version:number;cells:Cell[]};
export type Sent={url:string;body:Record<string,unknown>};

export async function openMyWeek(page:Page,{variant='ordinary',actor=107,migrated=true,fail=[],path='/members',twice=false,pinned,allDay=false,mothersLove=false,waitForWeek=true,manageDuty=false,prayerTeams=false,failedPrayerTeam}:Options={}){
 const full=variant!=='empty',me=id(4,actor),sent:Sent[]=[];
 const mine=(dutyId:string):Cell=>({dutyId,mine:true,filled:true}),open=(dutyId:string):Cell=>({dutyId,mine:false,filled:false}),other=(dutyId:string):Cell=>({dutyId,mine:false,filled:true});
 const services:Service[]=[
  {id:uid(21),worship:'Third Day',period:'Evening',startsAt:'2026-12-16T03:30:00+00:00',endsAt:'2026-12-16T05:30:00+00:00',version:1,cells:[...(full?[mine('usher_door')]:[]),other('lobby_1')]},
  {id:uid(22),worship:'Sabbath Day',period:'Morning',startsAt:'2026-12-19T17:00:00+00:00',endsAt:'2026-12-19T19:30:00+00:00',version:4,cells:[...(full?[mine('media_1')]:[]),open('parking_2')]},
  {id:uid(23),worship:'Sabbath Day',period:'Afternoon',startsAt:'2026-12-19T23:00:00+00:00',endsAt:'2026-12-20T01:00:00+00:00',version:2,cells:full?[mine('usher_front')]:[]},
 ];
 const requests:{id:string;serviceId:string;dutyId:string;status:string;reason:string|null;cover:boolean}[]=[];
 const offers=new Set<string>();let requestNumber=100;
 const cover=[...(variant==='cover'?[{s:services[0],dutyId:'lobby_1',askedOff:true}]:[]),{s:services[1],dutyId:'parking_2',askedOff:false}];
 const prayer={version:7,confirmed:false,requested:''};
 const teamPrayer={brothers:{...prayer},sisters:{...prayer,version:31}};
 const prayerReads:(string|null)[]=[];
 let people=full?[{id:uid(61),contact_id:uid(62),version:3,name:'Jordan Pike',phone:'702-555-0143',action:'Visited last Sabbath, asked about Bible study',due:'2026-12-14T18:00:00+00:00'},
  {id:uid(63),contact_id:uid(64),version:1,name:'Lena Moretti',phone:'702-555-0167',action:'Call back about the Passover booklet',due:'2026-12-16T01:00:00+00:00'},
  {id:uid(65),contact_id:uid(66),version:2,name:'Theo Grant',phone:null,action:'Check in after his move',due:'2026-12-17T20:00:00+00:00'}]:[];
 // The same person twice: every completion moves their one record version on, as the database does.
 if(twice)people=[people[0],{...people[0],id:uid(67),action:'Send the Sabbath times',due:'2026-12-16T18:00:00+00:00'},...people.slice(1)];
 const ok=(data:unknown)=>({data,error:null}),no=(code:string)=>({data:null,error:{code}});
 const ask=(c:Record<string,unknown>,extra:{reason?:string|null;cover?:boolean}={})=>{requests.push({id:uid(++requestNumber),serviceId:String(c.serviceId),dutyId:String(c.dutyId),status:'pending',reason:extra.reason??null,cover:extra.cover??false});return ok({});};
 const rpc=async(name:string,args?:Record<string,unknown>)=>{
  const command=args?.p_command as Record<string,unknown>;
  switch(name){
   case 'worship_workspace_v2':return ok({memberId:me,timezone:'America/Los_Angeles',now:NOW,manageDepartments:[],daysOff:[],availabilityVersion:0,programs:[],
    services:services.map(({cells,...s})=>({...s,status:'published',canPlan:false,assignments:cells.map(c=>({dutyId:c.dutyId,filled:c.filled,isMine:c.mine,memberId:c.mine?me:null,name:c.mine?'You':c.filled?'Assigned member':'Not filled',availabilityConflict:c.mine?false:null}))})),
    requests:requests.map(r=>({id:r.id,serviceId:r.serviceId,dutyId:r.dutyId,isMine:true,status:r.status,stale:false}))});
   case 'worship_command':if(command.op==='request')return ask(command);requests.find(r=>r.id===command.requestId)!.status='withdrawn';return ok({});
   case 'worship_cover_week':if(!migrated)return no('PGRST202');return ok({
    open:args!.p_from==='2026-12-14'?cover.map(({s,dutyId,askedOff})=>({serviceId:s.id,dutyId,worship:s.worship,period:s.period,startsAt:s.startsAt,endsAt:s.endsAt,askedOff,offered:offers.has(s.id+dutyId)})):[],
    asked:requests.filter(r=>r.status==='pending').map(r=>({requestId:r.id,reason:r.reason,coverOpen:r.cover}))});
   case 'worship_cover_command':{
    if(!migrated)return no('PGRST202');
    if(command.op==='ask')return ask(command,{reason:command.reason as string|undefined,cover:command.cover as boolean});
    const key=String(command.serviceId)+String(command.dutyId);if(command.op==='offer')offers.add(key);else offers.delete(key);return ok({ok:true});
   }
   case 'contacts_week_r1':return migrated?ok(people):no('PGRST202');
   case 'contacts_command_r3':{
    const target=(args!.p_data as {target:string}).target,version=Number(args!.p_version)+1;
    if(people.find(f=>f.id===target)?.version!==args!.p_version)return no('40001');
    people=people.filter(f=>f.id!==target).map(f=>f.contact_id===args!.p_id?{...f,version}:f);return ok({id:args!.p_id,version});
   }
   default:return no('XX000');
  }
 };
 await page.clock.setFixedTime(new Date(NOW));
 const answer=async(route:Parameters<Parameters<Page['route']>[1]>[0],handler:(r:Request)=>Promise<Response>)=>{
  const q=route.request(),post=q.method()==='POST';
  if(post&&!q.url().endsWith('/api/contacts/week'))sent.push({url:new URL(q.url()).pathname,body:q.postDataJSON()});
  const r=await handler(new Request(q.url(),{method:q.method(),headers:{origin:new URL(q.url()).origin,'content-type':'application/json'},...(post?{body:q.postData()}:{})}));
  await route.fulfill({status:r.status,headers:{'content-type':'application/json'},body:await r.text()});
 };
 const worship={authorize:async()=>({rpc}),readBody:async(r:Request)=>await r.json() as Record<string,unknown>};
 await page.route('**/api/members',r=>r.fulfill({json:demoWorkspace(initialDemo(),me)}));
 if(pinned)await page.route('**/api/announcements',r=>r.fulfill({json:{today:'2026-12-15',canPost:false,canPostEveryone:false,groups:[],departments:[],items:[
  {id:uid(51),title:pinned,body:null,link:null,public:false,onTv:false,pinned:true,held:false,startsOn:null,endsOn:null,createdAt:NOW,audience:{kind:'everyone',id:null,name:null},canRemove:false,canPin:false},
  {id:uid(52),title:'Not pinned',body:null,link:null,public:false,onTv:false,pinned:false,held:false,startsOn:null,endsOn:null,createdAt:NOW,audience:{kind:'everyone',id:null,name:null},canRemove:false,canPin:false}]}}));
 await page.route('**/api/members/avatar',r=>r.fulfill({json:{initials:'GE'}}));
 const available=modules.map(m=>({...m,canManage:manageDuty&&m.route==='/modules/worship-duty'}));
 if(pinned)available.push({...modules[0],id:uid(9),name:'Announcements',shortName:'Notices',route:'/modules/announcements'});
 if(mothersLove)available.push({...modules[0],id:uid(10),name:"Mother's Love",shortName:'Love',route:'/modules/mothers-love'});
 await page.route('**/api/members/experience',r=>r.fulfill({json:{modules:available,notifications:[],favorites:[],favoriteVersion:0,activities:full?[
  {id:uid(41),moduleId:uid(1),title:'Study Room Reservation · Room 2',date:'2026-12-16',startTime:'18:30',endTime:'20:00',context:'90-minute reservation',location:'Room 2',source:'approved-module'},
  {id:uid(42),moduleId:uid(1),title:'Study Room Reservation · Room 4',date:'2026-12-19',startTime:'12:30',endTime:'14:00',context:'90-minute reservation',location:'Room 4',source:'approved-module'},
  {id:uid(43),moduleId:uid(2),title:'Usher Door',date:'2026-12-15',startTime:'19:30',endTime:'21:30',context:'Third Day · Evening',location:null,source:'approved-module'},
  ...(allDay?[{id:uid(44),moduleId:uid(3),title:'Fictional all-day item',date:typeof allDay==='string'?allDay:'2026-12-15',startTime:'00:00',endTime:'00:00',context:'Example',location:null,source:'approved-module',allDay:true}]:[])]:[]}}));
 await page.route(/\/api\/assistant\//,r=>r.fulfill({status:503,json:{error:'Little Assistant is not turned on.',code:'disabled'}}));
 await page.route(/\/api\/worship-duty(\?.*)?$/,r=>fail.includes('worship')?r.fulfill({status:503,json:{error:'Unavailable.',code:'unavailable'}}):answer(r,q=>handleWorshipRequest(q,worship)));
 await page.route(/\/api\/worship-duty\/cover(\?.*)?$/,r=>answer(r,q=>handleCoverRequest(q,worship)));
 await page.route(/\/api\/contacts\//,r=>answer(r,q=>handleContactsRequest(q,{released:()=>true,trustedOrigin:()=>new URL(q.url).origin,requireSession:async()=>({rpc})})));
 await page.route(/\/api\/morning-prayer\?/,r=>{
  const team=new URL(r.request().url()).searchParams.get('team');
  prayerReads.push(team);
  if(prayerTeams&&team!=='brothers'&&team!=='sisters')return r.fulfill({status:403,json:{}});
  const selected=team==='brothers'||team==='sisters'?teamPrayer[team]:prayer;
  if(fail.includes('prayer')||team===failedPrayerTeam)return r.fulfill({status:503,json:{error:'Morning Prayer cannot load right now.'}});
  const hosting=full?[{id:uid(51),date:'2026-12-17',startsAt:'2026-12-17T13:00:00+00:00',endsAt:'2026-12-17T13:40:00+00:00',kind:'gathering',isMine:true,hostConfirmed:selected.confirmed}]:[];
  return r.fulfill({json:{...(team?{team}:{}),version:selected.version,occurrences:hosting,ownHosting:hosting,requests:selected.requested?[{id:uid(71),occurrenceId:uid(51),kind:'change',status:'pending',isMine:true}]:[]}});
 });
 await page.route(/\/api\/morning-prayer\/command(?:\?.*)?$/,r=>{
  const url=new URL(r.request().url()),team=url.searchParams.get('team');
  const selected=team==='brothers'||team==='sisters'?teamPrayer[team]:prayer;
  const body=r.request().postDataJSON();sent.push({url:url.pathname+url.search,body});
  if(prayerTeams&&(!team||body.expectedVersion!==selected.version))return r.fulfill({status:409,json:{}});
  selected.version++;
  if(body.action.type==='confirm_host')selected.confirmed=true;else selected.requested=body.action.type==='request_change'?body.action.note||'asked':'';
  return r.fulfill({json:{ok:true}});
 });
 await page.goto(path);
 if(!waitForWeek)return {sent,prayerReads};
 if(path==='/members')await page.locator('.lvz-period-tabs').getByRole('button',{name:'Week',exact:true}).click();
 await page.getByRole('heading',{name:'My Week',level:1}).waitFor();
 await page.getByText(/Las Vegas time\.$/).first().waitFor();
 return {sent,prayerReads};
}
