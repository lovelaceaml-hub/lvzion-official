type Env=Record<string,string|undefined>;
/** No silent fallback after failure, and an explicit provider without a key stays disabled. */
export function assistantProvider(env:Env):'openai'|'anthropic'|null{
 const requested=env.LVZ_ASSISTANT_PROVIDER?.trim();
 if(requested&&requested!=='openai'&&requested!=='anthropic')return null;
 const selected=requested==='openai'||requested==='anthropic'?requested:env.OPENAI_API_KEY?.trim()?'openai':'anthropic';
 return (selected==='openai'?env.OPENAI_API_KEY:env.ANTHROPIC_API_KEY)?.trim()?selected:null;
}
