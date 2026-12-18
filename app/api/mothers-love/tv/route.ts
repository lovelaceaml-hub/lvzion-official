import {answer,json,tvSnapshot} from '../../../../lib/mothers-love/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
// The Mother's Love TV snapshot for the slide inside Church Display. Public like the feed (recipients and
// messages only, never who sent them), read every 5 seconds by each TV. One shared database read every
// 2 seconds per server instance, so no per-request limit is needed.
export async function GET(){
 try{return json(await tvSnapshot());}
 catch(e){return answer(e);}
}
