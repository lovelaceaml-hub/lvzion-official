import {createServerClient} from '@supabase/ssr';
import {settings} from '../../../../lib/server/config';
import {body, reply} from '../../../../lib/server/http';
import {studioOwner} from '../../../../lib/server/studio-workbench';
import {authAdminClient} from '../../../../lib/server/supabase';
import {TEST_MEMBER_EMAIL} from '../../../../lib/studio/pages';

export const dynamic = 'force-dynamic';

/**
 * Signs the owner's Studio frame in as the made-up member, and only as that one: the address is fixed here and holds no
 * role in the database. Nothing is emailed. The answer goes to the owner's page, which uses it inside the frame alone.
 */
export async function POST(request: Request) {
  const status = await studioOwner();
  if (status !== 200) return reply({error: 'Owner only.'}, status);
  try { await body(request, 64); } catch { return reply({error: 'Request rejected.'}, 400); }
  try {
    // A recovery link is refused for an address without an account. A sign-in link would make one.
    const link = await authAdminClient().auth.admin.generateLink({type: 'recovery', email: TEST_MEMBER_EMAIL});
    if (link.error || !link.data.properties?.hashed_token) throw new Error('No link.');
    const c = settings(), jar = new Map<string, string>();
    const client = createServerClient(c.url, c.key, {cookies: {
      getAll: () => [...jar].map(([name, value]) => ({name, value})),
      setAll: items => { for (const {name, value} of items) if (value) jar.set(name, value); else jar.delete(name); },
    }});
    const opened = await client.auth.verifyOtp({token_hash: link.data.properties.hashed_token, type: 'recovery'});
    if (opened.error || opened.data.user?.email !== TEST_MEMBER_EMAIL || !jar.size) throw new Error('No session.');
    return reply({cookies: [...jar].map(([name, value]) => ({name, value}))});
  } catch { return reply({error: 'The made-up member could not sign in.', code: 'studio_viewer'}, 503); }
}
