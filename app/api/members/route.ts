import { requireMember } from '../../../lib/server/supabase';
import { reply } from '../../../lib/server/http';
/** "Invite several members" stays hidden on live until LVZ_BULK_INVITES_ENABLED is "true" (Anthony said no to it on 2026-12-18). */
const bulkInvitesEnabled=()=>process.env.LVZ_BULK_INVITES_ENABLED==='true';
export const dynamic='force-dynamic';
export async function GET() {
 try { const client=await requireMember(); const {data,error}=await client.rpc('member_workspace');
  if(error) return reply({error:'Member workspace unavailable.'},503); return reply(data&&typeof data==='object'?{...data,features:{bulkInvites:bulkInvitesEnabled()}}:data);
 } catch {return reply({error:'Sign in to continue.'},401);}
}
