import {authAdminClient} from '../../../../lib/server/supabase';
import {handleSongIngest,type IngestRpc} from '../../../../lib/worship-duty/song-ingest-handler';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;

/** The Signal song tool's write path (see lib/worship-duty/song-ingest-handler.ts). Its own token, never a session. */
const deps={
 token:()=>process.env.WORSHIP_SONG_INGEST_TOKEN,
 rpc:():IngestRpc=>{const admin=authAdminClient();return async(fn,args)=>{const r=await admin.rpc(fn,args);return{data:r.data,error:r.error};};},
};
export async function POST(request:Request){return handleSongIngest(request,deps);}
export async function GET(request:Request){return handleSongIngest(request,deps);}
