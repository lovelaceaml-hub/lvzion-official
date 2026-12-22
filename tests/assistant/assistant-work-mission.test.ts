import assert from 'node:assert/strict';
import {test} from 'node:test';
import {answerQuestion,proposalCall,type AiRequest,type AiResponse,type MemberRpc} from '../../lib/assistant/planner.ts';
import {createAssistantTransport} from '../../lib/assistant/client.ts';
import {handleAssistantRequest,type RpcClient} from '../../lib/assistant/handler.ts';
import {WORK_MISSION_PATH,type WorkMissionTeam} from '../../lib/assistant/work-mission.ts';
import type {RpcCall} from '../../lib/assistant/areas.ts';

const now=new Date('2027-01-01T20:00:00Z');
const enabled=new Set(['morning-prayer']);
const id='aaaaaaaa-aaaa-4aaa-8aaa-000000000001',proposalId='aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
const sisterDateId='aaaaaaaa-aaaa-4aaa-8aaa-000000000003';
const workspace=(team?:WorkMissionTeam)=>({
 version:3,capabilities:team==='sisters'?['view_schedule']:['view_schedule','manage_schedule'],
 occurrences:[{id:team==='sisters'?sisterDateId:id,date:team==='sisters'?'2027-01-05':'2027-01-04',meetingUrl:'https://zoom.example.invalid/private'}],
 joinUrl:'https://zoom.example.invalid/another',
});
const use=(name:string,input:unknown):AiResponse=>({stop_reason:'tool_use',content:[{type:'tool_use',id:'tool-1',name,input}]});
function scripted(...turns:AiResponse[]){
 const seen:AiRequest[]=[];
 return {seen,ai:async(request:AiRequest)=>{seen.push(structuredClone(request));return turns.shift()??{stop_reason:'end_turn' as const,content:[{type:'text' as const,text:'See Work Mission.'}]};}};
}
function fixture(workMissionTeams=true){
 const calls:RpcCall[]=[];
 const rpc:MemberRpc=async call=>{calls.push(call);return {data:workspace(call.workMissionTeam),code:null};};
 const ask=(script:ReturnType<typeof scripted>,page:string|null=WORK_MISSION_PATH)=>
  answerQuestion({question:'Check Morning Prayer',page,history:[],enabled,now,workMissionTeams,rpc,ai:script.ai});
 return {ask,calls};
}

test('split page reads both labeled schedules, and a follow-up uses the selected team and date',async()=>{
 const f=fixture(),s=scripted(use('read_area',{area:'morning-prayer',team:'sisters',date:'2027-01-03'}));
 await f.ask(s);
 assert.deepEqual(f.calls.map(call=>[call.workMissionTeam,call.args.p_from]),[
  ['brothers','2027-01-01'],['sisters','2027-01-01'],['sisters','2027-01-03'],
 ]);
 const first=JSON.parse(String(s.seen[0].messages[0].content));
 const read=JSON.parse(first.pageData);
 assert.deepEqual(read.teams.map((row:{label:string;data:{occurrences:{date:string}[]}})=>[row.label,row.data.occurrences[0].date]),
  [['Brothers','2027-01-04'],['Sisters','2027-01-05']]);
 assert.doesNotMatch(JSON.stringify(s.seen),/zoom\.example|meetingUrl|joinUrl/);
});

test('team deep links keep only the validated team query and prefer that schedule',async()=>{
 const f=fixture(),s=scripted();
 await f.ask(s,WORK_MISSION_PATH+'?team=sisters&private=fictional-secret');
 assert.deepEqual(f.calls.map(call=>call.workMissionTeam),['sisters']);
 assert.match(String(s.seen[0].messages[0].content),/workMissionPageTeam.*sisters/);
 assert.doesNotMatch(JSON.stringify(s.seen),/fictional-secret/);
 let body:unknown;
 const transport=createAssistantTransport(async(_url,options)=>{
  body=JSON.parse(String(options?.body));
  return Response.json({reply:'Example',chatId:id,remaining:29});
 });
 await transport.ask('What is next?',undefined,WORK_MISSION_PATH+'?team=sisters&private=fictional-secret');
 assert.deepEqual(body,{message:'What is next?',page:WORK_MISSION_PATH+'?team=sisters'});
});

const schedule={expectedVersion:3,action:{type:'schedule',occurrenceId:id,mode:'verify'}};
test('split changes require an explicit, readable and authorized team; cards and validated commands bind it',async()=>{
 for(const team of [undefined,'invalid','sisters']){
  const f=fixture();
  const s=scripted(use('propose_change',{area:'morning-prayer',summary:'Confirm date',command:{...schedule,team}}));
  assert.equal((await f.ask(s)).proposal,undefined);
 }
 const wrongTarget=fixture();
 const crossTeam=scripted(use('propose_change',{area:'morning-prayer',summary:'Confirm date',
  command:{...schedule,team:'brothers',action:{...schedule.action,occurrenceId:sisterDateId}}}));
 assert.equal((await wrongTarget.ask(crossTeam)).proposal,undefined);
 const f=fixture(),s=scripted(use('propose_change',{area:'morning-prayer',summary:'Confirm date',command:{...schedule,team:'brothers'}}));
 const result=await f.ask(s);
 assert.match(result.proposal!.summary,/Brothers/);
 assert.match(result.proposal!.changes[0].label,/Brothers/);
 assert.equal(f.calls.every(call=>call.rpc==='mpg_live_home'),true);
 const stored=result.proposal!.command;
 assert.equal(proposalCall(stored,enabled,true).workMissionTeam,'brothers');
 assert.throws(()=>proposalCall({...stored,command:{...schedule,team:'sisters',key:id}},enabled,true));
 assert.throws(()=>proposalCall(stored,enabled,false));
});

test('single-series mode uses legacy RPC arguments and never accepts a scoped proposal',async()=>{
 const f=fixture(false),s=scripted(use('propose_change',{area:'morning-prayer',summary:'Confirm date',command:schedule}));
 const reply=await f.ask(s,WORK_MISSION_PATH+'?team=brothers');
 assert.deepEqual(f.calls,[{rpc:'mpg_live_home',args:{p_from:'2027-01-01',p_to:'2027-01-15'}}]);
 assert.equal(proposalCall(reply.proposal!.command,enabled).workMissionTeam,undefined);
 assert.throws(()=>proposalCall(reply.proposal!.command,enabled,true));
 const scoped=scripted(use('propose_change',{area:'morning-prayer',summary:'Confirm date',command:{...schedule,team:'brothers'}}));
 assert.equal((await f.ask(scoped)).proposal,undefined);
});

test('HTTP confirmation keeps the team on the member RPC and allows an authority refusal',async()=>{
 const f=fixture(),s=scripted(use('propose_change',{area:'morning-prayer',summary:'Confirm date',command:{...schedule,team:'brothers'}}));
 const {proposal}=await f.ask(s);
 const writes:unknown[][]=[];
 const client:RpcClient={workMissionTeams:true,rpc:async(name,args,team)=>{
  switch(name){
  case 'assistant_answer_v2':return {data:{status:'running',claimed:true,command:proposal!.command},error:null};
  case 'mpg_live_command':writes.push([name,args,team]);return {data:null,error:{code:'42501'}};
  case 'assistant_settle_v2':
   assert.equal(args?.p_code,'42501');
   return {data:{status:'failed'},error:null};
  default:return {data:null,error:null};
  }
 }};
 const request=new Request('https://lvz.app/api/assistant/confirm',{method:'POST',body:JSON.stringify({proposalId,answer:'yes'})});
 const reply=await handleAssistantRequest(request,'confirm',{authorize:async()=>client,areas:()=>enabled,ai:s.ai,readBody:r=>r.json()});
 assert.equal((await reply.json()).saved,false);
 assert.deepEqual(writes,[['mpg_live_command',proposal!.command.validated.args,'brothers']]);
});

test('an oversized team does not hide the other team or expose unsupported fields',async()=>{
 const s=scripted();
 await answerQuestion({question:'Check both teams',page:WORK_MISSION_PATH,history:[],enabled,now,workMissionTeams:true,ai:s.ai,
  rpc:async ({workMissionTeam:team})=>({code:null,data:team==='brothers'?
   {...workspace(team),occurrences:[{id,date:'2027-01-04',eventLabel:'Fictional label '.repeat(1300)}]}:workspace(team)}),
 });
 const opening=JSON.parse(String(s.seen[0].messages[0].content));
 const [brothers,sisters]=JSON.parse(opening.pageData).teams;
 assert.equal(brothers.label,'Brothers');
 assert.match(brothers.error,/too large/);
 assert.equal(sisters.data.occurrences[0].date,'2027-01-05');
});
