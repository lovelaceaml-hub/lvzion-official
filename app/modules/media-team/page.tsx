import {redirect,notFound} from 'next/navigation';
import {memberClient} from '../../../lib/server/supabase';
import {signInTo} from '../../../lib/sign-in-return';
import MediaTeamWorkspace from '../../../components/media-team/workspace';
import type {MediaView} from '../../../lib/media-team/model';
export const dynamic='force-dynamic';
export const metadata={title:'Media Team · LV Zion',robots:{index:false,follow:false},referrer:'no-referrer'};

export default async function MediaTeamPage({searchParams}:{searchParams:Promise<{event?:string}>}){
 const client=await memberClient();
 if(!client)redirect(signInTo('media-team'));
 const {event}=await searchParams;
 if(event!==undefined&&(typeof event!=='string'||!/^[0-9a-f-]{36}$/i.test(event)))notFound();
 const {data,error}=await client.rpc('media_team_view',{p_event:event??null});
 // A staged or app-first release must fail closed until the matching private schema is applied.
 if(error?.code&&['42501','22P02','42883','PGRST202'].includes(error.code))notFound();
 if(error)throw new Error('Media Team is unavailable.');
 if(!data)notFound();
 return <MediaTeamWorkspace view={data as MediaView} eventId={event}/>;
}
