import {randomUUID} from 'node:crypto';
import {after} from 'next/server';
import {ConcertError, identifier, inviterNameValue, object, parseScan, tokenFromScan} from '../../../../lib/concert/domain';
import {attendeeNames, registrationEmail} from '../../../../lib/concert/registration';
import {deliverConcertMail} from '../../../../lib/concert/registration-server';
import {call, failure, json} from '../../../../lib/concert/routes';
import {digest, ticketTokenFor} from '../../../../lib/concert/server';
import {scheduleConcertSheetSync} from '../../../../lib/concert/sheet-sync';
import {stationFromRequest} from '../../../../lib/qr/session';
import {body} from '../../../../lib/server/http';
import {authAdminClient} from '../../../../lib/server/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const locked = () => json({error: 'This station is locked. Enter the PIN to continue.', code: 'locked'}, 401);

export async function GET(request: Request) {
  const station = stationFromRequest(request);
  if (!station) return locked();
  try {
    const status = object(await call(authAdminClient(), 'concert_station', {p: {action: 'status', station}}));
    return json({...status, station});
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  const station = stationFromRequest(request);
  if (!station) return locked();
  try {
    let input: Record<string, unknown>;
    try { input = await body(request, 8192); } catch { throw new ConcertError('Please reload the page and try again.'); }
    const admin = authAdminClient();
    if (input.action === 'list') return json(await call(admin, 'concert_station', {p: {action: 'list', station}}));
    if (input.action === 'find') {
      const query = typeof input.name === 'string' ? input.name.trim().slice(0, 60) : '';
      return json(await call(admin, 'concert_station', {p: {action: 'find', name: query, station}}));
    }
    let p: Record<string, unknown>;
    if (input.action === 'scan') {
      const token = tokenFromScan(input.code);
      p = {action: 'scan', digest: token ? digest(token) : null, station};
    } else if (input.action === 'check') {
      p = {action: 'check', id: identifier(input.id), station};
    } else if (input.action === 'walk') {
      // Same details as the public guest form: every attendee's name, an email and who invited them.
      const tickets = attendeeNames(input.names).map(name => { const id = randomUUID(); return {id, name, digest: digest(ticketTokenFor(id))}; });
      p = {action: 'walk', tickets, email: registrationEmail(input.email), inviterName: inviterNameValue(input.inviterName),
        confirm: input.confirm === true, station};
    } else {
      throw new ConcertError('Choose a check-in action.');
    }
    const raw = object(await call(admin, 'concert_station', {p}));
    const scan = parseScan({...raw, delivery: undefined, ticketId: undefined});
    if (scan.result === 'ok') scheduleConcertSheetSync();
    // A walk-in party gets its QR tickets by email, like any guest who registers.
    if (typeof raw.delivery === 'string') { const lead = identifier(raw.delivery); after(async () => { await deliverConcertMail('tickets', lead); }); }
    return json(scan);
  } catch (error) { return failure(error); }
}
