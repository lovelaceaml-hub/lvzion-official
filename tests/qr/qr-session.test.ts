import test from 'node:test';
import assert from 'node:assert/strict';

process.env.LVZ_CONCERT_TOKEN_SECRET = 'test-secret-'.padEnd(48, 'x');
process.env.LVZ_QR_STATION_PIN = '4826';
const s = await import('../../lib/qr/session.ts');

test('station PIN check and signed sessions', () => {
  assert.equal(s.pinMatches('4826'), true);
  assert.equal(s.pinMatches('4827'), false);
  assert.equal(s.pinMatches(4826), false);
  const now = Date.UTC(2026, 11, 6, 22);
  const token = s.issueStationToken('Lobby 1', now);
  assert.equal(s.readStationToken(token, now), 'Lobby 1');
  for (const name of ['受付'.repeat(20), '🎵'.repeat(40), 'a' + '🎵'.repeat(39)]) {
    assert.equal(s.readStationToken(s.issueStationToken(name + 'x', now), now), name);
  }
  assert.equal(s.readStationToken(token, now + (s.QR_SESSION_SECONDS + 1) * 1000), null, 'expires');
  assert.equal(s.readStationToken(token.slice(0, -2) + 'AA', now), null, 'tampered signature');
  assert.equal(s.readStationToken(token.replace('.TG9iYnkgMQ.', '.TG9iYnkgMg.'), now), null, 'tampered station name');
  process.env.LVZ_QR_STATION_PIN = '9999';
  assert.equal(s.readStationToken(token, now), null, 'changing the PIN signs stations out');
  delete process.env.LVZ_QR_STATION_PIN;
  assert.equal(s.stationConfigured(), false);
  assert.equal(s.pinMatches('4826'), false, 'no PIN configured means no unlock');
});

test('station names are cleaned', () => {
  assert.equal(s.cleanStationName('  Lobby 2 '), 'Lobby 2');
  assert.equal(s.cleanStationName('x'), 'Lobby station');
  assert.equal(s.cleanStationName('a\u0007b'), 'ab');
});
