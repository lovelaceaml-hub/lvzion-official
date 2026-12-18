import test from 'node:test';
import assert from 'node:assert/strict';
import type Anthropic from '@anthropic-ai/sdk';
import {handleAssistantRequest} from '../lib/assistant/handler.ts';
import type {RpcClient} from '../lib/assistant/handler.ts';
import {CONFIRM} from '../lib/assistant/planner.ts';
import type {AiRequest,AiResponse} from '../lib/assistant/planner.ts';
import {AREAS} from '../lib/assistant/areas.ts';
// Every app area, three people: an outsider (the module refuses the read), a member (may read and make the
// change) and someone who may read but whose role does not allow the change (the module refuses the save).
// Fictional ids only; no database, network or model.
const id=(n:number)=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const chatId=id(900),proposalId=id(901);
const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
const monday=(()=>{const d=new Date();d.setUTCDate(d.getUTCDate()+((8-d.getUTCDay())%7||7));return d.toISOString().slice(0,10);})();
const soon=new Date(Date.now()+7*86400000).toISOString(),soonEnd=new Date(Date.now()+7*86400000+7200000).toISOString();
const worshipWorkspace=(manage:string[])=>({memberId:id(1),timezone:'America/Los_Angeles',now:new Date().toISOString(),manageDepartments:manage,
 services:[{id:id(10),worship:'Sabbath Day',period:'Morning',startsAt:soon,endsAt:soonEnd,status:'published',version:2,canPlan:false,assignments:[
  {dutyId:'usher_1',filled:true,isMine:true,memberId:id(1),name:'Ana Example',availabilityConflict:false},
  {dutyId:'usher_2',filled:false,isMine:false,memberId:null,name:'',availabilityConflict:null}]}],requests:[],daysOff:[],availabilityVersion:0,programs:[]});

const planData=()=>({now:new Date().toISOString(),department:'Usher Brothers',from:soon.slice(0,8)+'01',to:soon.slice(0,8)+'28',version:1,pairVersion:0,owner:false,
 duties:[{id:'usher_2',label:'Usher #2',kind:'usher',active:true}],defaults:{},pairs:[],
 roster:[{memberId:id(2),name:'Ben Example',active:true,duties:['usher_2'],manualOnly:false,weeklyAway:[],unavailable:[]}],
 services:[{id:id(10),worship:'Sabbath Day',period:'Morning',startsAt:soon,date:soon.slice(0,10),status:'published',version:2,inRange:true,applies:['usher_2'],assignments:{}}]});

type Case={area:string;read:string;write:string;command:Record<string,unknown>};
/** A command each module's own parser accepts, and the database function its route calls. */
const CASES:Case[]=[
 {area:'members',read:'member_workspace',write:'member_command',command:{action:'profile.contacts',payload:{email:'ana@example.invalid',reason:'Updating my email address'}}},
 {area:'worship-duty',read:'worship_workspace_v2',write:'worship_command',command:{op:'request',serviceId:id(10),dutyId:'usher_1',expectedVersion:2}},
 {area:'worship-planning',read:'worship_plan_data',write:'worship_batch',command:{op:'batch',changes:[{serviceId:id(10),dutyId:'usher_2',memberId:id(2),expectedVersion:2}]}},
 {area:'worship-feedback',read:'worship_feedback_read',write:'worship_feedback_command',command:{op:'send',text:'The schedule is easy to read',topic:'schedule'}},
 {area:'study-rooms',read:'study_room_schedule',write:'study_room_command',command:{action:'reserve',resourceId:id(20),day:tomorrow,start:600,end:660,purpose:'other',detail:'Bible study'}},
 {area:'group-goals',read:'group_goals_workspace',write:'group_goals_command',command:{op:'log.save',logId:null,expectedVersion:null,date:tomorrow,preachingTimes:1,preachingMinutes:30,peoplePreached:2,studies:0,fruits:0,note:null}},
 {area:'group-hub',read:'group_hub_workspace',write:'group_hub_command',command:{op:'care.save',careId:null,expectedVersion:null,groupId:id(30),kind:'prayer',aboutMemberId:null,title:'Pray for travel',details:null,visibility:'group'}},
 {area:'gospel-planning',read:'gospel_planning_workspace',write:'gospel_planning_command',command:{action:'plan.save',payload:{week:monday,expected:0,review:'',plan:'Visit two families',nextAction:''}}},
 {area:'preaching',read:'preaching_workspace',write:'preaching_command',command:{action:'session.respond',payload:{id:id(70),expected:1,expectedResponse:0,response:'accepted'}}},
 {area:'guidance-teachers',read:'guidance_teachers_workspace',write:'guidance_teachers_command',command:{op:'assign',serviceId:id(40),expectedVersion:1,location:'main',position:1,memberId:id(1)}},
 {area:'morning-prayer',read:'mpg_live_home',write:'mpg_live_command',command:{expectedVersion:1,action:{type:'volunteer',occurrenceIds:[id(50)]}}},
 {area:'contacts',read:'contacts_little_agenda_r1',write:'contacts_little_command_r1',command:{id:id(60),version:0,operation:'create',data:{name:'Ben Example'}}}
];
const READ_ONLY=[{area:'apps',read:'member_module_home'},{area:'worship-songs',read:'worship_song_book'},{area:'concert',read:'concert_workspace'},{area:'display',read:'display_management_state_r2'},{area:'talk',read:'talk_little'}];
const ALL=new Set(AREAS.map(a=>a.id));

function fakeDb(opts:{denied?:string[];manage?:string[];stored?:unknown}={}){
 const calls:{name:string;args?:Record<string,unknown>}[]=[];const denied=new Set(opts.denied??[]);let proposal:{command:unknown}|null=null;
 const client:RpcClient={rpc:async(name,args)=>{calls.push({name,args});
  if(denied.has(name))return{data:null,error:{code:'42501'}};
  switch(name){
  case 'assistant_begin_v2':return{data:{chatId,questionId:'1',remaining:29,history:[{role:'member',text:String(args?.p_message),at:new Date().toISOString()}]},error:null};
  case 'assistant_reply_v2':proposal=args?.p_proposal as {command:unknown}|null;return{data:{proposalId:proposal?proposalId:null,remaining:29},error:null};
  case 'assistant_answer_v2':return{data:{status:args?.p_answer==='yes'?'running':'declined',claimed:args?.p_answer==='yes',summary:'The change',command:opts.stored??proposal?.command,remaining:29},error:null};
  case 'assistant_settle_v2':return{data:{status:args?.p_code?'failed':'accepted',remaining:29},error:null};
  case 'assistant_release_v2':case 'assistant_note_v2':return{data:{remaining:29},error:null};
  case 'worship_workspace_v2':return{data:worshipWorkspace(opts.manage??[]),error:null};
  case 'contacts_little_command_r1':return{data:{id:args?.p_id,version:1},error:null};
  case 'study_room_schedule':return{data:{day:args?.p_day,resources:[{id:id(20),name:'Room A'}],bookings:[]},error:null};
  case 'worship_plan_data':return{data:planData(),error:null};
  default:return{data:{fictional:name},error:null};
  }}};
 return{client,calls,proposal:()=>proposal};
}
const text=(t:string):AiResponse=>({stop_reason:'end_turn',content:[{type:'text',text:t,citations:null}] as Anthropic.ContentBlock[]});
const use=(name:string,input:Record<string,unknown>,tid='t1'):AiResponse=>({stop_reason:'tool_use',content:[{type:'tool_use',id:tid,name,input,caller:{type:'direct'}}] as unknown as Anthropic.ContentBlock[]});
function script(...turns:AiResponse[]){const seen:AiRequest[]=[];return{seen,ai:async(r:AiRequest)=>{seen.push(structuredClone(r));const next=turns.shift();if(!next)throw new Error('script exhausted');return next;}};}
const lastResult=(r:AiRequest)=>(r.messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0];
const post=(path:string,body:unknown)=>new Request('https://lvz.app/api/assistant/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
const deps=(client:RpcClient,ai:(r:AiRequest)=>Promise<AiResponse>)=>({authorize:async()=>client,readBody:async(r:Request)=>await r.json() as Record<string,unknown>,ai,areas:()=>ALL});
const ask=(db:ReturnType<typeof fakeDb>,s:ReturnType<typeof script>)=>handleAssistantRequest(post('ask',{message:'Please do it'}),'ask',deps(db.client,s.ai)).then(r=>r.json());
const confirm=(db:ReturnType<typeof fakeDb>,answer:'yes'|'no')=>handleAssistantRequest(post('confirm',{proposalId,answer}),'confirm',deps(db.client,script().ai)).then(r=>r.json());

test('every writable area in the registry is covered here',()=>{
 assert.deepEqual(AREAS.filter(a=>a.write).map(a=>a.id).sort(),CASES.map(c=>c.area).sort());
 assert.deepEqual(AREAS.filter(a=>!a.write).map(a=>a.id).sort(),READ_ONLY.map(c=>c.area).sort());
});
for(const c of CASES){
 test(`${c.area}: an outsider can neither read nor get a proposal`,async()=>{
  const db=fakeDb({denied:[c.read]});
  const s=script(use('read_area',{area:c.area,date:tomorrow}),use('propose_change',{area:c.area,summary:'Make the change',command:c.command},'t2'),text('You do not have access to that.'));
  const body=await ask(db,s);
  assert.equal(lastResult(s.seen[1]).is_error,true,'read refused');
  assert.equal(lastResult(s.seen[2]).is_error,true,'proposal refused');
  assert.equal(body.proposal,undefined);assert.ok(!body.reply.includes(CONFIRM));
  assert.equal(db.calls.some(x=>x.name===c.write),false);
 });
 test(`${c.area}: a member gets a proposal; nothing runs before Yes, No runs nothing, Yes runs the module command once`,async()=>{
  const db=fakeDb();
  const s=script(use('read_area',{area:c.area,date:tomorrow}),use('propose_change',{area:c.area,summary:'Make the change',command:c.command},'t2'),text('I will make that change.'));
  const body=await ask(db,s);
  assert.notEqual(lastResult(s.seen[1]).is_error,true,'read allowed');
  assert.equal(body.proposal?.id,proposalId,JSON.stringify(lastResult(s.seen[2])));
  assert.equal(body.proposal.changes[0].area,c.area);assert.ok(body.reply.endsWith(CONFIRM));
  assert.equal(db.calls.some(x=>x.name===c.write),false,'nothing runs before Yes');
  assert.equal((await confirm(db,'no')).saved,false);
  assert.equal(db.calls.some(x=>x.name===c.write),false,'No runs nothing');
  assert.equal((await confirm(db,'yes')).saved,true);
  assert.equal(db.calls.filter(x=>x.name===c.write).length,1);
 });
 test(`${c.area}: when the member's role does not allow the change, the module refuses it on Yes and nothing is saved`,async()=>{
  const db=fakeDb({denied:[c.write],stored:{area:c.area,command:{...c.command,...(c.area==='morning-prayer'?{key:id(70)}:c.area==='worship-duty'||c.area==='worship-planning'?{}:{requestId:id(71)})}}});
  const stored=db.client.rpc;
  db.client.rpc=async(name,args)=>{
   const response=await stored(name,args);
   if(name!=='assistant_answer_v2')return response;
   const result=response.data as {command:{area:string;command:unknown;validated?:unknown}};
   result.command.validated=AREAS.find(a=>a.id===c.area)!.write!(result.command.command);
   return response;
  };
  const yes=await confirm(db,'yes');
  assert.equal(yes.saved,false);assert.match(yes.reply,/permission/);
  assert.equal(db.calls.find(x=>x.name==='assistant_settle_v2')!.args!.p_code,'42501');
 });
}
test('worship duty: a leader may propose an assignment in their department, a member may not',async()=>{
 const assign={op:'assign',serviceId:id(10),dutyId:'usher_2',memberId:id(2),expectedVersion:2};
 const member=fakeDb({manage:[]});const ms=script(use('propose_change',{area:'worship-duty',summary:'Assign Ben',command:assign}),text('Only the leader can.'));
 assert.equal((await ask(member,ms)).proposal,undefined);assert.equal(lastResult(ms.seen[1]).is_error,true);
 const leader=fakeDb({manage:['Usher Brothers']});const ls=script(use('propose_change',{area:'worship-duty',summary:'Assign Ben',command:assign}),text('I will assign Ben.'));
 const body=await ask(leader,ls);
 assert.equal(body.proposal.changes[0].kind,'assign');
});
for(const r of READ_ONLY){
 test(`${r.area}: readable for a member, refused for an outsider, and never proposable`,async()=>{
  const member=fakeDb();const s=script(use('read_area',{area:r.area}),use('propose_change',{area:r.area,summary:'Change',command:{}},'t2'),text('That is read only here.'));
  const body=await ask(member,s);
  assert.notEqual(lastResult(s.seen[1]).is_error,true);assert.equal(lastResult(s.seen[2]).is_error,true);assert.equal(body.proposal,undefined);
  assert.ok(member.calls.some(x=>x.name===r.read));
  const outsider=fakeDb({denied:[r.read]});const o=script(use('read_area',{area:r.area}),text('No access.'));
  await ask(outsider,o);assert.equal(lastResult(o.seen[1]).is_error,true);
 });
}

test('contacts: only creation can pass the assistant command parser',()=>{
 const area=AREAS.find(a=>a.id==='contacts')!;
 const base={id:id(60),version:1,requestId:id(62)};
 assert.equal(area.write!({...base,version:0,operation:'create',data:{name:'Ben Example'}}).rpc,'contacts_little_command_r1');
 for(const [operation,data] of [
  ['interact',{text:'A fictional note',visibility:'collaborators'}],
  ['interact',{text:'A fictional note',visibility:'author'}],
  ['log',{kind:'visit'}],
  ['schedule',{target:id(63),due:new Date().toISOString(),text:'Follow up'}],
  ['complete',{target:id(63)}],
  ['reschedule',{target:id(63),due:new Date().toISOString()}],
  ['cancel-followup',{target:id(63)}],
  ['share',{target:id(63)}],
 ])assert.throws(()=>area.write!({...base,operation,data}),/Open the contact in Contacts/);
});

test('Little saves a song list only as a draft, whatever the model proposes',()=>{
 const area=AREAS.find(a=>a.id==='worship-duty')!;
 const program=(status:string)=>({op:'program',serviceId:'11111111-1111-4111-8111-111111111111',expectedVersion:1,expectedProgramVersion:0,status,items:[]});
 assert.equal(area.write!(program('draft')).rpc,'worship_command');
 assert.throws(()=>area.write!(program('confirmed')),/drafts only/);
});
