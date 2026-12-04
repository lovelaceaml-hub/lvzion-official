export type OutreachKind = 'nudge' | 'second_nudge' | 'reminder' | 'thank_you';

/** Days relative to the concert date (Pacific) on which each message goes out. */
export const OUTREACH_SCHEDULE: Record<OutreachKind, number> = {nudge: -4, second_nudge: -2, reminder: -1, thank_you: 1};

/** Kinds sent only on their own day (Anthony, 2026-12-03: the second nudge goes out Friday only). */
const NO_CATCH_UP: ReadonlySet<OutreachKind> = new Set(['second_nudge']);

/** Calendar days from today to the event date, both in Pacific time. */
export function daysUntil(eventDate: string, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Los_Angeles'}).format(now);
  return Math.round((Date.parse(eventDate + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000);
}

/** A message is due on its scheduled day and, to catch a missed run, the day after (unless it has no catch-up). */
export function dueKinds(eventDate: string, now = new Date()): OutreachKind[] {
  const offset = -daysUntil(eventDate, now);
  return (Object.keys(OUTREACH_SCHEDULE) as OutreachKind[])
    .filter(kind => offset === OUTREACH_SCHEDULE[kind] || (!NO_CATCH_UP.has(kind) && offset === OUTREACH_SCHEDULE[kind] + 1));
}
