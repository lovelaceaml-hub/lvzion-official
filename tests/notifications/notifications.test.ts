import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {calendarAddress,calendarFeed,fold,tokenFromPath} from '../../lib/calendar/ics.ts';
import {KINDS,deviceLabel,failure,keyBytes,needsHomeScreen,parseCommand,parseState} from '../../lib/notifications/contract.ts';
import {needsYou,reviewCounts} from '../../lib/home/needs-you.ts';

const token='a'.repeat(64);
const uid='a-11111111-1111-4111-8111-111111111111';

test('calendar feed: own entries with title, time, place, app and a reminder one hour before',()=>{
 const text=calendarFeed([{uid,title:'Usher 1',location:'Main hall, east door',app:'Worship Duty',startsAt:'2026-12-20T17:00:00Z',endsAt:'2026-12-20T19:00:00Z'}],Date.parse('2026-12-18T00:00:00Z'));
 assert.ok(text.startsWith('BEGIN:VCALENDAR\r\n'));assert.ok(text.endsWith('END:VCALENDAR\r\n'));
 for(const line of ['UID:'+uid+'@lvz.app','DTSTART:20261220T170000Z','DTEND:20261220T190000Z','SUMMARY:Usher 1','LOCATION:Main hall\\, east door','DESCRIPTION:Worship Duty','TRIGGER:-PT1H','REFRESH-INTERVAL;VALUE=DURATION:PT1H'])
  assert.ok(text.includes(line+'\r\n'),line);
});
test('calendar room reservations keep their event when the reminder time has passed',()=>{
 const reservation={uid,title:'Study Room Reservation · Room 2',location:'Room 2',app:'Study Room Reservation',
  route:'/modules/study-rooms',startsAt:'2026-12-20T18:00:00Z',endsAt:'2026-12-20T18:30:00Z'};
 const render=(at:string)=>calendarFeed([reservation],Date.parse('2026-12-20T'+at+'Z'));
 assert.match(render('16:59:59'),/TRIGGER:-PT1H/);
 for(const at of ['17:00:00','18:10:00','19:00:00']){
  assert.ok(render(at).includes('UID:'+uid+'@lvz.app'));
  assert.match(render(at),/DTEND:20261220T183000Z/);
  assert.doesNotMatch(render(at),/VALARM/);
 }
});

test('calendar subscriptions link only to the assigned Work Mission team in LV Zion',()=>{
 const prayer={uid:'p-'+uid.slice(2),title:'Host morning prayer · Brothers',location:null,app:'Work Mission',
  startsAt:'2026-12-20T15:00:00Z',endsAt:'2026-12-20T16:00:00Z'};
 const render=(route?:string,id=prayer.uid)=>calendarFeed([{...prayer,uid:id,route}]).replace(/\r\n /g,'');
 for(const team of ['brothers','sisters']){
  assert.match(render('/modules/work-mission-prayer?team='+team),
   new RegExp('URL:https://lvz.app/modules/work-mission-prayer\\?team='+team+'\r\n'));
 }
 for(const route of [undefined,'/modules/work-mission-prayer','https://example.invalid/meeting',
  '/modules/work-mission-prayer?team=brothers&token=fictional','/modules/work-mission-prayer?team=sisters\r\nX-PRIVATE:yes']){
  assert.doesNotMatch(render(route),/\r\nURL:|X-PRIVATE:|token=fictional/);
 }
 assert.doesNotMatch(render('/modules/work-mission-prayer?team=brothers',uid),/\r\nURL:/);
});

test('calendar feed skips anything malformed instead of breaking the calendar',()=>{
 const bad=[{uid:'x',title:'A',location:null,app:'B',startsAt:'2026-12-20T17:00:00Z',endsAt:'2026-12-20T18:00:00Z'},
  {uid,title:'A',location:null,app:'B',startsAt:'nope',endsAt:'2026-12-20T18:00:00Z'},
  {uid,title:'A',location:null,app:'B',startsAt:'2026-12-20T18:00:00Z',endsAt:'2026-12-20T17:00:00Z'}];
 assert.ok(!calendarFeed(bad).includes('BEGIN:VEVENT'));
});
test('long lines fold at 75 bytes, also for letters wider than one byte',()=>{
 const line='SUMMARY:'+'é'.repeat(60);
 for(const part of fold(line).split('\r\n'))assert.ok(new TextEncoder().encode(part).length<=75);
 assert.equal(fold(line).replace(/\r\n /g,''),line);
});
test('calendar addresses use only a 64 character code',()=>{
 assert.deepEqual(calendarAddress('https://lvz.app',token),{https:'https://lvz.app/api/calendar/'+token+'.ics',webcal:'webcal://lvz.app/api/calendar/'+token+'.ics'});
 assert.throws(()=>calendarAddress('https://lvz.app','abc'));
 assert.equal(tokenFromPath(token+'.ics'),token);assert.equal(tokenFromPath(token),token);
 for(const bad of ['../x',token.toUpperCase(),token+'a.ics','',token+'.ics.ics'])assert.equal(tokenFromPath(bad),null,bad);
});

test('notification commands carry only what each operation needs',()=>{
 const save={op:'save',expectedVersion:2,reminders:true,asks:false,changes:true,announcements:true,reviews:false,showDetails:false};
 assert.deepEqual(parseCommand(save),save);
 assert.throws(()=>parseCommand({...save,memberId:'x'}));
 assert.throws(()=>parseCommand({...save,asks:'no'}));
 assert.throws(()=>parseCommand({...save,expectedVersion:-1}));
 const sub={op:'subscribe',endpoint:'https://fcm.googleapis.com/fcm/send/x',p256dh:'B'+'a'.repeat(86),auth:'c'.repeat(22),label:'  iPhone  '};
 assert.deepEqual(parseCommand(sub),{...sub,label:'iPhone'});
 assert.throws(()=>parseCommand({...sub,endpoint:'http://push.example.invalid/x'}));
 // Only the browsers' push services: never another host, a port, or an inside address.
 for(const bad of ['https://push.example.invalid/x','https://fcm.googleapis.com:8443/x','https://127.0.0.1/x','https://fcm.googleapis.com.evil.test/x','https://evil.test/fcm.googleapis.com/x','https://fcm.googleapis.com/a b'])
  assert.throws(()=>parseCommand({...sub,endpoint:bad}),Error,bad);
 for(const good of ['https://updates.push.services.mozilla.com/wpush/v2/x','https://web.push.apple.com/QAbc','https://wns2-by3p.notify.windows.com/w/?token=x'])
  assert.equal(parseCommand({...sub,endpoint:good}).op,'subscribe',good);
 assert.throws(()=>parseCommand({...sub,p256dh:'short'}));
 assert.throws(()=>parseCommand({...sub,auth:'not base64!'}));
 assert.deepEqual(parseCommand({op:'unsubscribe',id:'11111111-1111-4111-8111-111111111111'}),{op:'unsubscribe',id:'11111111-1111-4111-8111-111111111111'});
 assert.throws(()=>parseCommand({op:'unsubscribe'}));
 assert.deepEqual(parseCommand({op:'test'}),{op:'test'});
 assert.throws(()=>parseCommand({op:'test',to:'someone'}));
 assert.throws(()=>parseCommand({op:'email'}),'no email (ss-d02)');
});
test('settings parse, plain errors and phone helpers',()=>{
 const raw={settings:{reminders:true,asks:true,changes:false,announcements:true,reviews:true,showDetails:true,version:3},devices:[{id:'d',label:'iPhone',createdAt:'2026-12-18T00:00:00Z',lastSentAt:null}],manages:false,push:{available:false,publicKey:null}};
 const s=parseState(raw);assert.equal(s.settings.changes,false);assert.equal(s.devices[0].label,'iPhone');
 assert.throws(()=>parseState({...raw,settings:{...raw.settings,asks:1}}));
 assert.equal(KINDS.length,5);
 assert.equal(failure({code:'40001'}).status,409);assert.equal(failure({message:'Too many phones'}).status,422);assert.equal(failure(null).status,503);
 assert.equal(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X)'),'iPhone');
 assert.equal(needsHomeScreen('Mozilla/5.0 (iPhone)',false),true);assert.equal(needsHomeScreen('Mozilla/5.0 (iPhone)',true),false);assert.equal(needsHomeScreen('Android',false),false);
 assert.deepEqual([...keyBytes('AQID')],[1,2,3]);
});

const notice=(id:string,moduleId:string,requiresAction:boolean,readAt:string|null=null)=>({id,moduleId,title:'Update available in App',description:'An action is available.',createdAt:'2026-12-18T00:00:00Z',readAt,requiresAction,route:'/modules/study-rooms'});
test('Needs you lists only things with one action: hosting to confirm, cover asks, unread asks, and one review line',()=>{
 const rows=needsYou({today:'2026-12-18',tomorrow:'2026-12-19',reviewTotal:3,managed:new Set(['m2']),
  notices:[notice('n1','m1',true),notice('n2','m1',false),notice('n3','m1',true,'2026-12-18T01:00:00Z'),notice('n4','m2',true)],
  open:[{key:'s-usher_1',serviceId:'s',dutyId:'usher_1',day:'2026-12-19',start:'19:30',title:'Usher 1',meta:'Third Day · Evening',href:'/modules/worship-duty',offered:false,askedOff:true,startsAt:'',worship:'Third Day',period:'Evening'} as never,
   {key:'s-usher_2',serviceId:'s',dutyId:'usher_2',day:'2026-12-19',start:'19:30',title:'Usher 2',meta:'',href:'',offered:true,askedOff:false} as never],
  items:[{key:'prayer-1',kind:'prayer',source:'Morning Prayer',day:'2026-12-21',start:'07:00',end:'07:30',title:'Host morning prayer',meta:'',prayer:{occurrenceId:'1',confirmed:false}},
   {key:'prayer-2',kind:'prayer',source:'Morning Prayer',day:'2026-12-22',start:'07:00',end:'07:30',title:'Host morning prayer',meta:'',prayer:{occurrenceId:'2',confirmed:true}}]});
 assert.deepEqual(rows.map(r=>r.key),['host-prayer-1','cover-s-usher_1','notice-n1','reviews']);
 assert.equal(rows[1].title,'Can you cover Usher 1?');assert.match(rows[1].detail,/^Tomorrow · 7:30 PM/);
 assert.equal(rows[3].title,'3 items wait for your review');
 assert.ok(!JSON.stringify(rows).includes('askedOff'),'never says who asked off');
});
test('the review card counts per app the member manages, plus member requests',()=>{
 const mod=(id:string,canManage:boolean)=>({id,name:'App '+id,shortName:'A',description:'',accent:'#000000',status:'approved' as const,route:'/modules/app-'+id,canManage});
 const counts=reviewCounts({leadership:2,notices:[notice('a','m1',true),notice('b','m1',true),notice('c','m2',true)],modules:[mod('m1',true),mod('m2',false)]});
 assert.deepEqual(counts.map(c=>[c.name,c.count]),[['Members',2],['App m1',2]]);
 assert.deepEqual(reviewCounts({leadership:0,notices:[],modules:[]}),[]);
});

test('the service worker shows pushed text as is and opens only pages of this app',async()=>{
 const handlers:Record<string,(e:any)=>void>={};const shown:{title:string;options:any}[]=[];const opened:string[]=[];
 runInNewContext(readFileSync('public/sw.js','utf8'),{URL,Request,Response,console,caches:{},fetch:async()=>new Response(''),
  self:{location:{origin:'https://lvz.test'},addEventListener:(n:string,cb:any)=>handlers[n]=cb,
   registration:{showNotification:async(title:string,options:any)=>{shown.push({title,options});}},
   clients:{claim:async()=>{},matchAll:async()=>[],openWindow:async(u:string)=>{opened.push(u);}}}});
 const push=async(data:unknown)=>{let task:Promise<void>|undefined;handlers.push({data:{json:()=>data},waitUntil:(p:Promise<void>)=>task=p});await task;};
 await push({title:'Study Rooms',body:'Your booking in Room 2 moved to 7:00 PM',url:'/modules/study-rooms'});
 await push({title:'X',body:'Y',url:'https://evil.example/'});
 await push({title:'X',body:'Y',url:'//evil.example/'});
 assert.equal(shown[0].title,'Study Rooms');assert.equal(shown[0].options.body,'Your booking in Room 2 moved to 7:00 PM');
 assert.equal(shown[1].options.data.url,'/members');assert.equal(shown[2].options.data.url,'/members');
 await push({title:'Expired title',body:'Expired detail',url:'/modules/study-rooms',tag:'old-tag',expiresAt:Date.now()-1});
 assert.equal(shown.length,4);
 assert.equal(shown[3].title,'LV Zion');
 assert.equal(shown[3].options.body,'Open LV Zion to check for updates.');
 assert.equal(shown[3].options.data.url,'/members');
 assert.equal(shown[3].options.tag,'lvz-expired');
 await push({title:'Current',tag:'lvz-example',expiresAt:Date.now()+60_000});
 assert.equal(shown[4].options.tag,'lvz-example');
 assert.equal(shown[4].options.renotify,false);
 let task:Promise<void>|undefined;
 handlers.notificationclick({notification:{close:()=>{},data:{url:'/modules/study-rooms'}},waitUntil:(p:Promise<void>)=>task=p});await task;
 assert.deepEqual(opened,['https://lvz.test/modules/study-rooms']);
 await push({title:'Work Mission · Sisters',body:'Fictional hosting reminder',url:'/modules/work-mission-prayer?team=sisters'});
 const assigned=shown.at(-1)!.options.data;
 handlers.notificationclick({notification:{close:()=>{},data:assigned},waitUntil:(p:Promise<void>)=>task=p});await task;
 assert.equal(opened.at(-1),'https://lvz.test/modules/work-mission-prayer?team=sisters');
});

test('To review leads leaders to Manage and app-only managers to their app', async ()=>{
 const {reviewDestination}=await import('../../lib/home/needs-you.ts');
 const reviews=[{key:'m1',name:'Announcements',count:0,route:'/modules/announcements'},{key:'m2',name:'Talk',count:2,route:'/talk'}];
 assert.deepEqual(reviewDestination(reviews,true),{href:'/talk'},'a leader with only one app queue goes to that app');
 assert.deepEqual(reviewDestination([...reviews,{key:'members',name:'Members',count:1}],true),{section:'manage'});
 assert.deepEqual(reviewDestination([...reviews,{key:'m3',name:'Mother’s Love',count:1,route:'/modules/mothers-love'}],true),{section:'manage'});
 assert.deepEqual(reviewDestination([],true),{section:'manage'});
 assert.deepEqual(reviewDestination(reviews,false),{href:'/talk'});
 assert.equal(reviewDestination([{key:'members',name:'Members',count:1}],false),null);
});

test('this phone is matched to a listed phone by its key', async ()=>{
 const {endpointKey,parseState}=await import('../../lib/notifications/contract.ts');
 const {createHash}=await import('node:crypto');
 const endpoint='https://web.push.apple.com/QAbc';
 assert.equal(await endpointKey(endpoint),createHash('sha256').update(endpoint).digest('hex').slice(0,16));
 const state=parseState({settings:{reminders:true,asks:true,changes:true,announcements:true,reviews:true,showDetails:true,version:0},
  devices:[{id:'a',label:'Phone',createdAt:'x',lastSentAt:null,key:'<b>'}],manages:false,push:{available:true,publicKey:null}});
 assert.equal(state.devices[0].key,'','an odd key is dropped');
});

test('a turn that has started today is no longer asked about', ()=>{
 const host={key:'prayer-9',kind:'prayer' as const,source:'Morning Prayer',day:'2026-12-18',start:'07:00',end:'07:30',title:'Host morning prayer',meta:'',prayer:{occurrenceId:'9',confirmed:false}};
 const cover={key:'s-usher_1',serviceId:'s',dutyId:'usher_1',day:'2026-12-18',start:'09:00',title:'Usher 1',meta:'',href:'',offered:false} as never;
 const base={notices:[],open:[cover],items:[host],today:'2026-12-18',tomorrow:'2026-12-19',reviewTotal:0};
 assert.deepEqual(needsYou({...base,now:'06:59'}).map(r=>r.key),['host-prayer-9','cover-s-usher_1']);
 assert.deepEqual(needsYou({...base,now:'08:00'}).map(r=>r.key),['cover-s-usher_1']);
 assert.deepEqual(needsYou({...base,now:'09:00'}).map(r=>r.key),[]);
});

test('calendar feed: a whole day is a date with a reminder the evening before',()=>{
 // Las Vegas midnight December 20 to midnight December 21 (UTC-8).
 const text=calendarFeed([{uid,title:'Group picnic',location:null,app:'Our Group',startsAt:'2026-12-20T08:00:00Z',endsAt:'2026-12-21T08:00:00Z',allDay:true}],Date.parse('2026-12-18T00:00:00Z'));
 assert.ok(text.includes('DTSTART;VALUE=DATE:20261220\r\n'));
 assert.ok(text.includes('DTEND;VALUE=DATE:20261221\r\n'));
 assert.ok(text.includes('TRIGGER:-PT6H'));
 assert.ok(!text.includes('DTSTART:2026'));
});

test('calendar responses cannot be reused after a link is revoked',async t=>{
 const {registerHooks}=await import('node:module');
 const stub='data:text/javascript,'+encodeURIComponent(`
  let current=null;
  export const setFeed=value=>{current=value;};
  export const authAdminClient=()=>({rpc:async()=>({data:current})});
  export const calendarLinkEnabled=()=>true;
 `);
 const route=new URL('../../app/api/calendar/[token]/route.ts',import.meta.url).href;
 const hook=registerHooks({resolve(specifier,context,next){
  if(decodeURI(context.parentURL??'')===decodeURI(route)){
   if(specifier.endsWith('/supabase')||specifier.endsWith('/push'))return next(stub,context);
   if(specifier.endsWith('/ics'))return next(specifier+'.ts',context);
  }
  return next(specifier,context);
 }});
 t.after(()=>hook.deregister());

 const {setFeed}=await import(stub);
 const {GET}=await import('../../app/api/calendar/[token]/route.ts');
 const token='1'.repeat(64)+'.ics';
 const request=()=>GET(new Request('https://calendar.example.invalid/api/calendar/'+token),{params:Promise.resolve({token})});
 setFeed([{uid,title:'Fictional duty',app:'Worship Duty',startsAt:'2026-12-20T17:00:00Z',endsAt:'2026-12-20T18:00:00Z',location:null}]);
 const active=await request();
 assert.equal(active.status,200);
 assert.equal(active.headers.get('cache-control'),'private, no-store');
 assert.match(await active.text(),/SUMMARY:Fictional duty/);

 setFeed(null);
 const revoked=await request();
 assert.equal(revoked.status,404);
 assert.equal(revoked.headers.get('cache-control'),'no-store');
 assert.equal(await revoked.text(),'Not found.');
});
