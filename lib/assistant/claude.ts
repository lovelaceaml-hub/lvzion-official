import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import type {Ai} from './planner.ts';

/** Model and key come from the deployment's secret store; nothing is committed. */
export const assistantModel=(env:Record<string,string|undefined>=process.env)=>env.LVZ_ASSISTANT_MODEL?.trim()||'claude-haiku-5-5';
export const assistantConfigured=(env:Record<string,string|undefined>=process.env)=>env.LVZ_ASSISTANT_ENABLED==='true'&&!!env.ANTHROPIC_API_KEY;

let client:Anthropic|null=null;
/** One model turn of the read/propose tool loop. The fixed system prompt and tools are cached. */
export const claudeAi:Ai=async({system,messages,tools})=>{
 client??=new Anthropic({timeout:45_000,maxRetries:1});
 return client.messages.create({
  model:assistantModel(),
  max_tokens:8192,
  system:[{type:'text',text:system,cache_control:{type:'ephemeral'}}],
  tools,
  messages,
  output_config:{effort:'low'}
 });
};
