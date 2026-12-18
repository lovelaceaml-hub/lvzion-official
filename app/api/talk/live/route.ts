import {reply} from '../../../../lib/server/http';
import {userClient} from '../../../../lib/server/supabase';
import {settings} from '../../../../lib/server/config';
export const dynamic='force-dynamic';

/**
 * Live updates for an open Talk space. The page listens on a private Realtime topic with the member's own session,
 * so the database policy (public.talk_can_listen) decides which spaces it may hear. The signal carries no text.
 * The session cookie stays httpOnly; only the short lived access token is handed to the page, for Realtime alone.
 */
export async function GET(request:Request){
 if(request.headers.get('sec-fetch-site')&&request.headers.get('sec-fetch-site')!=='same-origin')return reply({error:'Not available.'},403);
 const client=await userClient();
 const claims=await client.auth.getClaims();
 if(claims.error||!claims.data?.claims?.sub)return reply({code:'SIGN_IN',error:'Sign in to see new messages as they arrive.'},401);
 const {data}=await client.auth.getSession();
 const session=data.session;
 if(!session?.access_token)return reply({code:'SIGN_IN',error:'Sign in to see new messages as they arrive.'},401);
 const c=settings();
 return reply({url:c.url,key:c.key,token:session.access_token,expiresAt:session.expires_at??null});
}
