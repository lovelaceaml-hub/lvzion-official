import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type {Ai} from './planner.ts';

/** Model and key come from the deployment's secret store; nothing is committed. */
export const assistantModel=(env:Record<string,string|undefined>=process.env)=>env.LVZ_ASSISTANT_MODEL?.trim()||'claude-haiku-5-5';
export const assistantConfigured=(env:Record<string,string|undefined>=process.env)=>env.LVZ_ASSISTANT_ENABLED==='true'&&!!env.ANTHROPIC_API_KEY;

let client:Anthropic|null=null;
/** One structured-output request per question. Errors never echo the member's text back. */
export const claudeAi:Ai=async(system,user,schema)=>{
 client??=new Anthropic({timeout:45_000,maxRetries:1});
 const response=await client.messages.create({
  model:assistantModel(),
  max_tokens:4096,
  system:[{type:'text',text:system,cache_control:{type:'ephemeral'}}],
  messages:[{role:'user',content:user}],
  output_config:{effort:'low',format:{type:'json_schema',schema}}
 });
 if(response.stop_reason!=='end_turn')throw new Error('Assistant response incomplete');
 const text=response.content.flatMap(b=>b.type==='text'?[b.text]:[]).join('');
 return JSON.parse(text) as unknown;
};
