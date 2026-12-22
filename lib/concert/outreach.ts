import 'server-only';
import {feedbackUrl} from './feedback-token';
import {sendConcertEmail} from '../server/mail';
import {authAdminClient} from '../server/supabase';
import {identifier, object, type PublicEvent} from './domain';
import {nudgeHtml, nudgeSubject, nudgeText, secondNudgeHtml, secondNudgeSubject, secondNudgeText, reminderHtml, reminderSubject, reminderText,
  thankYouHtml, thankYouSubject, thankYouText} from './email';
import {namedInviteUrl} from './registration-server';
import {call} from './routes';
import {ticketTokenFor, ticketUrl} from './server';
import {loadSharedEvent} from './shared-event';
import {resumeOutreach} from './outreach-resume';
import {daysUntil, dueKinds, type OutreachKind} from './outreach-schedule';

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
    await sendConcertEmail(email, secondNudgeSubject(event), secondNudgeText(event, name, invitations), {html: secondNudgeHtml(event, name, invitations)});
  } else {
    const url = feedbackUrl(identifier(payload.ticket));
    await sendConcertEmail(email, thankYouSubject(), thankYouText(event, name, url), {html: thankYouHtml(event, name, url)});
  }
  return true;
}

/** Queue and resume the approved day’s work without replaying uncertain SMTP attempts. */
export async function runConcertOutreach(now = new Date(), deadline = Date.now() + 45_000) {
  const shared = await loadSharedEvent();
  if (shared.state !== 'ready') return {event: shared.state, due: [], results: {}, waiting: null, claimingExhausted: shared.state === 'closed'};
  const client = authAdminClient();
  const due = dueKinds(shared.event.date, now);
  const results: Record<string, {queued: number; sent: number; failed: number}> = {};
  let waiting = 0;
  for (const kind of due) {
    const args = {p_event_id: shared.eventId, p_kind: kind};
    const queued = Number(await call(client, 'concert_outreach_queue', args));
    const tally = await resumeOutreach({
      async claimOne() {
        const batch = await call(client, 'concert_outreach_claim', {...args, p_limit: 1});
        if (!Array.isArray(batch) || batch.length > 1) throw new Error('Invalid outreach claim result.');
        return batch.length ? object(batch[0]) : undefined;
      },
      deliver(row) {return deliver(kind, shared.event, String(row.email), object(row.payload), now);},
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
  return {event: 'ready', due, results, waiting, claimingExhausted: waiting === 0};
}
