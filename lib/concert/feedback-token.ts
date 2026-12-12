import 'server-only';
import {createHmac, timingSafeEqual} from 'node:crypto';
import {settings} from '../server/config';

function secret() {
  const value = process.env.LVZ_CONCERT_TOKEN_SECRET;
  if (!value || value.length < 32) throw new Error('Concert token secret unavailable');
  return value;
}
const feedbackMac = (ticketId: string) => createHmac('sha256', secret()).update('concert-feedback:v1:' + ticketId).digest('base64url');

const feedbackToken = (ticketId: string) => ticketId + '.' + feedbackMac(ticketId);
export const feedbackUrl = (ticketId: string) => settings().origin + '/concert/feedback/' + feedbackToken(ticketId);

/** Returns the ticket id for a valid feedback token, or null. */
export function feedbackTicket(token: unknown) {
  if (typeof token !== 'string') return null;
  const match = /^([0-9a-f-]{36})\.([\w-]{43})$/i.exec(token);
  if (!match) return null;
  const expected = Buffer.from(feedbackMac(match[1].toLowerCase()));
  const supplied = Buffer.from(match[2]);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied) ? match[1].toLowerCase() : null;
}
