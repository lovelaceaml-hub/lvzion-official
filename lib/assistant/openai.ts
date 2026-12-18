// A server caller supplies the dedicated project key. This adapter never accesses app data itself.
import type Anthropic from '@anthropic-ai/sdk';
import type {Ai,AiRequest,AiResponse} from './planner.ts';

export const LITTLE_OPENAI_MODEL='gpt-6-luna';
const url='https://api.openai.com/v1/responses';
type Json=Record<string,unknown>;
const object=(x:unknown):Json=>x&&typeof x==='object'&&!Array.isArray(x)?x as Json:{};

function inputItems(messages:AiRequest['messages']):Json[]{
 const result:Json[]=[];
 for(const {role,content} of messages){
  if(typeof content==='string'){result.push({role,content});continue;}
  for(const block of content){
   if(block.type==='text')result.push({role,content:block.text});
   else if(block.type==='tool_use'){
    result.push({type:'function_call',call_id:block.id,name:block.name,arguments:JSON.stringify(block.input)});
   }else if(block.type==='tool_result'){
    if(typeof block.content!=='string')throw new Error('Unsupported Little tool output');
    result.push({type:'function_call_output',call_id:block.tool_use_id,
     output:block.is_error?JSON.stringify({error:block.content}):block.content});
   }else throw new Error('Unsupported Little message');
  }
 }
 return result;
}

function decode(raw:unknown):AiResponse{
 const response=object(raw);
 if(response.status!=='completed'||!Array.isArray(response.output))throw new Error('OpenAI response incomplete');
 const content:Anthropic.ContentBlock[]=[];
 const callIds=new Set<string>();
 for(const item of response.output.map(object)){
  if(item.type==='function_call'){
   if(typeof item.call_id!=='string'||!item.call_id||callIds.has(item.call_id)||
    typeof item.name!=='string'||!item.name||typeof item.arguments!=='string')throw new Error('Invalid OpenAI tool call');
   callIds.add(item.call_id);
   const input:unknown=JSON.parse(item.arguments);
   if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Invalid OpenAI tool arguments');
   content.push({type:'tool_use',id:item.call_id,name:item.name,input,caller:{type:'direct'}});
  }else if(item.type==='message'&&item.role==='assistant'&&Array.isArray(item.content)){
   for(const part of item.content.map(object)){
    if(part.type==='output_text'&&typeof part.text==='string')content.push({type:'text',text:part.text,citations:null});
    else if(part.type==='refusal'&&typeof part.refusal==='string')content.push({type:'text',text:part.refusal,citations:null});
    else throw new Error('Unsupported OpenAI message');
   }
  }else throw new Error('Unsupported OpenAI response item');
 }
 return {content,stop_reason:callIds.size?'tool_use':'end_turn'};
}

/** Uses no provider-stored response history, public tools, fallbacks, or retries. */
export function makeOpenAi(key:string,request:typeof fetch=fetch):Ai{
 return async({system,messages,tools})=>{
  const response=await request(url,{
   method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8_000),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({model:LITTLE_OPENAI_MODEL,reasoning:{effort:'none'},max_output_tokens:1200,
    store:false,instructions:system,input:inputItems(messages),parallel_tool_calls:false,
    tools:tools.map(t=>({type:'function',name:t.name,description:t.description,parameters:t.input_schema,strict:false}))}),
  });
  if(!response.ok)throw new Error('OpenAI request failed ('+response.status+')');
  return decode(await response.json());
 };
}
