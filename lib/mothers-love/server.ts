import 'server-only';
import {createHash,randomBytes} from 'node:crypto';
import {cookies} from 'next/headers';
import {NextResponse} from 'next/server';
import {settings} from '../server/config';
import {authAdminClient} from '../server/supabase';
import {KitError,clientAddress,keyedHash,requireHuman,takeLimits} from '../public-kit/server';
import {ContractError,failure,parseFeed,payloadText,type SendInput} from './contract.ts';

/** The visitor's browser mark: a random value in an http-only cookie. Only its keyed hash reaches the database. */
const VISITOR='lvz-ml-visitor';
export async function visitorKey(create:boolean):Promise<string|null>{
 const jar=await cookies();let value=jar.get(VISITOR)?.value;
 if(value&&!/^[A-Za-z0-9_-]{43}$/.test(value))value=undefined;
 if(!value){
  if(!create)return null;
  value=randomBytes(32).toString('base64url');
  jar.set(VISITOR,value,{httpOnly:true,secure:settings().secureCookies,sameSite:'lax',path:'/api/mothers-love',maxAge:60*60*24*400});
 }
 return keyedHash('ml-visitor',value);
}
export function json(data:unknown,status=200){
 return NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
}
/** Any thrown error becomes a plain answer; database codes map through the contract. */
export function answer(e:unknown){
 if(e instanceof KitError)return json({code:e.code,error:e.message},e.status);
 if(e instanceof ContractError)return json({code:'INVALID',error:e.message,field:e.field},400);
 const f=failure(e as {message?:string;code?:string});return json(f,f.status);
}
export function payloadHash(input:SendInput){return createHash('sha256').update(payloadText(input)).digest('hex');}
/** Old limits: 120 per network address and 10 sends or 30 hearts per browser each minute. */
export async function publicLimits(request:Request,kind:'send'|'heart',visitor:string){
 return takeLimits([['ml.ip',clientAddress(request),120],[kind==='send'?'ml.send':'ml.heart',visitor,kind==='send'?10:30]]);
}
export async function publicSend(request:Request,input:SendInput){
 await requireHuman();
 const visitor=await visitorKey(true);
 const admin=await publicLimits(request,'send',visitor!);
 const {data,error}=await admin.rpc('ml_send_public',{p:{submittedName:input.submittedName,recipient:input.recipient,message:input.message,
  expressionIds:input.expressionIds,requestKey:input.requestKey,payloadHash:payloadHash(input)}});
 if(error)throw error;
 return data;
}
export async function publicFeed(beforeAt:string|null,beforeId:string|null){
 const visitor=await visitorKey(false);
 const {data,error}=await authAdminClient().rpc('ml_feed_public',{p_before_at:beforeAt,p_before_id:beforeId,p_visitor:visitor});
 if(error)throw error;
 return parseFeed(data);
}

/**
 * The TV snapshot (slice 4): one shared read every 2 seconds per server instance. Public on purpose (the same
 * recipients and messages as the public page), never who sent them; Quiet and Neutral carry none.
 */
let tvCache:{at:number;value:Record<string,unknown>}|null=null;
export async function tvSnapshot(now=Date.now()):Promise<Record<string,unknown>>{
 if(tvCache&&now-tvCache.at<2000)return tvCache.value;
 const {data,error}=await authAdminClient().rpc('ml_tv_snapshot');
 if(error)throw error;
 if(!data||typeof data!=='object')throw new KitError('Mother\'s Love is unavailable right now.',503,'unavailable');
 tvCache={at:now,value:data as Record<string,unknown>};
 return tvCache.value;
}
/** The newest published recognition, as id and time only, for Church Display's jump to the Mother's Love turn. */
export async function tvLatest():Promise<{latestId:string|null;latestAt:string|null}>{
 const s=await tvSnapshot();const items=Array.isArray(s.recognitions)?s.recognitions as {id?:unknown;firstPublishedAt?:unknown}[]:[];
 const top=items[0];
 return typeof top?.id==='string'&&typeof top.firstPublishedAt==='string'?{latestId:top.id,latestAt:new Date(top.firstPublishedAt).toISOString()}:{latestId:null,latestAt:null};
}
