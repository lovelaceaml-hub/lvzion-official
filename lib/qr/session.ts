import {createHash, createHmac, timingSafeEqual} from 'node:crypto';

/** Shared lobby check-in stations unlock with a PIN kept in LVZ_QR_STATION_PIN. */
export const QR_COOKIE = 'lvz_qr_station';
export const QR_SESSION_SECONDS = 18 * 3600;

function pin() {
  const value = process.env.LVZ_QR_STATION_PIN ?? '';
  return /^\d{4,8}$/.test(value) ? value : null;
}
function secretValue() {
  const value = process.env.LVZ_CONCERT_TOKEN_SECRET;
  return value && value.length >= 32 ? value : null;
}
function secret() {
  const value = secretValue();
  if (!value) throw new Error('Station signing is unavailable.');
  return value;
}
// Changing the PIN changes every signature, which signs every tablet out.
const sign = (payload: string) => createHmac('sha256', secret())
  .update('qr-station:v1:' + payload + ':' + createHash('sha256').update(pin() ?? '').digest('hex')).digest('base64url');
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Both the PIN and the signing secret must be set; otherwise stations stay locked rather than erroring. */
export function stationConfigured() { return pin() !== null && secretValue() !== null; }

export function pinMatches(candidate: unknown) {
  const expected = pin();
  return expected !== null && typeof candidate === 'string' && same(createHash('sha256').update(candidate).digest('hex'), createHash('sha256').update(expected).digest('hex'));
}

export function cleanStationName(value: unknown) {
  const cleaned = typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
  const text = Array.from(cleaned).slice(0, 40).join('');
  return text.length >= 2 ? text : 'Lobby station';
}

export function issueStationToken(station: string, now = Date.now()) {
  const expiry = Math.floor(now / 1000) + QR_SESSION_SECONDS;
  const payload = expiry + '.' + Buffer.from(cleanStationName(station)).toString('base64url');
  return 'v1.' + payload + '.' + sign(payload);
}

/** Returns the station name for a valid, unexpired token, otherwise null. */
export function readStationToken(token: string | undefined | null, now = Date.now()) {
  if (!token || !stationConfigured()) return null;
  // Forty Unicode code points occupy at most 160 UTF-8 bytes (214 base64url characters).
  const match = /^v1\.(\d{10})\.([A-Za-z0-9_-]{1,214})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match || Number(match[1]) <= Math.floor(now / 1000)) return null;
  const payload = match[1] + '.' + match[2];
  if (!same(sign(payload), match[3])) return null;
  return cleanStationName(Buffer.from(match[2], 'base64url').toString('utf8'));
}

export function stationCookie(token: string) {
  return `${QR_COOKIE}=${token}; Path=/; Max-Age=${QR_SESSION_SECONDS}; HttpOnly; Secure; SameSite=Strict`;
}
export const clearedStationCookie = `${QR_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

export function stationFromRequest(request: Request) {
  const cookie = request.headers.get('cookie') ?? '';
  const value = cookie.split(/;\s*/).find(part => part.startsWith(QR_COOKIE + '='))?.slice(QR_COOKIE.length + 1);
  return readStationToken(value);
}
