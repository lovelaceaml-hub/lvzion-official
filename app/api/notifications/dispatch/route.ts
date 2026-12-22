import {NextResponse} from 'next/server';
import {dispatchPush,senderAuthorized} from '../../../../lib/server/push';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
/**
 * The phone notification sender. Woken by the database (migration notification_sender_schedule) right after
 * something is queued and every 5 minutes. Vault uses the dedicated dispatch bearer credential. Answers with counts only, never text or addresses.
 */
async function run(request:Request){
 if(!senderAuthorized(request.headers.get('authorization')))return json({error:'Unauthorized.'},401);
 try{return json(await dispatchPush());}catch{return json({error:'Sending failed.'},503);}
}
export const GET=run;
export const POST=run;
