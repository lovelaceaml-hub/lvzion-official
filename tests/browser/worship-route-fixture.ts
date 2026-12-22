// Answers /api/worship-duty and /api/assistant for the Worship Duty preview route with fictional data
// (worship-fixture.ts). Shared by the redesign tests and the screenshot run; nothing reaches a server.
import {expect,type Page} from '@playwright/test';
import {MEMBER,boardFixture,coverAsksFixture,coverCandidatesFixture,feedbackFixture,fixture,planFixture,sid,setlistsFixture,songBookFixture,swapOptionsFixture,type Scenario} from './worship-fixture';

/** Fictional app list for the drawer and the Apps sheet. */
const APPS:[number,string,string][]=[[1,'Worship Duty','/modules/worship-duty'],[2,'Study Rooms','/modules/study-rooms'],[3,'Contacts','/modules/contacts'],[4,'Morning Prayer','/modules/work-mission-prayer'],[5,'Our Group','/modules/group-goals'],[6,'Gospel Planning','/modules/gospel-planning'],[7,'Church Display','/modules/continuous-display']];
export type Mock={commands:Record<string,unknown>[];boardCommands:{group:string;command:Record<string,unknown>}[];boardLoads:number;asks:string[];confirms:{proposalId:string;answer:string}[];workspaceLoads:number;remaining:number;disabled:boolean};
export type Options={owner?:boolean;songEditor?:boolean;swaps?:boolean;remaining?:number;disabled?:boolean;limitOnAsk?:boolean;songsDelay?:number;askDelay?:number;matchPending?:boolean};

export async function openWorship(page:Page,scenario:Scenario,options:Options={}):Promise<Mock>{
 const f=fixture(scenario);
 const hold={memberId:null,name:'Fictional Prior Roster',matchPending:true,filled:true,isMine:false};
 const serviceId=sid(1);
 const mark=(value:unknown,field:'duties'|'assignments')=>{
  const v=value as {services:{id:string;duties?:Record<string,unknown>[];assignments?:Record<string,unknown>[]}[]};
  const duty=v.services.find(s=>s.id===serviceId)?.[field]?.find(d=>d.dutyId==='usher_front');
  if(duty)Object.assign(duty,hold);
  return value;
 };
 if(options.matchPending)mark(f.workspace,'assignments');

 const mock:Mock={commands:[],boardCommands:[],boardLoads:0,asks:[],confirms:[],workspaceLoads:0,remaining:options.remaining??30,disabled:!!options.disabled};
 await page.addInitScript(([key,seen])=>{try{localStorage.setItem(key,seen);}catch{}},['lvz:wd-seen:'+MEMBER,JSON.stringify(f.seen)]);
 // The rebuilt board: My Duties, Schedule and Tasks.
 await page.route(/\/api\/worship-duty\/board(\?.*)?$/,async route=>{
  const req=route.request(),q=new URL(req.url()).searchParams;
  if(req.method()==='POST'){mock.boardCommands.push(req.postDataJSON());return route.fulfill({json:{ok:true}});}
  if(q.get('read')==='coverAsks')return route.fulfill({json:coverAsksFixture()});
  if(q.get('read')==='coverCandidates')return route.fulfill({json:coverCandidatesFixture(q.get('serviceId')??'',q.get('dutyId')??'')});
  // As the database: presiders (a service to plan), song editors and the owner read the song book; other members are refused.
  if(q.get('read')==='songBook'){
   const reader=options.songEditor||options.owner||(f.workspace.services as {canPlan:boolean}[]).some(s=>s.canPlan);
   return route.fulfill(reader?{json:songBookFixture(Date.now(),!!options.songEditor)}:{status:403,json:{error:'Presiders and song editors only'}});
  }
  if(q.get('read')==='songHistory'){const d=new Date(Date.now()-4*86400000).toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'});return route.fulfill({json:{key:q.get('key'),entries:q.get('key')==='ns-4'?[]:[{setlist:d+'_morning',date:d,label:'Morning',worship:'Sabbath Day',source:'signal'}]}});}
  if(q.get('read')==='setlists')return route.fulfill({json:setlistsFixture(q.get('from')??'',q.get('to')??'')});
  if(q.get('read')==='lyricsSearch')return route.fulfill({json:{query:q.get('q'),matches:[{key:'ns-3',line:'a made up line about the morning light'}]}});
  if(q.get('read')==='plan'){
   const plan=planFixture(scenario,q.get('department')??'');
   if(options.matchPending){
    const service=(plan.services as {id:string;heldDutyIds?:string[];assignments:Record<string,string>}[]).find(s=>s.id===serviceId);
    if(service){service.heldDutyIds=['usher_front'];delete service.assignments.usher_front;}
   }
   return route.fulfill({json:{...plan,owner:!!options.owner}});
  }
  if(q.get('read')==='feedback')return route.fulfill({json:feedbackFixture(!!options.owner)});
  if(q.get('read')==='catalog')return route.fulfill({json:(boardFixture(scenario) as {catalog:unknown}).catalog});
  if(q.get('read')==='swapOptions')return route.fulfill({json:swapOptionsFixture(q.get('serviceId')??'',q.get('dutyId')??'')});
  mock.boardLoads++;const board=boardFixture(scenario,Date.now(),{swaps:options.swaps});return route.fulfill({json:options.matchPending?mark(board,'duties'):board});
 });
 await page.route(/\/api\/worship-duty(\?.*)?$/,async route=>{
  const req=route.request();
  if(req.method()==='POST'){mock.commands.push(req.postDataJSON());return route.fulfill({json:{ok:true}});}
  if(new URL(req.url()).searchParams.get('kind')==='songs'){
   // Fictional catalog for the Presider tab; a short pause so the skeleton is visible first.
   await new Promise(r=>setTimeout(r,options.songsDelay??300));
   return route.fulfill({json:{kind:'songs',serviceId:new URL(req.url()).searchParams.get('serviceId'),hasMore:false,songs:[['NS 1','Sample Song One',210],['NS 2','Sample Song Two',185],['NS 3','Sample Song Three',240],['NS 4','Sample Song Four',200]].map(([code,title,seconds],i)=>({id:'77777777-7777-4777-8777-'+String(i+1).padStart(12,'0'),code,title,seconds}))}});
  }
  if(new URL(req.url()).searchParams.get('kind')==='candidates'){const q=new URL(req.url()).searchParams;return route.fulfill({json:{kind:'candidates',serviceId:q.get('serviceId'),dutyId:q.get('dutyId'),version:1,hasMore:false,candidates:[{id:'11111111-1111-4111-8111-000000000003',name:'Fictional Member C',eligible:true,reason:'available',manualOnly:false,paired:false}]}});}
  mock.workspaceLoads++;await route.fulfill({json:f.workspace});
 });
 await page.route(/\/api\/members\/avatar/,route=>route.fulfill({json:{initials:'FA'}}));
 await page.route(/\/api\/members\/experience/,route=>route.fulfill({json:{modules:APPS.map(([n,name,route])=>({id:'66666666-6666-4666-8666-'+String(n).padStart(12,'0'),name,shortName:name.slice(0,12),description:'',accent:'#111113',status:'approved',route,canManage:false})),activities:[],notifications:[],favorites:[],favoriteVersion:0}}));
 const now=Date.now(),iso=(ago:number)=>new Date(now-ago).toISOString();
 const chats={
  recent:[{id:'chat-recent',title:'Usher on Saturday',updatedAt:iso(3600000)}],
  archived:[{id:'chat-old',title:'Song ideas for the feast',updatedAt:iso(9*86400000)},{id:'chat-older',title:'Parking question',updatedAt:iso(20*86400000)}],
 };
 await page.route(/\/api\/assistant\//,async route=>{
  const url=new URL(route.request().url()),path=url.pathname.replace('/api/assistant','');
  if(mock.disabled)return route.fulfill({status:503,json:{error:'Little Assistant is not turned on.',code:'disabled'}});
  if(path==='/chats')return route.fulfill({json:{...chats,remaining:mock.remaining,topics:[{kind:'reminder',title:'You serve Saturday',flag:'',detail:'Usher Door, 12:00 PM morning service.',ask:'Tell me about my Usher Door duty on Saturday.'},{kind:'update',title:'Your request is waiting',flag:'',detail:'Usher Front, Fri, Dec 11.',ask:'Where is my change request?'}]}});
  if(path==='/chats/chat-old')return route.fulfill({json:{id:'chat-old',title:'Song ideas for the feast',archived:true,messages:[
   {role:'member',text:'Can you mark Dec 24 as a day I can’t serve?',at:iso(9*86400000)},
   {role:'assistant',text:'I can mark Thursday, Dec 24 as a day you can’t serve.\n\nDo you want to confirm this action?',at:iso(9*86400000-2000),proposal:{id:'p-old',summary:'Mark Dec 24 unavailable',changes:[{kind:'availability',label:'Unavailable: Thu, Dec 24',day:'2026-12-24',unavailable:true}],status:'pending'}},
  ]}});
  if(path==='/chats/chat-recent')return route.fulfill({json:{id:'chat-recent',title:'Usher on Saturday',archived:false,messages:[
   {role:'member',text:'Am I serving Saturday?',at:iso(3600000)},{role:'assistant',text:'Yes. You are on Usher Door at the morning service.',at:iso(3599000)}]}});
  const body=route.request().postDataJSON() as Record<string,string>;
  if(path==='/ask'){
   if(options.limitOnAsk||mock.remaining<=0){mock.remaining=0;return route.fulfill({status:429,json:{error:'You have used today’s 30 questions.',code:'limit',remaining:0}});}
   mock.asks.push(body.message);mock.remaining--;
   await new Promise(r=>setTimeout(r,options.askDelay??400));
   return route.fulfill({json:{chatId:'chat-new',reply:'I will ask your leader to find someone else for Usher Door at the morning service.\n\nDo you want to confirm this action?',proposal:{id:'p'+mock.asks.length,summary:'Ask your leader to replace you as Usher Door',changes:[{kind:'request',label:'Request a change: Usher Door, morning service',serviceId:'x',dutyId:'usher_door'}]},remaining:mock.remaining}});
  }
  if(path==='/confirm'){
   mock.confirms.push({proposalId:body.proposalId,answer:body.answer});
   return route.fulfill({json:body.answer==='yes'?{reply:'Done. Your leader has your request.',saved:true,remaining:mock.remaining}:{reply:'Okay, I did not send it.',saved:false,remaining:mock.remaining}});
  }
  return route.fulfill({status:404,json:{error:'Not found.',code:'missing'}});
 });
 await page.goto('/worship-duty-preview');
 await expect(page.getByRole('heading',{name:'My Duties',level:1})).toBeVisible();
 return mock;
}
