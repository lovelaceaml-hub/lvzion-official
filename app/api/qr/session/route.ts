import {cleanStationName, clearedStationCookie, issueStationToken, pinMatches, stationConfigured, stationCookie} from '../../../../lib/qr/session';
import {consumeLoginLimit} from '../../../../lib/server/login';
import {body} from '../../../../lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (value: unknown, status = 200, cookie?: string) => new Response(JSON.stringify(value), {status, headers: {
  'Content-Type': 'application/json', 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff',
  ...(cookie ? {'Set-Cookie': cookie} : {}),
}});

export async function POST(request: Request) {
  if (!stationConfigured()) return reply({error: 'Check-in stations are not set up yet.'}, 503);
  let input: Record<string, unknown>;
  try { input = await body(request, 1024); } catch { return reply({error: 'Please reload the page and try again.'}, 400); }
  const station = cleanStationName(input.station);
  // 10 attempts per station name and 50 per network every 15 minutes. Keying by station name means
  // tablets restarting together at the door cannot lock each other out; the network cap still
  // bounds guessing.
  try { await consumeLoginLimit(request, 'qr-station:' + station.toLowerCase(), 'qr-station'); }
  catch { return reply({error: 'Too many attempts. Wait a few minutes and try again.'}, 429); }
  if (!pinMatches(input.pin)) return reply({error: 'That PIN is not correct.'}, 401);
  return reply({ok: true, station}, 200, stationCookie(issueStationToken(station)));
}

export async function DELETE() {
  return reply({ok: true}, 200, clearedStationCookie);
}
