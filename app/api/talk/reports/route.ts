import {handleTalkModeration} from '../../../../lib/server/talk-moderation';

export const dynamic='force-dynamic';
export const GET=(request:Request)=>handleTalkModeration(request,'queue');
export const POST=(request:Request)=>handleTalkModeration(request,'submit');
