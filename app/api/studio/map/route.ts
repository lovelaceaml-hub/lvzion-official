import {reply} from '../../../../lib/server/http';
import {readStudioMap, studioOwner} from '../../../../lib/server/studio-workbench';

export const dynamic = 'force-dynamic';

export async function GET() {
  const status = await studioOwner();
  if (status !== 200) return reply({error: 'Owner only.'}, status);
  try {
    return reply(await readStudioMap());
  } catch {
    return reply({error: 'The map was not built with this version.', code: 'studio_map'}, 503);
  }
}
