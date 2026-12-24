import {authAdminClient} from '../../../../lib/server/supabase';
import {handleSheetExport} from '../../../../lib/worship-duty/sheet-export-handler';
export const runtime='nodejs';
export const dynamic='force-dynamic';

/** The church Sheet's read of the schedule (see lib/worship-duty/sheet-export-handler.ts). Its own token, never a session. */
export async function GET(request:Request){
 return handleSheetExport(request,{
  token:()=>process.env.WORSHIP_SHEET_EXPORT_TOKEN,
  rpc:()=>{const admin=authAdminClient();return async(fn,args)=>{const r=await admin.rpc(fn,args);return{data:r.data,error:r.error};};},
 });
}
