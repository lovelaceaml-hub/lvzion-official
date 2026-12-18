import 'server-only';
import {claudeAi} from './claude';
import {makeOpenAi} from './openai';
import {assistantProvider} from './provider-config';
import type {Ai} from './planner';

export const assistantConfigured=()=>process.env.LVZ_ASSISTANT_ENABLED==='true'&&!!assistantProvider(process.env);
export const assistantAi:Ai=async request=>{
 const selected=assistantProvider(process.env);
 if(!selected)throw new Error('Little Assistant provider is not configured');
 if(selected==='openai')return makeOpenAi(process.env.OPENAI_API_KEY!.trim())(request);
 return claudeAi(request);
};
