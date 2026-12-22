import {handleTalkModeration} from '../../../../../lib/server/talk-moderation';

export const dynamic='force-dynamic';
export const GET=(request:Request)=>handleTalkModeration(request,'count');
