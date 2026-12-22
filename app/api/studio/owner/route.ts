import {reply} from '../../../../lib/server/http';
import {requireMember} from '../../../../lib/server/supabase';
import {studioOwnerStatus} from '../../../../lib/studio/preview-owner';

export const dynamic = 'force-dynamic';

export async function GET() {
  const status = await studioOwnerStatus(
    requireMember,
    // This read derives the actor from auth.uid() and requires app_private.is_owner in the database.
    client => client.rpc('module_switches'),
  );
  return reply({owner: status === 200}, status);
}
