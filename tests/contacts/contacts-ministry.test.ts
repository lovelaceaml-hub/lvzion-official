import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {courses} from '../../lib/contacts/courses.ts';
import {counters,courseProgress,progressLine,lessonsLabel,parseLessonInput,activityLine,quietLabel,phoneHref} from '../../lib/contacts/ministry.ts';
import {parseDatabaseCommand,parseListRequest,parseList,parseRecord,parseSettingsRequest,parsePeople} from '../../lib/contacts/server-contract.ts';
const uid=(n:number)=>`00000000-0000-4000-9000-${String(n).padStart(12,'0')}`;
test('three courses match the migration exactly (keys, names and lesson counts)',async()=>{
 const sql=await readFile('supabase/migrations/20261218194500_contacts_ministry.sql','utf8');
 assert.deepEqual(courses.map(c=>[c.key,c.short,c.lessons.length]),[['ea','EA',50],['sm','SM',20],['pa','PA',50]]);
 for(const c of courses)assert.match(sql,new RegExp(`\\('${c.key}','${c.name}','${c.short}',${c.lessons.length},`));
 assert.ok(courses.every(c=>c.lessons.every(t=>t.length>3&&!/[\u2013\u2014]/.test(t))));
});
test('the ten counters follow the old tracker rules',()=>{
 const c=counters([{kind:'call',outcome:'answered',mode:null},{kind:'call',outcome:'no_answer',mode:null},{kind:'call',outcome:'they_called',mode:null},
  {kind:'text',outcome:'no_reply',mode:null},{kind:'text',outcome:'they_texted',mode:null},{kind:'study',outcome:null,mode:'virtual'},{kind:'study',outcome:null,mode:'in_person'},
  {kind:'visit',outcome:null,mode:null},{kind:'church',outcome:null,mode:null}]);
 assert.deepEqual(c,{calls:2,noAnswer:1,texts:1,noReply:1,calledBack:1,textedBack:1,studiesInPerson:1,studiesVirtual:1,met:1,church:1});
});
test('next lesson is the lowest not studied; complete only when every lesson is done',()=>{
 assert.equal(courseProgress('ea',[]).next,1);
 assert.equal(courseProgress('ea',[1,2,4]).next,3);
 const last=courseProgress('sm',[20]);assert.equal(last.complete,false);assert.equal(last.next,1);
 const all=courseProgress('sm',Array.from({length:20},(_,i)=>i+1));assert.equal(all.complete,true);assert.equal(all.next,null);
 assert.equal(courseProgress('pa',[1]).nextTitle,courses[2].lessons[1]);
 assert.equal(progressLine({ea:[1,2,3],sm:[1]}),'EA 3/50 · SM 1/20');assert.equal(progressLine({}),'Not started');
});
test('lesson labels and typed lesson input',()=>{
 assert.equal(lessonsLabel([{course:'ea',lesson:2}]),'EA 2 '+courses[0].lessons[1]);
 assert.equal(lessonsLabel([{course:'ea',lesson:5},{course:'ea',lesson:4},{course:'sm',lesson:1}]),'EA 4, 5 + SM 1');
 assert.deepEqual(parseLessonInput('ea','3, 5-7'),[3,5,6,7]);
 assert.equal(parseLessonInput('sm','21'),null);assert.equal(parseLessonInput('ea','1-20'),null);assert.equal(parseLessonInput('ea','x'),null);assert.equal(parseLessonInput('ea',''),null);
});
test('history lines speak from the reader and never name a phone number',()=>{
 const me=uid(1),base={mode:null,lessons:[],authorName:'Fictional Partner'};
 assert.equal(activityLine({...base,kind:'call',outcome:'no_answer',author:me},'Fictional Ann',me),'You called: no answer');
 assert.equal(activityLine({...base,kind:'call',outcome:'they_called',author:me},'Fictional Ann',me),'Fictional Ann called');
 assert.equal(activityLine({...base,kind:'study',outcome:null,mode:'virtual',lessons:[{course:'ea',lesson:1}],author:uid(2)},'Fictional Ann',me),'Fictional Partner studied EA 1 '+courses[0].lessons[0]+' (online)');
 assert.equal(quietLabel(0),'Today');assert.equal(quietLabel(1),'1 day');assert.equal(quietLabel(9),'9 days');
 assert.equal(phoneHref('tel','(702) 555-0101'),'tel:7025550101');assert.equal(phoneHref('sms',null),null);
});
test('commands for the log, planned studies, phone edits and sharing are parsed strictly',()=>{
 const base={id:uid(1),version:3,requestId:uid(2)};
 assert.deepEqual(parseDatabaseCommand({...base,operation:'log',data:{kind:'study',mode:'virtual',course:'ea',lessons:'1,2',response:'4'}}).p_data,{kind:'study',mode:'virtual',course:'ea',lessons:'1,2',response:'4'});
 assert.deepEqual(parseDatabaseCommand({...base,operation:'edit',data:{phone:''}}).p_data,{phone:''},'edit may clear the phone');
 assert.deepEqual(parseDatabaseCommand({...base,operation:'share',data:{target:uid(3)}}).p_data,{target:uid(3)});
 for(const bad of [{operation:'log',data:{kind:'call'}},{operation:'log',data:{kind:'study',course:'ea'}},{operation:'log',data:{kind:'study',course:'xx',lessons:'1'}},
  {operation:'log',data:{kind:'visit',response:'9'}},{operation:'schedule',data:{target:uid(3),due:new Date().toISOString(),text:'x',kind:'sermon'}},
  {operation:'create',data:{name:'Fictional',phone:''}},{operation:'share',data:{target:uid(3),methods:true}},{operation:'edit',data:{}},{operation:'edit',data:{met_on:'2026-02-30'}}])
  assert.throws(()=>parseDatabaseCommand({...base,version:bad.operation==='create'?0:3,...bad}),String(JSON.stringify(bad)));
});
test('list requests and projections are strict',()=>{
 assert.deepEqual(parseListRequest({}),{p_query:null,p_filter:'open',p_after_name:null,p_after_id:null});
 assert.deepEqual(parseListRequest({query:'ann',filter:'shared',after:{name:'Fictional Ann',id:uid(4)}}),{p_query:'ann',p_filter:'shared',p_after_name:'Fictional Ann',p_after_id:uid(4)});
 assert.throws(()=>parseListRequest({filter:'everyone'}));assert.throws(()=>parseListRequest({after:{name:'x',id:uid(4)}}));assert.throws(()=>parseListRequest({owner:uid(1)}));
 const counts=Object.fromEntries(['open','new','active','paused','closed','archived','all','shared','quiet','dnc'].map(k=>[k,0]));
 const summary={id:uid(5),version:1,name:'Fictional Ann',owner:uid(6),role:'shared',owner_name:'Fictional Owner',lifecycle:'active',preferred:'text',do_not_contact:false,archived:false,phone:'702-555-0101',quiet_days:3,progress:{ea:[1]},shared_count:0,next:null,secret:'SECRET'};
 const list=parseList({member_id:uid(1),can_create:true,quiet_setting:7,counts,contacts:[summary],more:false,extra:'SECRET'});
 assert.equal(list.contacts[0].ownerName,'Fictional Owner');assert.doesNotMatch(JSON.stringify(list),/SECRET/);
 assert.throws(()=>parseList({member_id:uid(1),can_create:true,quiet_setting:7,counts,contacts:[{...summary,progress:{zz:[1]}}],more:false}));
 const rec=parseRecord({...summary,met_at:null,met_with:null,met_on:null,created_at:new Date().toISOString(),activity_total:0,activities:[],notes:[],follow_ups:[],phone_changes:[],shares:[],private:'SECRET'});
 assert.doesNotMatch(JSON.stringify(rec),/SECRET/);
 assert.equal(parseSettingsRequest({}),null);assert.equal(parseSettingsRequest({quietDays:10}),10);assert.throws(()=>parseSettingsRequest({quietDays:61}));
 assert.throws(()=>parsePeople([{id:uid(1),name:'Fictional',email:'SECRET'}]),'the people list may carry only id and name');
});
