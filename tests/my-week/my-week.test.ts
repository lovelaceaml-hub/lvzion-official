import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildWeek,calendarFile,hasStarted,isOver,nextItem,openItems,parsePrayerWeek,prayerCommandScope,span,urgentOpen,weekSummary} from '../../lib/my-week/week.ts';
import {parseCoverCommand,parseCoverWeek} from '../../lib/worship-duty/cover-contract.ts';
import {handleCoverRequest} from '../../lib/worship-duty/cover-handler.ts';
import {handleContactsRequest} from '../../lib/contacts/http-service.ts';
import {parseWeekFollowUps} from '../../lib/contacts/server-contract.ts';
import {weekDays} from '../../lib/member-experience.ts';
import type {Workspace} from '../../lib/worship-duty/api-contract.ts';
// Fictional data only.
const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const days=weekDays('2026-12-15');
const modules=[{id:id(1),name:'Study Rooms',route:'/modules/study-rooms'},{id:id(2),name:'Worship Duty',route:'/modules/worship-duty'},{id:id(3),name:'Contacts',route:'/modules/contacts'}];
const activity=(n:number,moduleId:string,title:string,date='2026-12-16',extra={})=>({id:id(n),moduleId,title,date,startTime:'18:30',endTime:'20:00',context:'Example context',source:'approved-module' as const,...extra});
const worship:Workspace={memberId:id(9),timezone:'America/Los_Angeles',now:'2026-12-15T18:00:00Z',manageDepartments:[],daysOff:[],availabilityVersion:0,programs:[],
 services:[
  {id:id(21),worship:'Third Day',period:'Evening',startsAt:'2026-12-16T03:30:00Z',endsAt:'2026-12-16T05:30:00Z',status:'published',version:3,canPlan:false,assignments:[
   {dutyId:'usher_door',filled:true,isMine:true,memberId:id(9),name:'You',availabilityConflict:false},{dutyId:'usher_front',filled:true,isMine:false,memberId:null,name:'Assigned member',availabilityConflict:null}]},
  {id:id(22),worship:'Sabbath Day',period:'Morning',startsAt:'2026-12-19T17:00:00Z',endsAt:'2026-12-19T19:00:00Z',status:'cancelled',version:1,canPlan:false,assignments:[{dutyId:'media_1',filled:true,isMine:true,memberId:id(9),name:'You',availabilityConflict:false}]}],
 requests:[{id:id(31),serviceId:id(21),dutyId:'usher_door',isMine:true,status:'pending',stale:false}]};

test('the week joins each app once, in Las Vegas time, with only this member\'s parts',()=>{
 const items=buildWeek({days,modules,activities:[activity(41,id(1),'Study Room Reservation · Room 2','2026-12-16',{location:'Room 2'}),activity(42,id(2),'Usher Door','2026-12-15'),activity(43,id(3),'Example study'),activity(44,id(1),'Next week','2026-12-23')],
  worship,cover:{open:[],asked:[{requestId:id(31),reason:'travel',coverOpen:true}]},
  prayer:{version:4,hosting:[{id:id(51),date:'2026-12-17',startsAt:'2026-12-17T13:00:00Z',endsAt:'2026-12-17T13:40:00Z',kind:'gathering',isMine:true,hostConfirmed:false},{id:id(52),date:'2026-12-18',startsAt:'2026-12-18T13:00:00Z',endsAt:'2026-12-18T13:40:00Z',kind:'gathering',isMine:false,hostConfirmed:true}],requests:[]}});
 assert.deepEqual(items.map(i=>[i.day,i.start,i.kind,i.title]),[['2026-12-15','19:30','duty','Usher Door'],['2026-12-16','18:30','other','Example study'],['2026-12-16','18:30','room','Room 2'],['2026-12-17','05:00','prayer','Host morning prayer']]);
 assert.deepEqual(items[0].duty,{serviceId:id(21),dutyId:'usher_door',version:3,asked:{requestId:id(31),reason:'travel',coverOpen:true}});
 assert.equal(items[2].meta,'Example context');
 assert.equal(weekSummary(items),'1 duty, 1 room booking, 1 morning prayer, 1 other activity. Las Vegas time.');
 assert.equal(weekSummary([]),'Nothing is scheduled for you. Las Vegas time.');
 assert.equal(nextItem(items,'2026-12-15','10:00')?.day,'2026-12-16','a duty asked off is not "next up"');
});
test('if Worship Duty cannot load, the plain activity still shows, without actions',()=>{
 const [item]=buildWeek({days,modules,activities:[activity(42,id(2),'Usher Door','2026-12-15')],worship:null});
 assert.equal(item.kind,'duty');assert.equal(item.duty,undefined);
});
test('started and finished follow the clock, including past midnight',()=>{
 const [item]=buildWeek({days,modules,activities:[activity(41,id(1),'Room 2','2026-12-16')]});
 assert.equal(hasStarted(item,'2026-12-16','18:29'),false);assert.equal(hasStarted(item,'2026-12-16','18:30'),true);
 assert.equal(isOver(item,'2026-12-16','19:59'),false);assert.equal(isOver(item,'2026-12-16','20:00'),true);
 assert.equal(isOver({...item,end:'00:30'},'2026-12-16','23:50'),false);
});
test('a duty today that needs someone leads until this member offers',()=>{
 const raw={serviceId:id(21),dutyId:'media_1',worship:'Third Day',period:'Evening',startsAt:'2026-12-16T03:30:00+00:00',endsAt:'2026-12-16T05:30:00+00:00',askedOff:true,offered:false};
 const open=openItems(parseCoverWeek({open:[raw],asked:[]}));assert.equal(open[0].day,'2026-12-15');
 assert.equal(urgentOpen(open,'2026-12-15')?.title,'Media Booth #1');assert.equal(urgentOpen(open,'2026-12-16'),undefined);
 assert.equal(urgentOpen(openItems(parseCoverWeek({open:[{...raw,offered:true}],asked:[]})),'2026-12-15'),undefined);
 assert.ok(!('name' in parseCoverWeek({open:[{...raw,name:'Private'}],asked:[]}).open[0]),'extra fields never pass through');
});
test('the calendar file uses exact times, stable ids, safe text and short lines',()=>{
 const [item]=buildWeek({days,modules,activities:[activity(41,id(1),'Room 2; whiteboard, é and a very long fictional room description that goes past one line')]});
 const file=calendarFile([item],Date.parse('2026-12-15T00:00:00Z'));
 assert.match(file,/UID:activity-00000000-0000-4000-8000-000000000041@lvz\.app\r\n/);assert.match(file,/DTSTART:20261217T023000Z\r\nDTEND:20261217T040000Z/);assert.ok(file.includes(String.raw`Room 2\; whiteboard\, é`));
 assert.ok(file.split('\r\n').every(line=>new TextEncoder().encode(line).length<=75));assert.ok(file.endsWith('END:VCALENDAR\r\n'));
});
test('cover commands accept only their own fields',()=>{
 const base={serviceId:id(21),dutyId:'usher_door'};
 assert.deepEqual(parseCoverCommand({op:'offer',...base}),{op:'offer',...base});
 for(const bad of [{op:'offer',...base,memberId:id(5)},{op:'ask',...base},{op:'ask',...base,expectedVersion:1,cover:true,reason:'my own words'},{op:'resolve',...base},{op:'offer',...base,dutyId:'owner'}])assert.throws(()=>parseCoverCommand(bad));
});
test('the cover endpoint sends the week, hides database detail and says when it is not set up',async()=>{
 const calls:{name:string;args?:Record<string,unknown>}[]=[];
 const run=(url:string,result:{data:unknown;error:{code?:string}|null},body?:Record<string,unknown>)=>handleCoverRequest(new Request('https://lvz.example.invalid/api/worship-duty/cover'+url,{method:body?'POST':'GET'}),
  {authorize:async()=>({rpc:async(name,args)=>{calls.push({name,args});return result;}}),readBody:async()=>body??{}});
 const ok=await run('?from=2026-12-28',{data:{open:[],asked:[]},error:null});
 assert.equal(ok.status,200);assert.match(ok.headers.get('cache-control')!,/no-store/);assert.deepEqual(calls[0],{name:'worship_cover_week',args:{p_from:'2026-12-28',p_to:'2027-01-03'}});
 assert.equal((await run('',{data:{notes:[],offers:[]},error:null})).status,200);assert.equal(calls[1].name,'worship_cover_leader');
 for(const url of ['?from=2026-02-30','?member='+id(5),'?from=2026-12-28&from=2026-12-28'])assert.equal((await run(url,{data:{},error:null})).status,400);
 const missing=await run('?from=2026-12-28',{data:null,error:{code:'PGRST202'}});assert.equal(missing.status,404);
 for(const [code,status] of [['42501',403],['40001',409],['23505',409],['23514',422],['XX000',503]] as const){const r=await run('',{data:null,error:{code}},{op:'offer',serviceId:id(21),dutyId:'usher_door'});assert.equal(r.status,status);assert.ok(!(await r.text()).includes(code));}
});
test('follow-ups for the week stay inside Contacts rules and strip anything extra',async()=>{
 const row={id:id(61),contact_id:id(62),version:2,name:'Jordan Example',phone:null,action:'Example next step',due:'2026-12-16T18:00:00+00:00',notes:'SECRET'};
 assert.ok(!JSON.stringify(parseWeekFollowUps([row])).includes('SECRET'));
 const origin='https://lvz.example.invalid';let args:unknown;
 const run=(body:unknown,error:{code:string}|null=null)=>handleContactsRequest(new Request(origin+'/api/contacts/week',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}),{released:()=>true,trustedOrigin:()=>origin,requireSession:async()=>({rpc:async(_,a)=>{args=a;return{data:error?null:[row],error};}})});
 assert.equal((await run({through:'2026-12-20'})).status,200);assert.deepEqual(args,{p_through:'2026-12-20'});
 for(const bad of [{},{through:'2026-02-30'},{through:'2026-12-20',owner:id(5)}])assert.equal((await run(bad)).status,400);
 assert.equal((await run({through:'2026-12-20'},{code:'PGRST202'})).status,404);
});
test('My Week sends nothing outside the app',async()=>{
 const source=(await Promise.all(['supabase/migrations/20261216213000_my_week_cover.sql','lib/my-week/use-my-week.ts','components/my-week.tsx','lib/worship-duty/cover-handler.ts'].map(p=>readFile(p,'utf8')))).join('\n');
 assert.doesNotMatch(source,/nodemailer|sendMail|web-push|net\.http|pg_net|https?:\/\//i);
});

test('an all-day activity says All day and downloads as a date',()=>{
 const items=buildWeek({days:weekDays('2026-12-14'),modules:[{id:'m',name:'Our Group'}],
  activities:[{id:'a1',moduleId:'m',title:'Group picnic',date:'2026-12-19',startTime:'00:00',endTime:'00:00',context:'Our Group event',source:'approved-module',allDay:true}]});
 assert.equal(items[0].allDay,true);
 assert.equal(span(items[0]),'All day');
 assert.equal(isOver(items[0],'2026-12-19','23:00'),false,'still today until midnight');
 const file=calendarFile(items,Date.parse('2026-12-15T00:00:00Z'));
 assert.ok(file.includes('DTSTART;VALUE=DATE:20261219\r\n')&&file.includes('DTEND;VALUE=DATE:20261220\r\n'));
});

test('sitting with children uses a regular worship service, duty and change request',()=>{
 const service=worship.services[0];
 for(const room of ['main','small'] as const)for(const n of [1,2] as const){
  const dutyId=`teacher_${room}_${n}` as const;
  const [item]=buildWeek({days,modules,activities:[],worship:{...worship,services:[{...service,
   assignments:[{...service.assignments[0],dutyId}]}]}});
  assert.equal(item.title,`Guidance Teacher · ${room==='main'?'Main':'Small'} Sanctuary #${n}`);
  assert.equal(item.kind,'duty');
  assert.equal(item.href,'/modules/worship-duty?goto=soon&service='+service.id);
  assert.deepEqual(item.duty,{serviceId:service.id,dutyId,version:service.version});
 }
});

test('team hosting rows and actions keep separate keys, requests, links and versions',()=>{
 const route='/modules/work-mission-prayer';
 const prayerModule={id:id(4),name:'Morning Prayer',route};
 const occurrence={id:id(51),date:'2026-12-17',startsAt:'2026-12-17T13:00:00Z',endsAt:'2026-12-17T13:40:00Z',kind:'gathering',isMine:true,hostConfirmed:false};
 const brothers={team:'brothers' as const,version:7,hosting:[occurrence],requests:[]};
 const sisters={team:'sisters' as const,version:52,hosting:[occurrence],requests:[{id:id(71),occurrenceId:occurrence.id,kind:'change',status:'pending',isMine:true}]};
 const input={days,modules:[...modules,prayerModule],activities:[activity(90,prayerModule.id,'Legacy hosting projection')]};
 const items=buildWeek({...input,prayerTeams:[brothers,sisters]});
 assert.deepEqual(items.map(i=>[i.key,i.href,i.meta,i.prayer?.requestId]),[
  ['prayer-brothers-'+occurrence.id,route+'?team=brothers','Brothers',undefined],
  ['prayer-sisters-'+occurrence.id,route+'?team=sisters','Sisters',id(71)],
 ]);
 assert.deepEqual(buildWeek({...input,prayerTeams:[sisters]}),[items[1]],'a failed team does not remove the other team');
 assert.deepEqual(buildWeek({...input,prayerTeams:[]}),[],'split mode never falls back to the old projection');
 assert.deepEqual(prayerCommandScope(true,'brothers',brothers),{url:'/api/morning-prayer/command?team=brothers',expectedVersion:7});
 assert.deepEqual(prayerCommandScope(true,'sisters',sisters),{url:'/api/morning-prayer/command?team=sisters',expectedVersion:52});
 assert.equal(prayerCommandScope(true,undefined,brothers),null);
 assert.equal(prayerCommandScope(true,'brothers',null),null);
 assert.equal(prayerCommandScope(false,'brothers',brothers),null);
 assert.deepEqual(prayerCommandScope(false,undefined,brothers),{url:'/api/morning-prayer/command',expectedVersion:7});
 assert.deepEqual(parsePrayerWeek({team:'brothers',version:7,occurrences:[occurrence]},'brothers'),{version:7,hosting:[occurrence],requests:[]});
 assert.throws(()=>parsePrayerWeek({version:7,occurrences:[occurrence]},'brothers'),/different team/);
 assert.throws(()=>parsePrayerWeek({team:'sisters',version:7,occurrences:[occurrence]},'brothers'),/different team/);
});
