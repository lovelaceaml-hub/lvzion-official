import {answer,json,publicFeed} from '../../../../lib/mothers-love/server';
import {parseCursor} from '../../../../lib/mothers-love/contract';
export const runtime='nodejs';
export const dynamic='force-dynamic';
// Public: published recognitions, newest first, 100 at a time. No sender names or member detail.
export async function GET(request:Request){
 try{const c=parseCursor(new URL(request.url).searchParams);return json(await publicFeed(c.beforeAt,c.beforeId));}
 catch(e){return answer(e);}
}
