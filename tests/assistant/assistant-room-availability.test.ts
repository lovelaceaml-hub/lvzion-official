import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readRoomsAvailability} from '../../lib/assistant/room-availability.ts';
import {answerQuestion,type Ai,type AiRequest,type AiResponse} from '../../lib/assistant/planner.ts';

const today='2026-12-22';
const room={id:'fixture-room-id',name:'Demo Room',kind:'room',active:true};
const spare={id:'fixture-spare-id',name:'Demo Spare',kind:'room',active:true};
const base={day:today,today,nowMinute:620,open:600,close:720,step:30,horizon:4,
 ready:true,bookingsOpen:true,firstDay:null,startGrace:20,resources:[room],bookings:[],blocks:[]};
const lookup=(data:unknown)=>async()=>({data,code:null});
const read=(data:unknown)=>readRoomsAvailability(today,today,lookup(data));

test('the shared Rooms grid honors grace and excludes inactive rooms, holds, ended bookings and closures',async()=>{
 const held={id:'private-hold-id',resourceId:spare.id,resourceIds:[room.id,spare.id],day:today,start:630,end:660,
  state:'confirmed',hold:true,label:'Fictional member',detail:'Fictional purpose',note:'Fictional note'};
 const rooms={...base,resources:[room,spare,{id:'fixture-inactive-id',name:'Inactive room',kind:'room',active:false}],bookings:[
  held,{...held,id:'fixture-ended-id',start:660,end:690,state:'ended',hold:false},
  {...held,id:'fixture-cancelled-id',start:600,end:630,state:'cancelled'},
 ],blocks:[{start:690,end:720,resourceId:room.id,label:'Private closure'},{start:690,end:720,label:'Global closure'}]};
 const opening=await read(rooms);
 assert.equal(opening.status,'open');
 assert.match(opening.text,/Demo Room at 10:00 AM to 10:30 AM/);
 assert.match(opening.text,/Demo Spare at 10:00 AM to 10:30 AM/);
 assert.doesNotMatch(opening.text,/Inactive|private|Fictional|11:00 AM/);
 assert.equal((await read({...rooms,nowMinute:621})).status,'empty');
 assert.equal((await read({...rooms,startGrace:0})).status,'empty');
});

test('readiness, pause and first date override physically free slots',async()=>{
 for(const [data,status] of [
  [{...base,ready:false},'not-ready'],
  [{...base,bookingsOpen:false},'paused'],
  [{...base,firstDay:'2026-12-24'},'starts-later'],
 ] as const){
  const checked=await read(data);
  assert.equal(checked.status,status);
  assert.doesNotMatch(checked.text,/Demo Room at/);
 }
 assert.match((await read({...base,firstDay:'2026-12-24'})).text,/Dec 24, 2026/);
});

test('bad dates never silently look up today; rejected dates report the schedule window',async()=>{
 const queried:string[]=[];
 const rpc=async(day:string)=>{
  queried.push(day);
  return day===today?{data:base,code:null}:{data:null,code:'22023'};
 };
 for(const bad of ['2026-02-31','next date',null,12])assert.equal((await readRoomsAvailability(bad,today,rpc)).status,'invalid');
 assert.deepEqual(queried,[]);
 const outside=await readRoomsAvailability('2026-12-26',today,rpc);
 assert.equal(outside.status,'window');
 assert.match(outside.text,/Dec 22, 2026 through Dec 25, 2026/);
 assert.deepEqual(queried,['2026-12-26',today]);
});

test('incomplete or mismatched schedules fail closed',async()=>{
 for(const data of [
  {...base,ready:undefined},{...base,startGrace:undefined},{...base,firstDay:undefined},{...base,bookingsOpen:undefined},
  {...base,day:'2026-12-23'},{...base,horizon:undefined},{...base,bookings:undefined},{...base,blocks:null},
  {...base,resources:[{...room,active:undefined}]},
  {...base,bookings:[{id:'fixture',resourceId:room.id,day:today,start:600,end:630,state:'unknown'}]},
 ])assert.equal((await read(data)).status,'unavailable');
});

const falseAnswer={stop_reason:'end_turn',content:[{type:'text',text:'Fictional model says booking is available.'}]} as AiResponse;
test('the Rooms tool shows deterministic paused status without private notes',async()=>{
 const fixture={...base,bookingsOpen:false,notices:[{reason:'Private note'}]};
 const frames:AiRequest[]=[];
 const finish:Ai=async frame=>{frames.push(structuredClone(frame));return falseAnswer;};
 const options={question:'Is a room free?',history:[],
  enabled:new Set(['study-rooms']),now:new Date('2026-12-22T18:20:00Z'),rpc:lookup(fixture)};
 const turn:AiResponse={stop_reason:'tool_use',content:[{
  type:'tool_use',id:'fixture',name:'read_area',input:{area:'study-rooms',date:today},
 }] as unknown as AiResponse['content']};
 const page=await answerQuestion({...options,page:'/modules/study-rooms',ai:async frame=>frame.messages.length===1?turn:finish(frame)});
 const follow=await answerQuestion({...options,page:null,ai:async frame=>frame.messages.length===1?turn:finish(frame)});
 assert.equal(page.reply,follow.reply);
 assert.match(page.reply,/reservations are paused/);
 const seen=JSON.stringify(frames);
 assert.doesNotMatch(seen,/Private note|Private chat/);
 assert.match(seen,/paused/);
 const invalid=await answerQuestion({...options,page:'/modules/study-rooms',ai:async frame=>frame.messages.length===1?
  {...turn,content:[{...turn.content[0],input:{area:'study-rooms',date:'2026-02-31'}}] as AiResponse['content']}:finish(frame)});
 assert.match(invalid.reply,/Choose a valid Study Rooms date/);
});

const dutyFixture={
 memberId:'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',timezone:'America/Los_Angeles',now:'2026-12-22T18:20:00Z',
 services:[{
  id:'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',worship:'Sabbath Day',period:'Morning',
  startsAt:'2026-12-23T18:00:00Z',endsAt:'2026-12-23T19:00:00Z',status:'published',version:1,canPlan:false,
  assignments:[
   {dutyId:'usher_1',isMine:true,filled:true,memberId:'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',name:'Fictional own name',availabilityConflict:null},
   {dutyId:'presider',isMine:false,filled:true,memberId:null,name:'Fictional other name',availabilityConflict:null},
  ],
 }],requests:[],programs:[],manageDepartments:[],daysOff:[],availabilityVersion:0,
};
const fromRooms='/modules/study-rooms',fromDuty='/modules/worship-duty';
const dutyRead={area:'worship-duty'};
const roomsRead={area:'study-rooms',date:today};
async function crossArea(page:string,question:string,reads:Record<string,unknown>[],rooms:unknown=base){
 const turns:AiResponse[]=[{stop_reason:'tool_use',content:reads.map((input,i)=>({
  type:'tool_use',id:'fixture-'+i,name:'read_area',input,
 })) as unknown as AiResponse['content']},falseAnswer];
 const answer=await answerQuestion({page,question,history:[],enabled:new Set(['study-rooms','worship-duty']),
  now:new Date(dutyFixture.now),
  rpc:async call=>({data:call.rpc==='study_room_schedule'?rooms:dutyFixture,code:null}),
  ai:async()=>turns.shift()!,
 });
 assert.doesNotMatch(answer.reply,/Fictional model|Fictional own name|Fictional other name|presider/i);
 return answer.reply;
}

test('a Rooms-only request from Duty returns only verified room facts',async()=>{
 const reply=await crossArea(fromDuty,'Is a room open today?',[roomsRead]);
 assert.match(reply,/Open for new reservations.*Demo Room/s);
 assert.doesNotMatch(reply,/Usher|published duties/);
});

test('mixed requests preserve Duty beside verified open, paused, and invalid Rooms results',async()=>{
 const question='When do I serve and is a room open?';
 for(const [context,requests,rooms,message] of [
  [fromRooms,[dutyRead,roomsRead],base,/Open for new reservations.*Demo Room/s],
  [fromDuty,[roomsRead,dutyRead],{...base,bookingsOpen:false},/reservations are paused/],
  [fromRooms,[{...roomsRead,date:'2026-02-31'},dutyRead],base,/Choose a valid Study Rooms date/],
 ] as const){
  const reply=await crossArea(context,question,[...requests],rooms);
  assert.match(reply,/Your published duties.*Usher/s);
  assert.match(reply,message);
  if(rooms!==base||requests.some(request=>'date' in request&&request.date==='2026-02-31'))assert.doesNotMatch(reply,/Demo Room at/);
 }
});

test('mixed Rooms and other app questions keep the other answer beside verified room facts', async()=>{
 const turn:AiResponse={stop_reason:'tool_use',content:[
  {type:'tool_use',id:'rooms',name:'read_area',input:{area:'study-rooms',date:today}},
  {type:'tool_use',id:'apps',name:'read_area',input:{area:'apps'}},
 ]};
 const replies:AiResponse[]=[turn,{stop_reason:'end_turn',content:[{type:'text',text:'You can open Study Rooms from Apps.'}]}];
 const answer=await answerQuestion({page:null,question:'Where do I go and is a room open?',history:[],
  enabled:new Set(['study-rooms','apps']),now:new Date(dutyFixture.now),
  rpc:async call=>({data:call.rpc==='study_room_schedule'?base:{apps:[]},code:null}),
  ai:async()=>replies.shift()!,
 });
 assert.match(answer.reply,/You can open Study Rooms from Apps\..*Open for new reservations.*Demo Room/s);
});
