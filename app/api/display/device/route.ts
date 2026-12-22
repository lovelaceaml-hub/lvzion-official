import type {NextRequest} from 'next/server';
import {authAdminClient} from '../../../../lib/server/supabase';
import {body,reply} from '../../../../lib/server/http';
import {parseDisplaySnapshotR2} from '../../../../lib/continuous-display/operations';
import {createDeviceSecret,DEVICE_COOKIE,deviceDigest,normalizePairCode} from '../../../../lib/server/display';
import {settings} from '../../../../lib/server/config';
import {todaysRooms} from '../../../../lib/server/rooms-feed';
import {latestMothersLove} from '../../../../lib/server/mothers-love-feed';
import {releaseId,tvNotices,tvServices} from '../../../../lib/server/display-sources';
/** Sent as a header, not in the body, so a TV still running an older release accepts the answer and then reloads. */
const RELEASE_HEADER='X-LVZ-Release';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 const token=request.cookies.get(DEVICE_COOKIE)?.value;
 const pairing=request.nextUrl.searchParams.get('pair')==='1';
 const hasToken=!!token&&token.length<=128;
 // The pairing page needs an actual device lease. Public playback uses the same snapshot shape.
 if(pairing&&!hasToken)return withRelease(reply({paired:false}));
 try{
  const admin=authAdminClient();
  // A paired TV gets its own screen. Anyone else opening lvz.app/display gets the main screen's
  // published playlist (Anthony, 2026-11-13: the link alone shows it, no pairing).
  const paired=hasToken?await admin.rpc('display_device_snapshot_r2',{p_token_digest:deviceDigest(token)}):null;
  const device=paired&&!paired.error&&paired.data?paired:null;
  if(pairing&&!device)return withRelease(reply({paired:false}));
  const {data,error}=device??await admin.rpc('display_public_snapshot');
  if(error||!data)return withRelease(reply({paired:false}));
  const snapshot=parseDisplaySnapshotR2(data);
  // Each source is read only while a published slide needs it. Every one of them is this app's own data once
  // its switch has happened (rooms: LVZ_ROOMS_TV_SOURCE=lvz; Mother's Love: NEXT_PUBLIC_LVZ_MOTHERS_LOVE_TV=native).
  const needs=(kind:string)=>snapshot.slides.some(s=>s.kind===kind);
  const [rooms,mothersLove,notices,services]=await Promise.all([
   needs('rooms')?todaysRooms():null,
   needs('mothers-love')?latestMothersLove():null,
   needs('notices')?tvNotices():null,
   needs('serving')||snapshot.slides.some(s=>s.kind==='mothers-love'&&s.serviceDuration)?tvServices():null,
  ]);
  // The two newer sources are sent only when used, so TVs on an older release never see an unknown field.
  return withRelease(reply({...snapshot,rooms,mothersLove,...(needs('notices')?{notices}:{}),...(services!==null||needs('serving')?{services}:{})}));
 }catch{return withRelease(reply({paired:false}));}
}
function withRelease(response:Response){response.headers.set(RELEASE_HEADER,releaseId());return response;}
export async function POST(request:NextRequest){
 let input:Record<string,unknown>;
 try{input=await body(request);}catch{return reply({error:'Invalid pairing request.'},400);}
 const code=normalizePairCode(input.code);
 if(!code||Object.keys(input).some(k=>k!=='code'))return reply({error:'Enter the complete pairing code.'},400);
 try{
  const token=createDeviceSecret();
  const admin=authAdminClient();
  const {data,error}=await admin.rpc('display_device_redeem',{p_code_digest:deviceDigest(code),p_token_digest:deviceDigest(token)});
  if(error||!data||data.paired!==true)return reply({error:'That code is invalid, used or expired.'},400);
  const r=reply({paired:true});
  r.cookies.set(DEVICE_COOKIE,token,{httpOnly:true,secure:settings().secureCookies,sameSite:'strict',path:'/api/display',maxAge:2592000});
  return r;
 }catch{return reply({error:'The pairing service is currently unavailable.'},503);}
}
