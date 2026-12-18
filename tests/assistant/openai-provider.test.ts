import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LITTLE_OPENAI_MODEL,makeOpenAi} from '../../lib/assistant/openai.ts';
import {assistantProvider} from '../../lib/assistant/provider-config.ts';
import {answerQuestion} from '../../lib/assistant/planner.ts';

test('Select OpenAI for the LVZ secret, preserve legacy selection and fail closed',()=>{
 assert.equal(assistantProvider({OPENAI_API_KEY:'fixture',ANTHROPIC_API_KEY:'other'}),'openai');
 assert.equal(assistantProvider({ANTHROPIC_API_KEY:'other'}),'anthropic');
 assert.equal(assistantProvider({LVZ_ASSISTANT_PROVIDER:'openai',ANTHROPIC_API_KEY:'other'}),null);
 assert.equal(assistantProvider({LVZ_ASSISTANT_PROVIDER:'typo',OPENAI_API_KEY:'fixture'}),null);
 assert.equal(assistantProvider({OPENAI_API_KEY:'  '}),null);
});

test('Little reads a schedule through Responses and links the result to the correct call',async()=>{
 const sent:Record<string,unknown>[]=[];
 const ai=makeOpenAi('fictional-key',async(url,init)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');
  assert.equal(init?.cache,'no-store');
  assert.equal(init?.redirect,'error');
  assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer fictional-key');
  const body=JSON.parse(String(init?.body));sent.push(body);
  assert.equal(body.model,LITTLE_OPENAI_MODEL);
  assert.equal(body.store,false);
  assert.equal(body.previous_response_id,undefined);
  assert.deepEqual(body.reasoning,{effort:'none'});
  const output=sent.length===1
   ?[{type:'function_call',id:'fc_fixture',call_id:'call_fixture',name:'read_area',arguments:'{"area":"study-rooms"}'}]
   :[{type:'message',role:'assistant',content:[{type:'output_text',text:'Fictional Room A is open.'}]}];
  return Response.json({status:'completed',output});
 });
 const result=await answerQuestion({question:'What rooms are open?',page:null,history:[],enabled:new Set(['study-rooms']),ai,
  rpc:async(call)=>{assert.equal(call.rpc,'study_room_schedule');return{data:{resources:[{name:'Fictional Room A'}]},code:null};}});
 assert.equal(result.reply,'Fictional Room A is open.');
 assert.equal(result.proposal,undefined);
 const replay=sent[1].input as Array<Record<string,unknown>>;
 assert.equal(replay[1].call_id,'call_fixture');
 assert.equal(replay[2].type,'function_call_output');
 assert.equal(replay[2].call_id,'call_fixture');
 assert.match(String(replay[2].output),/Fictional Room A/);
});

test('Provider refusal or malformed tool output never triggers a module action',async()=>{
 let calls=0;
 const ai=makeOpenAi('fixture',async()=>{
  calls++;
  return new Response('provider failure detail',{status:429});
 });
 await assert.rejects(ai({system:'',messages:[],tools:[]}),/^Error: OpenAI request failed \(429\)$/);
 assert.equal(calls,1);
 const bad=makeOpenAi('fixture',async()=>Response.json({status:'completed',output:[
  {type:'function_call',call_id:'c',name:'read_area',arguments:'[]'},
 ]}));
 await assert.rejects(bad({system:'',messages:[],tools:[]}),/Invalid OpenAI tool arguments/);
});
