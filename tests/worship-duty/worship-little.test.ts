import test from 'node:test';
import assert from 'node:assert/strict';
import type Anthropic from '@anthropic-ai/sdk';
import {handleAssistantRequest,type RpcClient} from '../../lib/assistant/handler.ts';
import {CONFIRM,outcomeText,type AiRequest,type AiResponse} from '../../lib/assistant/planner.ts';
import {AREAS} from '../../lib/assistant/areas.ts';
import {planCheck,planForLittle,repeatedSongs,songsForLittle,REPEAT_DAYS} from '../../lib/assistant/worship-little.ts';
// Little's planning in Worship Duty (thread A1 Slice 5): song picks with the repeat warning (sl-s03), month drafts
// checked against the leader's plan, and feedback. Fictional ids and names only; no database, network or model.
const id=(n:number)=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const sid=(n:number)=>`cccccccc-cccc-4ccc-8ccc-${String(n).padStart(12,'0')}`;
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const ago=(n:number)=>{const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
const soon=new Date(Date.now()+5*86400000).toISOString(),soonEnd=new Date(Date.now()+5*86400000+7200000).toISOString();
const song=(n:number,category:string,last:string|null,times=last?3:0)=>({id:sid(n),key:String(n).padStart(3,'0'),code:String(n).padStart(3,'0'),title:`Made Up Song ${n}`,seconds:180,category,active:true,times,last});
const songBook={now:new Date().toISOString(),canEdit:false,lyrics:0,songs:[
 song(1,'Praise',ago(3)),song(2,'Praise',ago(200)),song(3,'Praise',null),song(4,'Praise',ago(45)),song(5,'Praise',ago(20)),song(6,'Praise',ago(90)),
 song(7,'Thanks',ago(25)),song(8,'Thanks',ago(10)),song(9,'Thanks',ago(400))]};

test('the song book Little reads is small: recent songs, matches and rested songs',()=>{
 const v=songsForLittle(songBook,'praise',today) as {sungRecently:{id:string}[];matches:{id:string}[];restedSuggestions:{id:string;last:string|null}[];categories:string[]};
 assert.deepEqual(v.sungRecently.map(s=>s.id),[sid(1),sid(8),sid(5),sid(7)]);
 assert.equal(v.matches.length,6);
 assert.ok(!v.restedSuggestions.some(s=>[sid(1),sid(5),sid(7),sid(8)].includes(s.id)));
 assert.equal(v.restedSuggestions[0].last,null);
 assert.deepEqual(v.categories,['Praise','Thanks']);
 assert.equal((songsForLittle(songBook,'7',today) as {matches:{id:string}[]}).matches[0].id,sid(7));
 assert.equal(songsForLittle({not:'a book'},undefined,today),null);
});

test(`a song sung in the last ${REPEAT_DAYS} days is pointed out with three rested songs of its category`,()=>{
 const items=[{section:'preparation' as const,position:1,songId:sid(1)},{section:'preparation' as const,position:2,songId:sid(3)},{section:'glory' as const,position:1,songId:sid(8)},{section:'thanks' as const,position:1,songId:sid(7)}];
 const r=repeatedSongs(items,songBook,today);
 assert.deepEqual(r.map(x=>[x.songId,x.days]),[[sid(1),3],[sid(8),10]]);
 assert.deepEqual(r[0].alternatives.map(a=>a.id),[sid(2),sid(6),sid(4)],'oldest first, never the chosen song 3, never recent ones');
 assert.deepEqual(r[1].alternatives.map(a=>a.id),[sid(9)]);
 assert.deepEqual(repeatedSongs(items,null,today),[]);
});

const plan=(over:Record<string,unknown>={})=>({now:new Date().toISOString(),department:'Usher Brothers',from:today.slice(0,8)+'01',to:today.slice(0,8)+'28',version:1,pairVersion:0,owner:false,
 duties:[{id:'usher_1',label:'Usher #1',kind:'usher',active:true},{id:'usher_2',label:'Usher #2',kind:'usher',active:true}],defaults:{},pairs:[],
 roster:[{memberId:id(1),name:'Ana Example',active:true,duties:['usher_1','usher_2'],manualOnly:false,weeklyAway:[],unavailable:[]},
  {memberId:id(2),name:'Ben Example',active:true,duties:['usher_1'],manualOnly:false,weeklyAway:[],unavailable:[id(10)]}],
 services:[{id:id(10),worship:'Sabbath Day',period:'Morning',startsAt:soon,date:soon.slice(0,10),status:'published',version:4,inRange:true,applies:['usher_1','usher_2'],assignments:{usher_1:id(2)}},
  {id:id(11),worship:'Third Day',period:'Evening',startsAt:new Date(Date.now()-3600000).toISOString(),date:today,status:'published',version:1,inRange:true,applies:['usher_1'],assignments:{}}],...over});

test('a month draft is offered only when it fits what the leader read',()=>{
 const c=(over:Record<string,unknown>)=>[{serviceId:id(10),dutyId:'usher_2',memberId:id(1),expectedVersion:4,...over}];
 const ok=planCheck(c({}),plan());
 assert.ok('changes' in ok);assert.match(ok.changes[0].label,/^Usher #2, .*: Ana Example$/);
 assert.match((planCheck(c({expectedVersion:3}),plan()) as {error:string}).error,/version/);
 assert.match((planCheck(c({memberId:id(2)}),plan()) as {error:string}).error,/does not take/);
 assert.match((planCheck(c({dutyId:'usher_1',memberId:id(2)}),plan()) as {error:string}).error,/away/);
 assert.match((planCheck(c({serviceId:id(11),dutyId:'usher_1',expectedVersion:1}),plan()) as {error:string}).error,/started/);
 assert.match((planCheck(c({memberId:id(9)}),plan()) as {error:string}).error,/not in this department/);
 assert.ok('changes' in planCheck(c({memberId:null}),plan()));
 assert.match((planCheck(c({}),{}) as {error:string}).error,/Read worship-planning/);
 const v=planForLittle(plan()) as {services:{id:string;serving:{dutyId:string;name:string|null}[]}[];people:{name:string}[]};
 assert.deepEqual(v.services[0].serving,[{dutyId:'usher_1',name:'Ben Example'},{dutyId:'usher_2',name:null}]);
 assert.equal(v.people.length,2);
});

const workspace={memberId:id(1),timezone:'America/Los_Angeles',now:new Date().toISOString(),manageDepartments:['Usher Brothers'],
 services:[{id:id(10),worship:'Sabbath Day',period:'Morning',startsAt:soon,endsAt:soonEnd,status:'published',version:4,canPlan:true,assignments:[]}],requests:[],daysOff:[],availabilityVersion:0,programs:[]};
const ALL=new Set(AREAS.map(a=>a.id));
function fakeDb(denied:string[]=[]){
 const calls:{name:string;args?:Record<string,unknown>}[]=[];let proposal:{command:unknown;changes:{kind:string;label:string}[]}|null=null;
 const client:RpcClient={rpc:async(name,args)=>{calls.push({name,args});
  if(denied.includes(name))return{data:null,error:{code:'42501'}};
  switch(name){
  case 'assistant_begin_v2':return{data:{chatId:id(900),questionId:'1',remaining:29,history:[{role:'member',text:String(args?.p_message),at:new Date().toISOString()}]},error:null};
  case 'assistant_reply_v2':proposal=args?.p_proposal as typeof proposal;return{data:{proposalId:proposal?id(901):null,remaining:29},error:null};
  case 'worship_workspace_v2':return{data:workspace,error:null};
  case 'worship_song_book':return{data:songBook,error:null};
  case 'worship_plan_data':return{data:plan(),error:null};
  default:return{data:{},error:null};
  }}};
 return{client,calls,proposal:()=>proposal};
}
const use=(name:string,input:Record<string,unknown>,tid='t1'):AiResponse=>({stop_reason:'tool_use',content:[{type:'tool_use',id:tid,name,input,caller:{type:'direct'}}] as unknown as Anthropic.ContentBlock[]});
const text=(t:string):AiResponse=>({stop_reason:'end_turn',content:[{type:'text',text:t,citations:null}] as Anthropic.ContentBlock[]});
function script(...turns:AiResponse[]){const seen:AiRequest[]=[];return{seen,ai:async(r:AiRequest)=>{seen.push(structuredClone(r));const next=turns.shift();if(!next)throw new Error('script exhausted');return next;}};}
const result=(r:AiRequest)=>(r.messages.at(-1)!.content as Anthropic.ToolResultBlockParam[])[0];
const ask=(db:ReturnType<typeof fakeDb>,s:ReturnType<typeof script>,page='/modules/worship-duty')=>handleAssistantRequest(new Request('https://lvz.app/api/assistant/ask',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message:'Help me pick songs',page})}),'ask',
 {authorize:async()=>db.client,readBody:async(r:Request)=>await r.json() as Record<string,unknown>,ai:s.ai,areas:()=>ALL}).then(r=>r.json());

test('Little offers a song plan with a warning for a repeat, and says which songs rested',async()=>{
 const program={op:'program',serviceId:id(10),expectedVersion:4,expectedProgramVersion:0,status:'draft',items:[{section:'preparation',position:1,songId:sid(1)},{section:'preparation',position:2,songId:sid(3)}]};
 const db=fakeDb();
 const s=script(use('read_area',{area:'worship-songs',query:'Praise'}),use('propose_change',{area:'worship-duty',summary:'Plan two songs',command:program},'t2'),text('I drafted two songs.'));
 const body=await ask(db,s);
 const read=JSON.parse(String(result(s.seen[1]).content));
 assert.ok(Array.isArray(read.sungRecently)&&!('songs' in read),'Little reads the small view');
 assert.equal(body.proposal.changes[0].kind,'program');
 assert.match(body.proposal.changes[0].label,/Save a draft of the songs for .*: 2 songs/);
 assert.equal(body.proposal.changes[1].kind,'warning');
 assert.match(body.proposal.changes[2].label,/preparation 1: 001 Made Up Song 1/);
 assert.match(body.proposal.changes[3].label,/preparation 2: 003 Made Up Song 3/);
 assert.match(body.proposal.changes[1].label,/^001 Made Up Song 1 was sung 3 days ago; less recent in the same category: 002/);
 assert.match(String(result(s.seen[2]).content),/Sung recently, tell the member/);
 assert.ok(body.reply.endsWith(CONFIRM));
 assert.equal(db.calls.filter(c=>c.name==='worship_song_book').length,1,'the book read once');
 assert.equal(db.calls.some(c=>c.name==='worship_command'),false);
});

test('without access to the song book, Little cannot offer an unnamed song',async()=>{
 const db=fakeDb(['worship_song_book']);
 const program={op:'program',serviceId:id(10),expectedVersion:4,expectedProgramVersion:0,status:'draft',items:[{section:'preparation',position:1,songId:sid(1)}]};
 const s=script(use('propose_change',{area:'worship-duty',summary:'Plan a song',command:program}),text('Drafted.'));
 const body=await ask(db,s);
 assert.equal(body.proposal,undefined);
 assert.match(String(result(s.seen[1]).content),/cannot read their titles/);
});

test('a leader gets a month draft only after reading the plan; a member is refused by the module',async()=>{
 const batch={op:'batch',changes:[{serviceId:id(10),dutyId:'usher_2',memberId:id(1),expectedVersion:4}]};
 const early=fakeDb();const e=script(use('propose_change',{area:'worship-planning',summary:'Fill Usher #2',command:batch}),text('Let me read first.'));
 assert.equal((await ask(early,e)).proposal,undefined);assert.match(String(result(e.seen[1]).content),/Read worship-planning/);
 const db=fakeDb();const s=script(use('read_area',{area:'worship-planning',query:'Usher Brothers'}),use('propose_change',{area:'worship-planning',summary:'Fill Usher #2',command:batch},'t2'),text('Ana takes Usher #2.'));
 const body=await ask(db,s);
 assert.equal(body.proposal.changes[0].label.endsWith('Ana Example'),true);
 const call=db.calls.find(c=>c.name==='worship_plan_data')!;
 assert.equal(call.args!.p_department,'Usher Brothers');assert.match(String(call.args!.p_from),/-01$/);
 const outsider=fakeDb(['worship_plan_data']);const o=script(use('read_area',{area:'worship-planning',query:'Usher Brothers'}),text('No access.'));
 await ask(outsider,o);assert.equal(result(o.seen[1]).is_error,true);
 const area=AREAS.find(a=>a.id==='worship-duty')!;
 assert.throws(()=>area.write!(batch),'a batch never goes through the member area');
});

test('feedback through Little is marked as such and thanks the member on Yes',()=>{
 const area=AREAS.find(a=>a.id==='worship-feedback')!;
 const call=area.write!({op:'send',text:'  The new schedule is clear  ',topic:'schedule',requestId:id(5)});
 assert.deepEqual(call,{rpc:'worship_feedback_command',args:{p_command:{op:'send',text:'The new schedule is clear',topic:'schedule',requestId:id(5),via:'little'}}});
 assert.throws(()=>area.write!({op:'send',text:'ok',requestId:id(5)}));
 assert.throws(()=>area.write!({op:'mark',id:id(5),status:'done'}));
 assert.equal(outcomeText('accepted',null,'Send feedback','owner'),'Sent. Thank you, the app owner will read it.');
 assert.equal(outcomeText('declined',null,'Send feedback','owner'),'Okay, I did not send it.');
});
