import {guidanceAvailable} from '../../../lib/server/guidance-access';
import {requireMember} from '../../../lib/server/supabase';
import {body} from '../../../lib/server/http';
import {GuidanceError} from '../../../lib/guidance-teachers/domain';
import {handleGuidanceRequest} from '../../../lib/guidance-teachers/http-handler';
export const dynamic='force-dynamic';
async function authorize(){
 let member;
 try{member=await requireMember();}catch{throw new GuidanceError('Sign in to your LV Zion member account.',401,'session');}
 if(!await guidanceAvailable(member))throw new GuidanceError('Guidance Teachers is unavailable.',403,'denied');
 return member;
}
export async function GET(request:Request){return handleGuidanceRequest(request,{authorize,readBody:body});}
export async function POST(request:Request){return handleGuidanceRequest(request,{authorize,readBody:body});}
