import {reply} from '../../../../../lib/server/http';
import {memberClient,signInRequired} from '../../../../../lib/gospel-planning/server';
import {isUuid,talkFailure} from '../../../../../lib/talk/contract';
export const dynamic='force-dynamic';

/** One space: newest messages (or older ones with ?before=<time>), pins and the member's read position. */
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 const {id}=await params;
 if(!isUuid(id))return reply({error:'Choose a valid conversation.'},400);
 const query=new URL(request.url).searchParams;
 if([...query.keys()].some(k=>k!=='before')||query.getAll('before').length>1)return reply({error:'Unexpected query parameters.'},400);
 const before=query.get('before');
 if(before!==null&&(before.length>40||Number.isNaN(Date.parse(before))))return reply({error:'Choose a valid time.'},400);
 const client=await memberClient();
 if(!client)return signInRequired();
 const {data,error}=await client.rpc('talk_space',{p_space:id,p_before:before});
 if(error){const f=talkFailure(error);return reply(f,f.status);}
 return reply(data);
}
