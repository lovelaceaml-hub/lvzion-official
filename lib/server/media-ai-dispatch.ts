import 'server-only';
import OpenAI from 'openai';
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
 * Execute a queued @model job when a matching server provider key is configured.
 * If no key is present (or the model is an external studio worker like @resolve/@claude/@codex),
 * the job remains cleanly queued for that agent to pick up.
 */
export async function tryExecuteAiJob(ctx:AiDispatchContext):Promise<AiDispatchOutcome>{
 const apiKey=process.env.OPENAI_API_KEY?.trim();
 if(!apiKey){
  return {
   executed:false,
   reason:`Queued for @${ctx.modelHandle}. Configure provider credentials or connect an autonomous worker to execute automatically.`,
  };
 }

 if(ctx.modelHandle==='resolve'){
  return {
   executed:false,
   reason:'Queued for @resolve on the studio Mac mini (lvz-mini) Resolve AI Bridge.',
  };
 }

 try{
  const client=new OpenAI({apiKey});
  const model=process.env.LVZ_MEDIA_AI_MODEL?.trim()||'gpt-4.1-mini';
  const completion=await client.responses.create({
   model,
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
 }catch(err){
  return {
   executed:false,
   reason:err instanceof Error?err.message:'Could not reach AI provider.',
  };
 }
}
