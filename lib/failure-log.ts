/**
 * One place that records server failures, so a release can be judged by what actually went wrong.
 * A record holds where and what kind only: a status, a database error code, the name of the function or
 * table asked, a route pattern. It never holds names, emails, message text, addresses with their query,
 * cookies or tokens. Vercel adds the request path and time to every line by itself.
 */
export type FailureRecord={
 /** Where it was seen: a reply the app sent, a call to Supabase, or an error the framework caught. */
 source:'reply'|'supabase'|'request';
 status?:number;
 /** A short machine code such as a Postgres SQLSTATE or the app's own reply code. */
 code?:string;
 /** rest, auth or storage, and for rest the function or table that was asked. */
 service?:string;
 target?:string;
 route?:string;
 routeType?:string;
 method?:string;
 name?:string;
 digest?:string;
 message?:string;
};

const CODE=/^[A-Za-z0-9_]{1,40}$/;
const NAME=/^[A-Za-z_][A-Za-z0-9_]{0,62}$/;

/** A code is kept only when it looks like one; free text is never a code. */
export function safeCode(value:unknown):string|undefined{
 return typeof value==='string'&&CODE.test(value)?value:undefined;
}

/**
 * Makes an error message safe to keep: emails, links, ids and any long run of letters and digits (tokens,
 * hashes, keys) are replaced, quoted text is dropped, and the rest is cut to 160 characters.
 */
export function scrubMessage(value:unknown):string|undefined{
 if(typeof value!=='string'||!value)return undefined;
 const cleaned=value
  .replace(/https?:\/\/\S+/gi,'[link]')
  .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[^\s@"'<>()]+/g,'[email]')
  .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,'[id]')
  .replace(/"[^"]*"|'[^']*'|`[^`]*`/g,'[text]')
  .replace(/[A-Za-z0-9_\-+/=.]{20,}/g,'[long]')
  .replace(/\d{5,}/g,'[number]')
  .replace(/\s+/g,' ').trim();
 return cleaned?cleaned.slice(0,160):undefined;
}

/** What a Supabase address says about the call, without its query: the service and, for the database, what was asked. */
export function supabaseTarget(input:unknown):{service:string;target?:string}{
 let path='';
 try{path=new URL(typeof input==='string'?input:input instanceof URL?input.href:(input as {url?:string})?.url??'').pathname;}catch{return{service:'unknown'};}
 const parts=path.split('/').filter(Boolean);
 const service=parts[0]==='rest'||parts[0]==='auth'||parts[0]==='storage'?parts[0]:'unknown';
 if(service==='rest'){
  const name=parts[2]==='rpc'?parts[3]:parts[2];
  return{service,target:name&&NAME.test(name)?(parts[2]==='rpc'?'rpc/':'')+name:undefined};
 }
 // Auth: the endpoint only (token, user, admin, ...). Storage paths hold file names, so nothing is kept.
 if(service==='auth')return{service,target:parts[2]&&NAME.test(parts[2])?parts[2]:undefined};
 return{service};
}

type Sink=Pick<Console,'error'|'warn'>;

/** Writes one line. Refusals the app expects (4xx) are warnings; everything else is an error. */
export function logFailure(record:FailureRecord,sink:Sink=console):void{
 const entry=Object.fromEntries(Object.entries(record).filter(([,value])=>value!==undefined));
 try{
  if(record.status!==undefined&&record.status<500)sink.warn('lvz-failure',JSON.stringify(entry));
  else sink.error('lvz-failure',JSON.stringify(entry));
 }catch{/* Recording must never break the request it describes. */}
}

type Fetch=typeof fetch;

/**
 * The fetch every server Supabase client uses. It changes nothing about the call or its answer. When the
 * database or storage refuses or fails, or Auth fails on its side (5xx), it records the status, the
 * database's error code and what was asked, without delaying the answer. Auth refusals (wrong password, expired session) are everyday
 * events and are not recorded.
 */
export function recordingFetch(base:Fetch=(input,init)=>fetch(input,init),sink:Sink=console):Fetch{
 return async(input,init)=>{
  let response:Response;
  try{response=await base(input,init);}
  catch(error){
   // An aborted read is the caller's choice, not a failure.
   if(!(error instanceof Error&&error.name==='AbortError'))logFailure({source:'supabase',...supabaseTarget(input),code:'NETWORK',name:error instanceof Error?error.name:undefined},sink);
   throw error;
  }
  if(response.ok)return response;
  const where=supabaseTarget(input);
  if(where.service==='auth'&&response.status<500)return response;
  // The code is read from a copy, off to the side: the caller gets the answer at once, even if its body is slow.
  const status=response.status;
  void response.clone().json().then(copy=>{
   const body=copy as {code?:unknown;error_code?:unknown;error?:unknown}|null;
   return safeCode(body?.code)??safeCode(body?.error_code)??safeCode(body?.error);
  },()=>undefined).then(code=>logFailure({source:'supabase',...where,status,code},sink));
  return response;
 };
}

/** Errors the JavaScript runtime writes itself. Only their messages are kept: any other message could quote a person. */
const RUNTIME=new Set(['TypeError','ReferenceError','RangeError']);

/** For the framework's request error hook: where it happened and what kind of error, never the address asked. */
export function requestFailure(error:unknown,request:{method?:string},context:{routePath?:string;routeType?:string}):FailureRecord{
 const e=error as {name?:unknown;message?:unknown;digest?:unknown;code?:unknown}|null;
 return{source:'request',route:context.routePath,routeType:context.routeType,method:request.method,
  name:typeof e?.name==='string'&&NAME.test(e.name)?e.name:undefined,
  digest:safeCode(e?.digest===undefined?undefined:String(e.digest)),code:safeCode(e?.code),
  message:typeof e?.name==='string'&&RUNTIME.has(e.name)?scrubMessage(e.message):undefined};
}
