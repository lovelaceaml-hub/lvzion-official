import {handleTalkModeration} from '../../../../../lib/server/talk-moderation';

export const dynamic='force-dynamic';
type Context={params:Promise<{id:string}>};
export const GET=async(request:Request,{params}:Context)=>handleTalkModeration(request,'detail',(await params).id);
export const POST=async(request:Request,{params}:Context)=>handleTalkModeration(request,'resolve',(await params).id);
