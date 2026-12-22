import {requireMember} from '../../../../../lib/server/supabase';
import {body,reply} from '../../../../../lib/server/http';
import {parseRosterReview,parseRosterReviewRequest} from '../../../../../lib/onboarding-drive';

export const dynamic='force-dynamic';

export async function POST(request:Request){
 let client;
 try{client=await requireMember();}catch{return reply({error:'Sign in to continue.'},401);}
 let row;
 try{row=parseRosterReviewRequest(await body(request,1024));}catch{return reply({error:'Invalid match row.'},400);}
 const {data,error}=await client.rpc('worship_roster_match_review',{
  p_match_id:row.id,p_expected_version:row.expectedVersion,
 });
 if(error?.code==='42501')return reply({error:'Only the owner can review roster attachments.'},403);
 if(error?.code==='40001')return reply({error:'The confirmed match or duty changed. Review it again.'},409);
 const review=error?null:parseRosterReview(data);
 return review?reply(review):reply({error:'Roster review is unavailable. Try again.'},503);
}
