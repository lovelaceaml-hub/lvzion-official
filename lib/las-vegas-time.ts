export const zone = 'America/Los_Angeles';

export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const localTimeFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** YYYY-MM-DDTHH:MM at the given instant in Las Vegas. */
export function localTime(instant: number): string {
  return localTimeFormat.format(instant).replace(' ', 'T');
}

export function vegasInstant(date: string, clock: string): string {
  if (!validDate(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) {
    throw new Error('Choose a valid Las Vegas date and time.');
  }
  const expected = date + 'T' + clock;
  const wall = Date.parse(expected + 'Z');
  // Las Vegas schedules use UTC-7 or UTC-8. Gaps match neither offset and folds match both.
  const matches = [7, 8].map(hours => wall + hours * 3_600_000)
    .filter(instant => localTime(instant) === expected);
  if (!matches.length) throw new Error('This local clock time is invalid due to daylight saving time.');
  if (matches.length > 1) throw new Error('This repeated local clock time is ambiguous. Choose another time.');
  return new Date(matches[0]).toISOString();
}

export function vegasToday(now = new Date()): string {
  return localTime(now.getTime()).slice(0, 10);
}
