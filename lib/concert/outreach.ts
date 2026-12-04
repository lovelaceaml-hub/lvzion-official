import 'server-only';
import {createHmac, timingSafeEqual} from 'node:crypto';
import {settings} from '../server/config';
import {sendConcertEmail} from '../server/mail';
import {authAdminClient} from '../server/supabase';
import {identifier, object, type PublicEvent} from './domain';
import {nudgeHtml, nudgeSubject, nudgeText, secondNudgeHtml, secondNudgeSubject, secondNudgeText, reminderHtml, reminderSubject, reminderText,
  thankYouHtml, thankYouSubject, thankYouText} from './email';
import {namedInviteUrl} from './registration-server';
import {call} from './routes';
import {ticketTokenFor, ticketUrl} from './server';
import {loadSharedEvent} from './shared-event';
import {daysUntil, dueKinds, type OutreachKind} from './outreach-schedule';

export {dueKinds, OUTREACH_SCHEDULE} from './outreach-schedule';

function secret() {
  const value = process.env.LVZ_CONCERT_TOKEN_SECRET;
  if (!value || value.length < 32) throw new Error('Concert token secret unavailable');
  return value;
}
const feedbackMac = (ticketId: string) => createHmac('sha256', secret()).update('concert-feedback:v1:' + ticketId).digest('base64url');

export const feedbackToken = (ticketId: string) => ticketId + '.' + feedbackMac(ticketId);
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

function links(value: unknown, url: (id: string) => string) {
  if (!Array.isArray(value)) return [];
  return value.map(item => {
    const row = object(item);
    return {name: String(row.name), url: url(identifier(row.id))};
  });
}

async function deliver(kind: OutreachKind, event: PublicEvent, email: string, payload: Record<string, unknown>, now: Date) {
  const name = String(payload.name ?? '').trim() || 'friend';
  if (kind === 'reminder') {
    const tickets = links(payload.tickets, id => ticketUrl(ticketTokenFor(id)));
    if (!tickets.length) return false;
    // The catch-up run and late registrants get the reminder on the concert day itself.
    const day = daysUntil(event.date, now) <= 0 ? 'today' : 'tomorrow';
    await sendConcertEmail(email, reminderSubject(event, day), reminderText(event, name, tickets, day), {html: reminderHtml(event, name, tickets, day)});
  } else if (kind === 'nudge') {
    const invitations = links(payload.invitations, namedInviteUrl);
    if (!invitations.length) return false;
    await sendConcertEmail(email, nudgeSubject(invitations.length), nudgeText(event, name, invitations), {html: nudgeHtml(event, name, invitations)});
  } else if (kind === 'second_nudge') {
    const invitations = links(payload.invitations, namedInviteUrl);
    if (!invitations.length) return false;
    await sendConcertEmail(email, secondNudgeSubject(), secondNudgeText(event, name, invitations), {html: secondNudgeHtml(event, name, invitations)});
  } else {
    const url = feedbackUrl(identifier(payload.ticket));
    await sendConcertEmail(email, thankYouSubject(), thankYouText(event, name, url), {html: thankYouHtml(event, name, url)});
  }
  return true;
}

/** Queues and sends whatever is due today. Safe to run more than once a day. */
export async function runConcertOutreach(now = new Date(), deadline = Date.now() + 45_000) {
  const shared = await loadSharedEvent();
  if (shared.state !== 'ready') return {event: shared.state, due: [], results: {}};
  const client = authAdminClient();
  const due = dueKinds(shared.event.date, now);
  const results: Record<string, {queued: number; sent: number; failed: number}> = {};
  for (const kind of due) {
    const queued = Number(await call(client, 'concert_outreach_queue', {p_event_id: shared.eventId, p_kind: kind}));
    const tally = {queued, sent: 0, failed: 0};
    while (Date.now() < deadline) {
      const batch = await call(client, 'concert_outreach_claim', {p_event_id: shared.eventId, p_kind: kind, p_limit: 10});
      if (!Array.isArray(batch) || !batch.length) break;
      for (const raw of batch) {
        const row = object(raw);
        let sent = false;
        try { sent = await deliver(kind, shared.event, String(row.email), object(row.payload), now); } catch { sent = false; }
        await call(client, 'concert_outreach_finish', {p_id: identifier(row.id), p_attempt: Number(row.attempt), p_sent: sent});
        if (sent) tally.sent++; else tally.failed++;
      }
    }
    results[kind] = tally;
  }
  return {event: 'ready', due, results};
}
