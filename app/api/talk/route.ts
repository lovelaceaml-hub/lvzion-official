import {reply} from '../../../lib/server/http';
import {memberClient,signInRequired} from '../../../lib/gospel-planning/server';
import {isUuid,talkFailure} from '../../../lib/talk/contract';
export const dynamic='force-dynamic';

/** The member's Talk spaces with unread counts. ?group=<id> narrows to one group (Our Group's Talk tab). */
export async function GET(request:Request){
 const client=await memberClient();
 if(!client)return signInRequired();
 const params=new URL(request.url).searchParams;
 if([...params.keys()].some(k=>k!=='group')||params.getAll('group').length>1)return reply({error:'Unexpected query parameters.'},400);
 const group=params.get('group');
 if(group!==null&&!isUuid(group))return reply({error:'Choose a valid group.'},400);
 const {data,error}=await client.rpc('talk_inbox',{p_group:group});
 if(error){const f=talkFailure(error);return reply(f,f.status);}
 return reply(data);
}
