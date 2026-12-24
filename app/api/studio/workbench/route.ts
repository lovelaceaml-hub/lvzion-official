import {body, reply} from '../../../../lib/server/http';
import {readStudioMap} from '../../../../lib/server/studio-workbench';
import {requireMember} from '../../../../lib/server/supabase';
import {readProposal} from '../../../../lib/studio/changes';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function member() {
  try { return await requireMember(); } catch { return null; }
}
// Each function checks in the database that the caller is the owner.
const failed = (code?: string) => code === '42501' ? reply({error: 'Owner only.'}, 403) :
  code === '23505' ? reply({error: 'A saved version does not change.'}, 409) : reply({error: 'Studio could not save or read.', code: 'studio_items'}, 503);

export async function GET() {
  const client = await member();
  if (!client) return reply({error: 'Sign in.'}, 401);
  const {data, error} = await client.rpc('studio_workbench');
  return error ? failed(error.code) : reply({items: data});
}

export async function POST(request: Request) {
  const client = await member();
  if (!client) return reply({error: 'Sign in.'}, 401);
  let input: Record<string, unknown>;
  try { input = await body(request, 131_072); } catch { return reply({error: 'Request rejected.'}, 400); }
  const {id, action, kind, title} = input;
  if (typeof id !== 'string' || !UUID.test(id)) return reply({error: 'Request rejected.'}, 400);
  if (action === 'archive') {
    const {error} = await client.rpc('studio_workbench_archive', {p_id: id, p_archived: input.archived === true});
    return error ? failed(error.code) : reply({ok: true});
  }
  if (action !== 'save' || (kind !== 'draft' && kind !== 'version' && kind !== 'request') || typeof title !== 'string' || !title.trim() || title.length > 200) return reply({error: 'Request rejected.'}, 400);
  let proposal;
  try {
    const map = await readStudioMap();
    proposal = readProposal(input.proposal, new Set(map.pages.map(p => p.route)), text => Object.hasOwn(map.strings, text));
  } catch { return reply({error: 'The map was not built with this version.', code: 'studio_map'}, 503); }
  if (!proposal) return reply({error: 'Studio keeps only words written in the app itself, and styles it knows.'}, 400);
  const {data, error} = await client.rpc('studio_workbench_save', {p_id: id, p_kind: kind, p_title: title, p_body: proposal});
  return error ? failed(error.code) : reply({ok: true, savedAt: data});
}
