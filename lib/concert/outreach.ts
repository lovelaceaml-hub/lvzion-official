import 'server-only';
import {feedbackUrl} from './feedback-token';
import {concertMailReady, sendConcertEmail} from '../server/mail';
import {authAdminClient} from '../server/supabase';
import {identifier, object, type PublicEvent} from './domain';
import {nudgeHtml, nudgeSubject, nudgeText, secondNudgeHtml, secondNudgeSubject, secondNudgeText, reminderHtml, reminderSubject, reminderText,
  thankYouHtml, thankYouSubject, thankYouText} from './email';
import {namedInviteUrl} from './registration-server';
import {call} from './routes';
import {ticketTokenFor, ticketUrl} from './server';
import {loadSharedEvent} from './shared-event';
import {resumeOutreach} from './outreach-resume';
import {OUTREACH_KINDS, reminderDay, type OutreachKind} from './outreach-schedule';

function links(value: unknown, url: (id: string) => string) {
  if (!Array.isArray(value)) return [];
  return value.map(item => {
    const row = object(item);
    return {name: String(row.name), url: url(identifier(row.id))};
  });
}

async function deliver(kind: OutreachKind, event: PublicEvent, email: string, payload: Record<string, unknown>, now: Date, once: string) {
  const extras = {once, bulk: true};
  const name = String(payload.name ?? '').trim() || 'friend';
  if (kind === 'reminder') {
    const tickets = links(payload.tickets, id => ticketUrl(ticketTokenFor(id)));
    if (!tickets.length) return false;
    const day = reminderDay(event.date, now);
    await sendConcertEmail(email, reminderSubject(event, day), reminderText(event, name, tickets, day), {...extras, html: reminderHtml(event, name, tickets, day)});
  } else if (kind === 'nudge') {
    const invitations = links(payload.invitations, namedInviteUrl);
    if (!invitations.length) return false;
    await sendConcertEmail(email, nudgeSubject(invitations.length), nudgeText(event, name, invitations), {...extras, html: nudgeHtml(event, name, invitations)});
  } else if (kind === 'second_nudge') {
    const invitations = links(payload.invitations, namedInviteUrl);
    if (!invitations.length) return false;
    await sendConcertEmail(email, secondNudgeSubject(event), secondNudgeText(event, name, invitations), {...extras, html: secondNudgeHtml(event, name, invitations)});
  } else {
    const url = feedbackUrl(identifier(payload.ticket));
    await sendConcertEmail(email, thankYouSubject(), thankYouText(event, name, url), {...extras, html: thankYouHtml(event, name, url)});
  }
  return true;
}

/**
 * Sends what is due and still waiting, without replaying uncertain SMTP attempts. The daily cron starts it, and the
 * database calls it again every 5 minutes until the list is finished. The database decides who, when and how many a day.
 */
export async function runConcertOutreach(now = new Date(), deadline = Date.now() + 45_000) {
  // People whose time passed before their turn. They count as failed once, in this run's receipt.
  const missed = Number(await call(authAdminClient(), 'concert_outreach_close'));
  const shared = await loadSharedEvent();
  if (shared.state !== 'ready') return {event: shared.state, due: [], results: {}, missed, waiting: null, claimingExhausted: shared.state === 'closed'};
  const client = authAdminClient();
  const open = await call(client, 'concert_outreach_due', {p_event_id: shared.eventId});
  if (!Array.isArray(open)) throw new Error('Invalid outreach schedule.');
  const due = OUTREACH_KINDS.filter(kind => open.includes(kind)).sort((a, b) => open.indexOf(a) - open.indexOf(b));
  const results: Record<string, {queued: number; sent: number; failed: number}> = {};
  let waiting = 0, mailReady: boolean | undefined;
  for (const kind of due) {
    const args = {p_event_id: shared.eventId, p_kind: kind};
    const queued = Number(await call(client, 'concert_outreach_queue', args));
    const tally = await resumeOutreach({
      async claimOne() {
        // Checked once, before anyone is claimed: in an outage everyone stays in line.
        mailReady ??= await concertMailReady();
        if (!mailReady) return undefined;
        const batch = await call(client, 'concert_outreach_claim', {...args, p_limit: 1});
        if (!Array.isArray(batch) || batch.length > 1) throw new Error('Invalid outreach claim result.');
        return batch.length ? object(batch[0]) : undefined;
      },
      deliver(row) {return deliver(kind, shared.event, String(row.email), object(row.payload), now, 'outreach/' + identifier(row.id));},
      async resolve(row, result) {
        const recorded = await call(client, 'concert_outreach_resolve', {
          p_id: identifier(row.id), p_attempt: Number(row.attempt), p_outcome: result,
        });
        if (recorded !== true) throw new Error('Outreach resolution was not recorded.');
      },
      async waiting() {
        const count = await call(client, 'concert_outreach_waiting', args);
        if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) throw new Error('Invalid outreach waiting count.');
        return count;
      },
    }, deadline);
    waiting += tally.waiting;
    results[kind] = {queued, sent: tally.sent, failed: tally.failed};
  }
  return {event: 'ready', due, results, missed, waiting, claimingExhausted: waiting === 0};
}
