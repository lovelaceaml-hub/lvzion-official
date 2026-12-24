import {vegasToday} from '../las-vegas-time.ts';

/** When each message may go out is decided in the database: app_private.concert_outreach_window(). */
export const OUTREACH_KINDS = ['nudge', 'second_nudge', 'reminder', 'thank_you'] as const;
export type OutreachKind = (typeof OUTREACH_KINDS)[number];

/** Calendar days from today to the event date, both in Pacific time. */
export function daysUntil(eventDate: string, now = new Date()) {
  const today = vegasToday(now);
  return Math.round((Date.parse(eventDate + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000);
}

/** How a reminder names the concert day. A long list starts a few days early, so it may say "this Sunday". */
export function reminderDay(eventDate: string, now = new Date()) {
  const days = daysUntil(eventDate, now);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  return 'this ' + new Date(eventDate + 'T12:00:00Z').toLocaleDateString('en-US', {weekday: 'long', timeZone: 'UTC'});
}
