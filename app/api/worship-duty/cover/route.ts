import {requireMember} from '../../../../lib/server/supabase';
import {body} from '../../../../lib/server/http';
import {worshipOperationalEnabled} from '../../../../lib/worship-duty/activation';
import {WorshipError} from '../../../../lib/worship-duty/api-contract';
import {handleCoverRequest} from '../../../../lib/worship-duty/cover-handler';
export const dynamic='force-dynamic';
async function authorize(){
 if(!worshipOperationalEnabled(process.env))throw new WorshipError('Worship Duty has not been activated.',503,'disabled');
 try{return await requireMember();}catch{throw new WorshipError('Sign in to an authorized member account.',401,'session');}
}
export async function GET(request:Request){return handleCoverRequest(request,{authorize,readBody:body});}
export async function POST(request:Request){return handleCoverRequest(request,{authorize,readBody:body});}
