import assert from 'node:assert/strict';
import {test} from 'node:test';
import type Anthropic from '@anthropic-ai/sdk';
import {AREAS} from '../../lib/assistant/areas.ts';
import {AREA_FIELDS,projectArea,type ProjectedArea} from '../../lib/assistant/field-lists.ts';
import {answerQuestion} from '../../lib/assistant/planner.ts';
import {planForLittle,songsForLittle} from '../../lib/assistant/worship-little.ts';

const PRIVATE='Fictional private value';
const own='aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
const other='aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
const room='aaaaaaaa-aaaa-4aaa-8aaa-000000000003';
const day='2026-12-22';
const areaIds=new Set(AREAS.map(a=>a.id));
const stop={stop_reason:'end_turn' as const,content:[{type:'text',text:'All done.',citations:null}] as Anthropic.ContentBlock[]};

test('every Little area has a projection and unfamiliar roots and shapes are closed',()=>{
 assert.deepEqual([...areaIds].sort(),Object.keys(AREA_FIELDS).sort());
 for(const area of areaIds){
  const opaque={unknown:{value:PRIVATE}};
  assert.doesNotMatch(JSON.stringify(projectArea(area,opaque)),/Fictional private value/);
  assert.equal(projectArea(area,PRIVATE),null);
 }
 assert.deepEqual(projectArea('worship-duty',{services:[
  {id:{value:PRIVATE},status:'published',assignments:[{name:[PRIVATE],filled:true}]},
 ]}),{services:[{status:'published',assignments:[{filled:true}]}]});
 assert.equal(songsForLittle({songs:[{private:PRIVATE}]},undefined,day),null);
 assert.equal(planForLittle({roster:[{private:PRIVATE}]}),null);
});

test('Study Rooms keeps own cancellation references and hides competing references and booking text',()=>{
 const input={day,resources:[{id:room,name:'Demo Room',metadata:PRIVATE}],bookings:[
  {id:own,resourceId:room,day,start:600,end:660,mine:true,version:3,detail:PRIVATE,note:PRIVATE},
  {id:other,resourceId:room,day,start:660,end:720,mine:false,version:4,label:PRIVATE,detail:PRIVATE,cancelReason:PRIVATE},
 ],notices:[{kind:'moved',day,reason:PRIVATE,metadata:{detail:PRIVATE}}]};
 assert.deepEqual(projectArea('study-rooms',input),{
  day,resources:[{id:room,name:'Demo Room'}],
  bookings:[{id:own,resourceId:room,day,start:600,end:660,mine:true,version:3},{resourceId:room,day,start:660,end:720,mine:false}],
  notices:[{kind:'moved',day}],
 });
 assert.equal(input.bookings[0].note,PRIVATE,'the server-side result stays intact');
});

test('Worship Duty preserves versions and the assignment and program summaries needed for review',()=>{
 const workspace={memberId:own,availabilityVersion:2,extra:PRIVATE,
  services:[{id:own,version:4,status:'published',assignments:[{dutyId:'usher_1',isMine:true,name:'Demo Member',comment:PRIVATE}]}],
  requests:[{id:own,status:'pending',reason:PRIVATE}],
  programs:[{serviceId:own,version:3,items:[{section:'glory',position:1,songId:other,lyrics:PRIVATE}]}]};
 assert.deepEqual(projectArea('worship-duty',workspace),{
  memberId:own,availabilityVersion:2,
  services:[{id:own,version:4,status:'published',assignments:[{dutyId:'usher_1',isMine:true,name:'Demo Member'}]}],
  requests:[{id:own,status:'pending'}],
  programs:[{serviceId:own,version:3,items:[{section:'glory',position:1,songId:other}]}],
 });
 assert.deepEqual(projectArea('worship-feedback',{notes:[{id:own,status:'new',text:PRIVATE,from:PRIVATE}]}),
  {notes:[{id:own,status:'new'}]});
});

test('Contacts uses its owner-scoped RPC and only sends the nameless agenda shape',async()=>{
 const contacts=AREAS.find(area=>area.id==='contacts')!;
 assert.equal(contacts.read({today:day}).rpc,'contacts_little_agenda_r1');
 assert.equal(contacts.write!({id:own,version:0,requestId:other,operation:'create',data:{name:'Demo Name'}}).rpc,'contacts_little_command_r1');
 const calls:string[]=[];
 let opening:Record<string,unknown>={};
 const row={id:own,title:'Private Contacts activity',href:'/modules/contacts',delivery_enabled:false};
 await answerQuestion({question:'Do I have a follow-up?',page:'/modules/contacts?token=fictional-page-token',history:[],enabled:areaIds,
  rpc:async call=>{calls.push(call.rpc);return {code:null,data:[{...row,title:PRIVATE,href:PRIVATE,delivery_enabled:true,contactId:other,name:PRIVATE,note:PRIVATE,phone:PRIVATE,sharedWith:[PRIVATE]},{id:PRIVATE}]};},
  ai:async frame=>{opening=JSON.parse(String(frame.messages[0].content));return stop;}});
 assert.deepEqual(calls,['contacts_little_agenda_r1']);
 assert.equal(opening.page,'/modules/contacts');
 assert.deepEqual(JSON.parse(String(opening.pageData)),[row]);
});

const protectedFields={
 'group-goals':{activity:[{id:own,note:PRIVATE}],myEntries:[{id:other,note:PRIVATE}]},
 'group-hub':{students:[{id:own,note:PRIVATE}],care:[{id:own,title:PRIVATE,details:PRIVATE}],myContacts:[{id:other,name:PRIVATE}]},
 'gospel-planning':{requests:[{id:own,events:[{kind:'submitted',body:PRIVATE}]}]},
 preaching:{availability:{ranges:[{from:PRIVATE}]},favorites:{places:[PRIVATE]},mine:[{
  id:own,changeReason:PRIVATE,rejectReason:PRIVATE,participants:[{id:own,dayCheck:{answer:PRIVATE},free:PRIVATE}],
  report:{version:2,note:PRIVATE,counts:{fictitious:123}},place:{id:other,label:'Demo Place'},
 }],requests:[{id:own,note:PRIVATE,reason:PRIVATE}]},
} satisfies Partial<Record<ProjectedArea,unknown>>;

test('model tool results exclude fields that were already private and new unknown keys',async()=>{
 for(const [area,input] of Object.entries(protectedFields)){
  let seen='';
  await answerQuestion({question:'What can I work on?',page:null,history:[],enabled:areaIds,
   rpc:async()=>({code:null,data:{...input,unknown:PRIVATE}}),
   ai:async frame=>{
    if(frame.messages.length===1)return {stop_reason:'tool_use',content:[
     {type:'tool_use',name:'read_area',id:'read-test',input:{area}},
    ] as Anthropic.ContentBlock[]};
    const results=frame.messages.at(-1)!.content as Anthropic.ToolResultBlockParam[];
    assert.equal(results[0].is_error,undefined);
    seen=String(results[0].content);
    return stop;
   }});
  assert.doesNotMatch(seen,/Fictional private value|fictitious|unknown|myContacts/);
  assert.match(seen,new RegExp(own));
 }
});

test('Talk retains reply context and counts while files and unrelated links stay out',()=>{
 const message={who:'Demo Member',at:'2026-12-22T18:00:00Z',replies:1,files:2,fileUrls:[PRIVATE],
  latestReplies:[{who:'Demo Reply',text:'The plan starts at 10.',at:'2026-12-22T18:02:00Z',email:PRIVATE}]};
 const input={spaces:[{name:'Demo Team',kind:'department',new:1,forYou:1}],space:{newOnly:true,messages:[message]}};
 assert.deepEqual(projectArea('talk',input),{...input,space:{newOnly:true,messages:[{
  who:message.who,at:message.at,replies:1,files:2,latestReplies:[{who:'Demo Reply',text:'The plan starts at 10.',at:'2026-12-22T18:02:00Z'}],
 }]}});
});

test('Little can prepare an exact cancellation using the projected own room slot',async()=>{
 const command={action:'cancel',bookingId:own,expectedVersion:3,reason:'Schedule changed'};
 const turns=[
  {stop_reason:'tool_use' as const,content:[{type:'tool_use',name:'propose_change',id:'cancel-test',
   input:{area:'study-rooms',summary:'Cancel my room',command},
  }] as unknown as Anthropic.ContentBlock[]},
  stop,
 ];
 const schedule={day,resources:[{id:room,name:'Demo Room'}],bookings:[
  {id:own,resourceId:room,day,start:600,end:660,mine:true,version:3,state:'confirmed',note:PRIVATE},
 ]};
 const calls:string[]=[];
 const result=await answerQuestion({
  question:'Cancel my room',page:'/modules/study-rooms',history:[],enabled:areaIds,
  rpc:async call=>{calls.push(call.rpc);return {code:null,data:schedule};},
  ai:async frame=>{
   assert.doesNotMatch(JSON.stringify(frame),/Fictional private value/);
   return turns.shift()!;
  },
 });
 assert.deepEqual(calls,['study_room_schedule']);
 assert.match(result.proposal?.changes[0].label??'',/Cancel Demo Room.*10:00 AM to 11:00 AM/);
 const validated=result.proposal?.command.validated;
 assert.equal(validated?.rpc,'study_room_command');
 assert.deepEqual(validated?.args.p_command,{...command,requestId:(validated?.args.p_command as {requestId:string}).requestId});
});

test('Members sends no stored email or phone in the page context or a model tool read',async()=>{
 const phone='555-0199',email='private-fixture@example.invalid',name='Demo Member';
 const rpc=async()=>({code:null,data:{
  self:{id:own,name,email,phone},
  contacts:{email,phone},
  directory:[{id:other,name:'Demo Directory Member',email,phone}],
  unassignedMembers:[{id:other,name:'Demo Intake Member',email,phone}],
  onboarding:{requests:[{id:other,name:'Demo Applicant',status:'pending',email,phone}]},
 }});
 let calls=0;
 await answerQuestion({question:'What member information can I see?',page:'/members',history:[],enabled:areaIds,rpc,ai:async frame=>{
  const serialized=JSON.stringify(frame.messages);
  assert.doesNotMatch(serialized,/private-fixture|555-0199|"(?:email|phone|contacts)"\s*:/);
  assert.match(serialized,/Demo Member/);
  if(calls++===0)return {stop_reason:'tool_use',content:[
   {type:'tool_use',name:'read_area',id:'read-members',input:{area:'members'}},
  ] as unknown as Anthropic.ContentBlock[]};
  const result=(frame.messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0];
  const read=JSON.parse(String(result.content));
  assert.equal(read.contacts,undefined);
  assert.deepEqual(read.self,{id:own,name});
  assert.equal(read.onboarding.requests[0].status,'pending');
  return stop;
 }});
 assert.equal(calls,2);
});
