import {randomUUID} from 'node:crypto';
import {ConcertError, identifier, object, parseScan, tokenFromScan} from '../../../../lib/concert/domain';
import {call, failure, json} from '../../../../lib/concert/routes';
import {digest, ticketTokenFor} from '../../../../lib/concert/server';
import {scheduleConcertSheetSync} from '../../../../lib/concert/sheet-sync';
import {stationFromRequest} from '../../../../lib/qr/session';
import {body} from '../../../../lib/server/http';
import {authAdminClient} from '../../../../lib/server/supabase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function guestName(value: unknown) {
  const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (name.length < 2 || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name)) throw new ConcertError('Enter the guest’s name.');
  return name;
}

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
    try { input = await body(request, 2048); } catch { throw new ConcertError('Please reload the page and try again.'); }
    const admin = authAdminClient();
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
      const id = randomUUID();
      p = {action: 'walk', id, name: guestName(input.name), digest: digest(ticketTokenFor(id)), confirm: input.confirm === true, station};
    } else {
      throw new ConcertError('Choose a check-in action.');
    }
    const scan = parseScan(await call(admin, 'concert_station', {p}));
    if (scan.result === 'ok') scheduleConcertSheetSync();
    return json(scan);
  } catch (error) { return failure(error); }
}
