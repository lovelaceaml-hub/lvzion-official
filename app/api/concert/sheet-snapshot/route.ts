import {authorizedSheet} from '../../../../lib/concert/sheet-sync';
import {authAdminClient} from '../../../../lib/server/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const attendeeFields = ['attendee','type','party','invited_by','group_leader','invitation','vip','registered','attendance','checked_in'] as const;
const invitationFields = ['guest','invited_by','relationship','first_visit','vip','created','delivery','registration','attendance','checked_in'] as const;

function reply(value: unknown, status: number) {
  return Response.json(value, {status, headers:{
    'Cache-Control':'private, no-store, max-age=0', 'Vary':'Authorization', 'X-Content-Type-Options':'nosniff',
  }});
}

function project(rows: unknown, fields: readonly string[]) {
  if (!Array.isArray(rows)) throw new Error('Invalid snapshot.');
  return rows.map(row => {
    const record = (row ?? {}) as Record<string, unknown>;
    return Object.fromEntries(fields.map(field => {
      const value = record[field];
      if (typeof value !== 'string') throw new Error('Invalid snapshot row.');
      return [field, value];
    }));
  });
}

export async function POST(request: Request) {
  const target = authorizedSheet(request.headers.get('authorization'));
  if (!target) return reply({error:'Unauthorized.'}, 401);
  try {
    const {data, error} = await authAdminClient().rpc('concert_sheet_workbook', {p_event_id:target.eventId});
    if (!error && data && typeof data === 'object') {
      const workbook = data as Record<string, unknown>;
      return reply({...target, attendees:project(workbook.attendees, attendeeFields),
        invitations:project(workbook.invitations, invitationFields)}, 200);
    }
  } catch { /* A failed read must never replace the workbook with an empty roster. */ }
  return reply({error:'Snapshot unavailable.'}, 503);
}
