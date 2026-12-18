import test from 'node:test';
import assert from 'node:assert/strict';
import {aroundService,parseDisplayNotices,parseDisplayServices,parseDisplaySlides,slidePlayable,slideSeconds,SERVICE_MARGIN_MS} from '../../lib/continuous-display/live-contract.ts';
import {parseDisplaySnapshotR2} from '../../lib/continuous-display/operations.ts';
// Church Display finish (one app plan B2). Fictional data only.
const service={startsAt:'2026-12-19T17:00:00Z',endsAt:'2026-12-19T19:00:00Z',name:'Sabbath Day Worship',label:'Morning',place:'Main Sanctuary',departments:['Worship','Media']};
test('notices and serving slides, and the Mother\'s Love service length',()=>{
 const slides=parseDisplaySlides([
  {id:'news-1',kind:'notices',style:'editorial',title:'Announcements',duration:20},
  {id:'serve-1',kind:'serving',style:'editorial',title:'Serving today',duration:15},
  {id:'ml-1',kind:'mothers-love',style:'editorial',title:"The Words of Mother's Love",duration:60,serviceDuration:300},
 ]);
 assert.equal(slides.length,3);
 const bad=(slide:Record<string,unknown>,message:RegExp)=>assert.throws(()=>parseDisplaySlides([{id:'x-1',style:'editorial',title:'T',...slide}]),message);
 bad({kind:'notices',duration:121},/8 to 120 seconds/);
 bad({kind:'serving',duration:61},/8 to 60 seconds/);
 bad({kind:'notices',duration:20,rows:[]},/Unknown or private/);
 bad({kind:'rooms',duration:20,serviceDuration:60},/Only the Mother's Love slide/);
 bad({kind:'mothers-love',duration:60,serviceDuration:901},/Around services/);
});
test('around services: an hour before until an hour after, on the server clock',()=>{
 const services={date:'2026-12-19',services:[service]};
 const start=Date.parse(service.startsAt),end=Date.parse(service.endsAt);
 assert.equal(aroundService(services,start-SERVICE_MARGIN_MS-1),false);
 assert.equal(aroundService(services,start-SERVICE_MARGIN_MS),true);
 assert.equal(aroundService(services,end+SERVICE_MARGIN_MS-1),true);
 assert.equal(aroundService(services,end+SERVICE_MARGIN_MS),false);
 assert.equal(aroundService(null,start),false);
 const [ml]=parseDisplaySlides([{id:'ml-1',kind:'mothers-love',style:'editorial',title:'ML',duration:60,serviceDuration:300}]);
 assert.equal(slideSeconds(ml,services,start),300);
 assert.equal(slideSeconds(ml,services,start-3*3600000),60);
 assert.equal(slideSeconds({...ml,serviceDuration:undefined},services,start),60);
});
test('empty notices and finished services are skipped, other slides always play',()=>{
 const [news,serve,text]=parseDisplaySlides([
  {id:'news-1',kind:'notices',style:'editorial',title:'A',duration:20},
  {id:'serve-1',kind:'serving',style:'editorial',title:'S',duration:15},
  {id:'text-1',kind:'announcement',style:'editorial',title:'T',body:'B',duration:15}]);
 const end=Date.parse(service.endsAt);
 assert.equal(slidePlayable(news,{notices:{items:[]}},end),false);
 assert.equal(slidePlayable(news,{notices:null},end),false);
 assert.equal(slidePlayable(news,{notices:{items:[{id:'aaaaaaaa-1',title:'Choir practice',body:null}]}},end),true);
 assert.equal(slidePlayable(serve,{services:{date:'2026-12-19',services:[service]}},end-1),true);
 assert.equal(slidePlayable(serve,{services:{date:'2026-12-19',services:[service]}},end),false);
 assert.equal(slidePlayable(text,{},end),true);
 // A service from yesterday evening, sent for the Mother's Love length, never fills today's serving board.
 assert.equal(slidePlayable(serve,{services:{date:'2026-12-20',services:[service]}},end-1),false);
});
test('the TV accepts announcements and services only in their safe shapes, never names',()=>{
 assert.deepEqual(parseDisplayNotices({items:[{id:'aaaaaaaa-1111',title:'Choir practice',body:'Saturday 3 PM'}]})?.items.length,1);
 assert.throws(()=>parseDisplayNotices({items:[{id:'aaaaaaaa-1111',title:'T',body:null,author:'Someone'}]}),/Invalid announcement/);
 assert.throws(()=>parseDisplayNotices({items:[{id:'aaaaaaaa-1111',title:'T',body:null,link:'https://example.test'}]}),/Invalid announcement/);
 assert.equal(parseDisplayServices({date:'2026-12-19',services:[service]})?.services[0].departments.length,2);
 assert.throws(()=>parseDisplayServices({date:'2026-12-19',services:[{...service,members:['Someone']}]}),/Invalid service/);
 assert.throws(()=>parseDisplayServices({date:'2026-12-19',services:[{...service,endsAt:service.startsAt}]}),/Invalid service/);
 const now=Date.now(),base={paired:true,screen:'Lobby',version:3,serverTime:new Date(now).toISOString(),leaseUntil:new Date(now+30000).toISOString(),
  slides:[{id:'news-1',kind:'notices',style:'editorial',title:'Announcements',duration:20}],operatingHours:[],overrideSlideId:null,overrideUntil:null,motionMode:'standard',rooms:null,mothersLove:null};
 // An older server answer without the new fields still parses, and gains no new fields: the TV route spreads the
 // parsed snapshot, and a TV still on the previous release refuses any field it does not know.
 assert.deepEqual(Object.keys(parseDisplaySnapshotR2(base)).sort(),Object.keys(base).sort());
 const full=parseDisplaySnapshotR2({...base,notices:{items:[{id:'aaaaaaaa-1111',title:'Choir',body:null}]},services:{date:'2026-12-19',services:[service]}});
 assert.equal(full.notices?.items[0].title,'Choir');assert.equal(full.services?.services.length,1);
 assert.throws(()=>parseDisplaySnapshotR2({...base,release:'x'}),/Unexpected private/);
});
test('the new sources read once a minute, and a failed read shows nothing',async t=>{
 const {registerHooks}=await import('node:module');
 const hook=registerHooks({resolve(specifier,context,resolve){
  return resolve(specifier,specifier==='server-only'?{...context,conditions:[...context.conditions,'react-server']}:context);
 }});
 t.after(()=>hook.deregister());
 const {tvNotices,tvServices}=await import('../../lib/server/display-sources.ts');
 const now=Date.parse('2026-12-19T18:00:00Z');
 let reads=0;
 const read=async()=>{reads++;return{items:[{id:'aaaaaaaa-1111',title:'Choir',body:null}]};};
 const [a,b]=await Promise.all([tvNotices(now,read),tvNotices(now+1000,read)]);
 assert.equal(reads,1);assert.deepEqual(a,b);
 assert.equal(await tvNotices(now+60000,async()=>{throw Error('down');}),null);
 assert.equal(await tvNotices(now+120000,async()=>({items:[{id:'aaaaaaaa-1111',title:'Choir',body:null,author:'Someone'}]})),null);
 assert.equal((await tvServices(now,async()=>({date:'2026-12-19',services:[service]})))?.services.length,1);
 // A list for another day is never shown as today's.
 assert.equal(await tvServices(now+60000,async()=>({date:'2026-12-18',services:[service]})),null);
});
