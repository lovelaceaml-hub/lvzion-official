import 'server-only';
import OpenAI from 'openai';
import {mediaAiDispatchUnavailable as dispatchUnavailable} from '../media-team/dispatch';
import type {AiModelHandle} from '../media-team/model';

export type AiDispatchContext={
 projectTitle:string;
 brief:string;
 tasksSummary:string;
 assetsSummary:string;
 modelHandle:AiModelHandle;
 prompt:string;
};

export type AiDispatchOutcome=
 | {executed:true;summary:string}
 | {executed:false;reason:string};

/**
 * Execute only explicitly enabled @gpt jobs using OpenAI. All other model
 * handles stay queued for their matching external worker.
 */
export const mediaAiDispatchUnavailable=(handle:AiModelHandle)=>dispatchUnavailable(handle,{
 enabled:process.env.LVZ_MEDIA_AI_ENABLED,
 apiKey:process.env.OPENAI_API_KEY,
});

export async function tryExecuteAiJob(ctx:AiDispatchContext):Promise<AiDispatchOutcome>{
 const unavailable=mediaAiDispatchUnavailable(ctx.modelHandle);
 if(unavailable)return {executed:false,reason:unavailable};
 const apiKey=process.env.OPENAI_API_KEY!.trim();

 try{
  const client=new OpenAI({apiKey,maxRetries:0,timeout:30_000});
  const model=process.env.LVZ_MEDIA_AI_MODEL?.trim()||'gpt-4.1-mini';
  const completion=await client.responses.create({
   model,
   max_output_tokens:1500,
   instructions:[
    `You are @${ctx.modelHandle} assisting the LV Zion Media Department on project "${ctx.projectTitle}".`,
    'Be concise, practical, and production-ready. Use plain headings and bullet points.',
    'Do not invent private member details or external links.',
   ].join(' '),
   input:[
    `Project brief:\n${ctx.brief||'(none)'}`,
    `Current tasks:\n${ctx.tasksSummary||'(none)'}`,
    `Current assets:\n${ctx.assetsSummary||'(none)'}`,
    `Request:\n${ctx.prompt}`,
   ].join('\n\n'),
  });
  const text=(completion.output_text??'').trim();
  if(!text)return {executed:false,reason:'Model returned an empty response.'};
  return {executed:true,summary:text.slice(0,7500)};
 }catch{
  return {
   executed:false,
   reason:'The provider did not return a successful response; check before creating another job.',
  };
 }
}
