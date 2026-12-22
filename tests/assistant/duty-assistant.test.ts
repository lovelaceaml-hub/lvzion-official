import type {ToolResult} from '../../lib/assistant/planner.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {handleAssistantRequest} from '../../lib/assistant/handler.ts';
import type {RpcClient} from '../../lib/assistant/handler.ts';
import {CONFIRM} from '../../lib/assistant/planner.ts';
import type {AiRequest,AiResponse} from '../../lib/assistant/planner.ts';
import {AREAS,areaForPage} from '../../lib/assistant/areas.ts';
import type {Workspace} from '../../lib/worship-duty/api-contract.ts';
// Fictional data only. No network, database or model is used.
const me='44444444-4444-4444-8444-000000000101';
const svc='dddddddd-dddd-4ddd-8ddd-000000000001',room='eeeeeeee-eeee-4eee-8eee-000000000001';
const chatId='cccccccc-cccc-4ccc-8ccc-000000000001',proposalId='bbbbbbbb-bbbb-4bbb-8bbb-000000000001';
const soon=new Date(Date.now()+7*86400000).toISOString(),soonEnd=new Date(Date.now()+7*86400000+7200000).toISOString();
const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
const ALL=new Set(AREAS.map(a=>a.id));
const workspace=(manage:string[]=[]):Workspace=>({memberId:me,timezone:'America/Los_Angeles',now:new Date().toISOString(),manageDepartments:manage as Workspace['manageDepartments'],
 services:[{id:svc,worship:'Sabbath Day',period:'Morning',startsAt:soon,endsAt:soonEnd,status:'published',version:3,canPlan:false,assignments:[
  {dutyId:'usher_1',filled:true,isMine:true,memberId:me,name:'Ana Example',availabilityConflict:false},
  {dutyId:'presider',filled:true,isMine:false,memberId:null,name:'Assigned member',availabilityConflict:null}]}],
 requests:[],daysOff:[],availabilityVersion:0,programs:[]});
type Call={name:string;args?:Record<string,unknown>};

/** A fake member session: module reads and commands succeed or are refused like the database would. */
function fakeDb(opts:{ws?:Workspace;remaining?:number;limit?:boolean;denied?:string[];stored?:unknown}={}){
 const calls:Call[]=[];const remaining=opts.remaining??29;const denied=new Set(opts.denied??[]);
 let storedProposal:unknown=null;
 const client:RpcClient={rpc:async(name,args)=>{calls.push({name,args});
  if(denied.has(name))return{data:null,error:{code:'42501'}};
  switch(name){
  case 'assistant_begin_v2':if(opts.limit)return{data:null,error:{code:'LVZ29'}};return{data:{chatId,questionId:'1',remaining,history:[{role:'member',text:String(args?.p_message),at:new Date().toISOString()}]},error:null};
  case 'assistant_release_v2':return{data:{remaining:remaining+1},error:null};
  case 'assistant_reply_v2':storedProposal=args?.p_proposal;return{data:{proposalId:args?.p_proposal?proposalId:null,remaining},error:null};
  case 'assistant_answer_v2':return{data:{status:args?.p_answer==='yes'?'running':'declined',claimed:args?.p_answer==='yes',summary:'Book Room A',command:opts.stored??(storedProposal as {command:unknown})?.command,remaining},error:null};
  case 'assistant_settle_v2':return{data:{status:args?.p_code?'failed':'accepted',remaining},error:null};
  case 'assistant_note_v2':return{data:null,error:null};
  case 'assistant_chat_list':return{data:{recent:[{id:chatId,title:'Today',updatedAt:new Date().toISOString()}],archived:[{id:proposalId,title:'Old',updatedAt:new Date(Date.now()-5*86400000).toISOString()}],remaining},error:null};
  case 'worship_workspace_v2':return{data:opts.ws??workspace(),error:null};
  case 'study_room_schedule':return{data:{day:args?.p_day,today:tomorrow,nowMinute:0,open:600,close:1380,step:30,horizon:4,startGrace:20,ready:true,bookingsOpen:true,firstDay:null,resources:[{id:room,name:'Room A',kind:'room',active:true}],bookings:[],blocks:[]},error:null};
  case 'study_room_command':case 'worship_command':return{data:{ok:true},error:null};
  default:return{data:null,error:{code:'XX000'}};
  }}};
 return{client,calls,stored:()=>storedProposal as {summary:string;command:{area:string;command:Record<string,unknown>}}|null};
}
const text=(t:string):AiResponse=>({stop_reason:'end_turn',content:[{type:'text',text:t}]});
const use=(name:string,input:Record<string,unknown>,id='t1'):AiResponse=>({stop_reason:'tool_use',content:[{type:'tool_use',id,name,input}]});
/** Replays model turns in order and records what the model was shown. */
function script(...turns:AiResponse[]){const seen:AiRequest[]=[];return{seen,ai:async(r:AiRequest)=>{seen.push(structuredClone(r));const next=turns.shift();if(!next)throw new Error('script exhausted');return next;}};}
const toolResults=(r:AiRequest)=>(r.messages.at(-1)!.content as ToolResult[]);
const post=(path:string,body:unknown)=>new Request('https://lvz.app/api/assistant/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
const deps=(client:RpcClient,ai:(r:AiRequest)=>Promise<AiResponse>,areas=ALL)=>({authorize:async()=>client,readBody:async(r:Request)=>await r.json() as Record<string,unknown>,ai,areas:()=>areas});
const booking={action:'reserve',resourceId:room,day:tomorrow,start:600,end:660,purpose:'other',detail:'Bible study with a friend'};

test('study rooms: a proposal is stored, nothing is booked until Yes, and Yes books through the member session',async()=>{
 const db=fakeDb();
 const s=script(use('read_area',{area:'study-rooms',date:tomorrow}),use('propose_change',{area:'study-rooms',summary:'Book Room A tomorrow 10 to 11 AM',command:booking},'t2'),text('I will book Room B from 3 to 4 PM. Do you want to confirm this action?'));
 const res=await handleAssistantRequest(post('ask',{message:'Book me a room tomorrow at 10',page:'/modules/study-rooms'}),'ask',deps(db.client,s.ai));
 assert.equal(res.status,200);const body=await res.json();
 assert.equal(body.proposal.id,proposalId);assert.equal(body.proposal.changes[0].area,'study-rooms');
 assert.equal(body.reply.split(CONFIRM).length,2,'confirmation asked exactly once');
 assert.doesNotMatch(body.reply,/Room B|3 to 4/);
 assert.match(body.proposal.changes[0].label,/Reserve Room A.*10:00 AM to 11:00 AM/);
 assert.match(body.proposal.changes[1].label,/Bible study with a friend/);
 assert.equal(db.calls.some(c=>c.name==='study_room_command'),false,'nothing booked before Yes');
 const stored=db.stored()!;assert.equal(stored.command.area,'study-rooms');assert.match(String(stored.command.command.requestId),/^[0-9a-f-]{36}$/);
 // The page's area was read up front, as the member.
 assert.ok(JSON.parse(String(s.seen[0].messages[0].content)).pageData.includes('Room A'));
 // No: nothing booked.
 const no=await(await handleAssistantRequest(post('confirm',{proposalId,answer:'no'}),'confirm',deps(db.client,s.ai))).json();
 assert.equal(no.saved,false);assert.equal(db.calls.some(c=>c.name==='study_room_command'),false);
 // Yes: the module's own command runs once with the same idempotency key.
 const yes=await(await handleAssistantRequest(post('confirm',{proposalId,answer:'yes'}),'confirm',deps(db.client,s.ai))).json();
 assert.equal(yes.saved,true);
 const run=db.calls.filter(c=>c.name==='study_room_command');assert.equal(run.length,1);
 assert.equal((run[0].args!.p_command as {requestId:string}).requestId,stored.command.command.requestId);
});
test('study rooms: an area the member cannot read cannot be proposed, and a refused save is reported',async()=>{
 const db=fakeDb({denied:['study_room_schedule']});
 const s=script(use('propose_change',{area:'study-rooms',summary:'Book Room A',command:booking}),text('You do not have access to Study Rooms.'));
 const body=await(await handleAssistantRequest(post('ask',{message:'Book a room'}),'ask',deps(db.client,s.ai))).json();
 assert.equal(body.proposal,undefined);assert.ok(!body.reply.includes(CONFIRM));
 const r=toolResults(s.seen[1])[0];assert.equal(r.is_error,true);assert.match(String(r.content),/access/);
 // A stored proposal whose save the database refuses marks it failed and says so.
 const command={...booking,requestId:crypto.randomUUID()};
 const validated=AREAS.find(a=>a.id==='study-rooms')!.write!(command);
 const refused=fakeDb({denied:['study_room_command'],stored:{area:'study-rooms',command,validated}});
 const yes=await(await handleAssistantRequest(post('confirm',{proposalId,answer:'yes'}),'confirm',deps(refused.client,s.ai))).json();
 assert.equal(yes.saved,false);assert.match(yes.reply,/permission/);
 assert.equal(refused.calls.find(c=>c.name==='assistant_settle_v2')!.args!.p_code,'42501');
});
test('a command the module parser rejects, or a read-only area, never becomes a proposal',async()=>{
 const db=fakeDb();
 const s=script(use('propose_change',{area:'study-rooms',summary:'Book',command:{action:'reserve',resourceId:'not-a-room'}}),use('propose_change',{area:'concert',summary:'Register me',command:{}},'t2'),text('I could not do that.'));
 const body=await(await handleAssistantRequest(post('ask',{message:'Book'}),'ask',deps(db.client,s.ai))).json();
 assert.equal(body.proposal,undefined);
 assert.equal(toolResults(s.seen[1])[0].is_error,true);assert.equal(toolResults(s.seen[2])[0].is_error,true);
 // A tampered stored command for an unknown area is refused before any module call.
 const tampered=fakeDb({stored:{area:'admin',command:{}}});
 const yes=await(await handleAssistantRequest(post('confirm',{proposalId,answer:'yes'}),'confirm',deps(tampered.client,s.ai))).json();
 assert.equal(yes.saved,false);assert.deepEqual(tampered.calls.map(c=>c.name),['assistant_answer_v2','assistant_settle_v2','assistant_note_v2']);
});
test("worship duty: the member cannot propose a change to someone else's duty or another department",async()=>{
 const db=fakeDb();
 const s=script(
  use('propose_change',{area:'worship-duty',summary:'Remove presider',command:{op:'request',serviceId:svc,dutyId:'presider',expectedVersion:3}}),
  use('propose_change',{area:'worship-duty',summary:'Assign',command:{op:'assign',serviceId:svc,dutyId:'presider',memberId:null,expectedVersion:3}},'t2'),
  use('propose_change',{area:'worship-duty',summary:'Take me off Usher #1',command:{op:'request',serviceId:svc,dutyId:'usher_1',expectedVersion:3}},'t3'),
  text('I will ask your leader to replace you as Usher #1.'));
 const body=await(await handleAssistantRequest(post('ask',{message:'Take me off'}),'ask',deps(db.client,s.ai))).json();
 assert.equal(toolResults(s.seen[1])[0].is_error,true);assert.equal(toolResults(s.seen[2])[0].is_error,true);
 assert.deepEqual(body.proposal.changes.map((c:{kind:string})=>c.kind),['request']);
 assert.equal(db.calls.some(c=>c.name==='worship_command'),false);
});
test('the 31st question is refused with 429 before the model is called',async()=>{
 const db=fakeDb({limit:true});const s=script();
 const res=await handleAssistantRequest(post('ask',{message:'one more'}),'ask',deps(db.client,s.ai));
 assert.equal(res.status,429);const body=await res.json();
 assert.equal(body.code,'limit');assert.equal(body.remaining,0);assert.match(body.error,/30 questions/);assert.equal(s.seen.length,0);
});
test('an AI failure gives the question back and saves nothing',async()=>{
 const db=fakeDb();
 const res=await handleAssistantRequest(post('ask',{message:'hello'}),'ask',deps(db.client,async()=>{throw new Error('down');}));
 assert.equal(res.status,503);assert.ok(db.calls.some(c=>c.name==='assistant_release_v2'));assert.equal(db.calls.some(c=>c.name==='assistant_reply_v2'),false);
});
test('areas switched off for the deployment are not offered to the model',async()=>{
 const db=fakeDb();const s=script(text('Hello.'));
 await handleAssistantRequest(post('ask',{message:'hi',page:'/modules/contacts'}),'ask',deps(db.client,s.ai,new Set(['study-rooms'])));
 const tools=s.seen[0].tools;const read=tools.find(t=>t.name==='read_area')!;
 assert.deepEqual((read.input_schema.properties as {area:{enum:string[]}}).area.enum,['study-rooms']);
 assert.equal(JSON.parse(String(s.seen[0].messages[0].content)).pageArea,undefined);
 assert.equal(areaForPage('/modules/worship-duty/setup',ALL)?.id,'worship-duty');
});
test('chat list returns recent and archived with remaining',async()=>{
 const db=fakeDb();
 const body=await(await handleAssistantRequest(new Request('https://lvz.app/api/assistant/chats'),'chats',deps(db.client,script().ai))).json();
 assert.equal(body.recent.length,1);assert.equal(body.archived.length,1);assert.equal(body.remaining,29);
});
test('wrong methods, query strings and bad input are refused before any database call',async()=>{
 const db=fakeDb();const d=deps(db.client,script().ai);
 assert.equal((await handleAssistantRequest(new Request('https://lvz.app/api/assistant/ask'),'ask',d)).status,405);
 for(const bad of [{message:''},{message:'x',extra:1},{message:'x',chatId:'nope'},{message:'x',page:'https://evil.example'},{message:'x',page:'/a b'}])
  assert.equal((await handleAssistantRequest(post('ask',bad),'ask',d)).status,400,JSON.stringify(bad));
 assert.equal((await handleAssistantRequest(post('confirm',{proposalId,answer:'maybe'}),'confirm',d)).status,400);
 assert.equal(db.calls.length,0);
});

test('Yes and No outcomes read the way the Assistant design shows them',async()=>{
 const command={op:'request',serviceId:svc,dutyId:'usher_1',expectedVersion:3};
 const request={area:'worship-duty',command,validated:AREAS.find(a=>a.id==='worship-duty')!.write!(command)};
 const yes=await(await handleAssistantRequest(post('confirm',{proposalId,answer:'yes'}),'confirm',deps(fakeDb({stored:request}).client,script().ai))).json();
 assert.equal(yes.reply,'Sent. Your leader will see the request in Manage.');assert.equal(yes.saved,true);
 const no=await(await handleAssistantRequest(post('confirm',{proposalId,answer:'no'}),'confirm',deps(fakeDb({stored:request}).client,script().ai))).json();
 assert.equal(no.reply,'Okay, I did not send it.');assert.equal(no.saved,false);
 const room=await(await handleAssistantRequest(post('confirm',{proposalId,answer:'no'}),'confirm',deps(fakeDb({stored:{area:'study-rooms',command:booking}}).client,script().ai))).json();
 assert.equal(room.reply,'Okay, I did not save it.');
});
test('topics come only from the member\'s own Worship view and are left out when Worship is off',async()=>{
 const ws=workspace(['Worship']);
 ws.requests=[{id:'ffffffff-ffff-4fff-8fff-000000000001',serviceId:svc,dutyId:'presider',isMine:false,status:'pending',stale:false}];
 const db=fakeDb({ws});
 const body=await(await handleAssistantRequest(new Request('https://lvz.app/api/assistant/chats'),'chats',deps(db.client,script().ai))).json();
 assert.deepEqual(body.topics.map((t:{title:string})=>t.title),['Change request waiting','You serve '+new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',weekday:'long'}).format(new Date(soon))]);
 assert.equal(body.topics[0].flag,'Needs you');assert.deepEqual(body.topics.map((t:{kind:string})=>t.kind),['reminder','reminder']);assert.ok(body.topics.every((t:{ask:string})=>t.ask.length>0));
 assert.equal(JSON.stringify(body.topics).includes('Ana Example'),false,'no names in topics');
 const off=fakeDb({ws});
 const none=await(await handleAssistantRequest(new Request('https://lvz.app/api/assistant/chats'),'chats',deps(off.client,script().ai,new Set(['study-rooms'])))).json();
 assert.deepEqual(none.topics,[]);assert.equal(off.calls.some(c=>c.name==='worship_workspace_v2'),false);
 const denied=await(await handleAssistantRequest(new Request('https://lvz.app/api/assistant/chats'),'chats',deps(fakeDb({denied:['worship_workspace_v2']}).client,script().ai))).json();
 assert.deepEqual(denied.topics,[]);assert.equal(denied.recent.length,1);
});
test('server text uses the Little Assistant name',async()=>{
 const s=script(text('Hi, I am Little.'));
 await handleAssistantRequest(post('ask',{message:'Who are you?'}),'ask',deps(fakeDb().client,s.ai));
 assert.match(s.seen[0].system,/^You are Little Assistant inside lvz\.app: always here to lend a little help\. Your personal name is Little/);
 assert.doesNotMatch(s.seen[0].system,/Duty Assistant/);
 const limit=await(await handleAssistantRequest(post('ask',{message:'x'}),'ask',deps(fakeDb({limit:true}).client,script().ai))).json();
 assert.match(limit.error,/Little Assistant/);
 const down=await(await handleAssistantRequest(post('ask',{message:'x'}),'ask',deps(fakeDb().client,async()=>{throw new Error('down');}))).json();
 assert.match(down.error,/^Little Assistant/);
});

test('a valid but different command is refused before the module runs',async()=>{
 const command={...booking,requestId:crypto.randomUUID()};
 const stored={area:'study-rooms',command:{...command,end:690},validated:AREAS.find(a=>a.id==='study-rooms')!.write!(command)};
 const db=fakeDb({stored});
 const response=await handleAssistantRequest(post('confirm',{proposalId,answer:'yes'}),'confirm',deps(db.client,script().ai));
 assert.equal((await response.json()).saved,false);
 assert.equal(db.calls.some(call=>call.name==='study_room_command'),false);
});

test('retry after losing the module response never runs the command twice',async()=>{
 const command={...booking,requestId:crypto.randomUUID()};
 const stored={area:'study-rooms',command,validated:AREAS.find(a=>a.id==='study-rooms')!.write!(command)};
 let claimed=false,attempts=0;
 const db=fakeDb({stored});
 const client:RpcClient={rpc:async(name,args)=>{
  if(name==='assistant_answer_v2'){
   const repeated=claimed;
   claimed=true;
   return{data:{status:'running',claimed:!repeated,repeated,command:stored,remaining:29},error:null};
  }
  if(name==='study_room_command'){attempts++;throw new Error('Connection closed after submitting');}
  return db.client.rpc(name,args);
 }};
 const confirm=()=>handleAssistantRequest(post('confirm',{proposalId,answer:'yes'}),'confirm',deps(client,script().ai));
 const interrupted=await confirm();
 assert.equal(interrupted.status,503);
 assert.match((await interrupted.json()).error,/could not verify/);
 assert.equal((await confirm()).status,409);
 assert.equal(attempts,1);
});

test('an interrupted reply can return only the reservation for that question',async()=>{
 const db=fakeDb({denied:['assistant_reply_v2']});
 const response=await handleAssistantRequest(post('ask',{message:'Find my next duty'}),'ask',deps(db.client,script(text('Check Worship Duty.')).ai));
 assert.equal(response.status,403);
 const released=db.calls.find(call=>call.name==='assistant_release_v2');
 assert.deepEqual(released?.args,{p_chat:chatId,p_question:'1'});
});

test('pilot access requires one explicit valid membership and fails closed',async()=>{
 const {assistantAccess}=await import('../../lib/assistant/pilot.ts');
 assert.equal(assistantAccess({},me),'denied');
 assert.equal(assistantAccess({LVZ_ASSISTANT_PILOT_MEMBER_ID:me},me),'pilot');
 assert.equal(assistantAccess({LVZ_ASSISTANT_PILOT_MEMBER_ID:me},chatId),'denied');
 assert.equal(assistantAccess({LVZ_ASSISTANT_PILOT_MEMBER_ID:'any'},'any'),'denied');
 assert.equal(assistantAccess({LVZ_ASSISTANT_ACCESS_MODE:'typo',LVZ_ASSISTANT_PILOT_MEMBER_ID:me},me),'denied');
});

test('pilot answers both areas while refusing out-of-scope reads and any proposal',async()=>{
 const db=fakeDb();
 const pilot={...db.client,readOnlyPilot:true};
 const s=script(use('read_area',{area:'talk'},'t1'),use('propose_change',{area:'study-rooms',command:booking},'t2'),
  use('read_area',{area:'study-rooms',date:tomorrow},'t3'),use('read_area',{area:'worship-duty'},'t4'),text('All rooms are reserved.'));
 const res=await handleAssistantRequest(post('ask',{message:'When do I serve and is a room open?',page:'/modules/worship-duty'}),'ask',deps(pilot,s.ai));
 assert.equal(res.status,200);assert.match(res.headers.get('cache-control')??'',/no-store/);
 const answer=await res.json();
 assert.equal(answer.proposal,undefined);
 assert.match(answer.reply,/Your published duties.*Usher/s);
 assert.match(answer.reply,/Open for new reservations.*Room A/s);
 assert.doesNotMatch(answer.reply,/All rooms are reserved/);
 assert.deepEqual(s.seen[0].tools.map(t=>t.name),['read_area']);
 const schema=s.seen[0].tools[0].input_schema.properties as {area:{enum:string[]}};
 assert.deepEqual(schema.area.enum,['worship-duty','study-rooms']);
 assert.equal(toolResults(s.seen[1])[0].is_error,true);
 assert.equal(toolResults(s.seen[2])[0].is_error,true);
 assert.match(String(toolResults(s.seen[3])[0].content),/"status":"open"/);
 assert.doesNotMatch(JSON.stringify(s.seen),/Room A/);
 const opening=String(s.seen[0].messages[0].content);
 assert.match(opening,/usher_1/);
 assert.doesNotMatch(opening,/Ana Example|Assigned member|presider|44444444/);
 assert.deepEqual(db.calls.map(c=>c.name),['assistant_begin_v2','worship_workspace_v2','study_room_schedule','worship_workspace_v2','assistant_reply_v2']);
 assert.equal(db.calls.at(-1)?.args?.p_proposal,null);
});

test('pilot cannot confirm an existing suggestion and does not send earlier chats',async()=>{
 const db=fakeDb();const pilot={readOnlyPilot:true,rpc:async(name:string,args?:Record<string,unknown>)=>{
  const result=await db.client.rpc(name,args);
  if(name==='assistant_begin_v2'&&result.data&&typeof result.data==='object')
   return {...result,data:{...result.data,history:[{role:'member',text:'Old private chat entry',at:soon},{role:'member',text:'New question',at:soon}]}};
  return result;
 }};
 const s=script(text('Ask about your schedule.'));
 const yes=await handleAssistantRequest(post('confirm',{proposalId,answer:'yes'}),'confirm',deps(pilot,s.ai));
 assert.equal(yes.status,403);assert.equal((await yes.json()).code,'read_only');
 assert.equal(db.calls.length,0);
 await handleAssistantRequest(post('ask',{message:'New question',page:'/modules/contacts'}),'ask',deps(pilot,s.ai));
 assert.doesNotMatch(JSON.stringify(s.seen),/Old private chat entry|\/modules\/contacts/);
 assert.deepEqual(db.calls.map(c=>c.name),['assistant_begin_v2','assistant_reply_v2']);
});

test('pilot verifies duties server-side and keeps the duty catalog out of model requests',async()=>{
 const ws=workspace();
 ws.duties=[{id:'usher_1',label:'Entrance usher',department:'usher'},
  {id:'presider',label:'Unrelated custom label',department:'worship'}];
 for(const page of ['/modules/worship-duty',undefined]){
  const db=fakeDb({ws});
  const claim=text('I booked the room.');
  const s=page?script(claim):script(use('read_area',{area:'worship-duty'}),claim);
  const body=await(await handleAssistantRequest(post('ask',{message:'When do I serve?',page}),'ask',
   deps({...db.client,readOnlyPilot:true},s.ai))).json();
  assert.match(body.reply,/Your published duties.*Entrance usher/s);
  assert.doesNotMatch(body.reply,/booked|Unrelated/);
  assert.doesNotMatch(JSON.stringify(s.seen),/Unrelated custom label|Entrance usher/);
  assert.equal(db.calls.filter(c=>c.name==='worship_workspace_v2').length,1);
  assert.equal(db.calls.at(-1)?.args?.p_text,body.reply);
 }
});

test('pilot never passes through a model confirmation without a verified read',async()=>{
 for(const denied of [false,true]){
  const db=fakeDb({denied:denied?['worship_workspace_v2']:[]});
  const claim=text('I booked the room.');
  const s=denied?script(use('read_area',{area:'worship-duty'}),claim):script(claim);
  const body=await(await handleAssistantRequest(post('ask',{message:'Book a room'}),'ask',
   deps({...db.client,readOnlyPilot:true},s.ai))).json();
  assert.doesNotMatch(body.reply,/I booked|Your published duties, Las Vegas time|No upcoming published duties/);
  assert.match(body.reply,denied?/could not verify/:/cannot make changes/);
  assert.equal(body.proposal,undefined);
  assert.equal(db.calls.at(-1)?.args?.p_proposal,null);
  assert.equal(db.calls.some(c=>c.name.endsWith('_command')),false);
 }
});
