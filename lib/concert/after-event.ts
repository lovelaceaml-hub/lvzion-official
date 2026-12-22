import {vegasToday} from '../las-vegas-time.ts';

/** A concert is over from the Las Vegas day after its date. Then the public pages thank guests and take no new registrations. */
export function concertIsOver(eventDate: string, today: string = vegasToday()): boolean {
  return eventDate < today;
}

/** Copy shared by the public and member invitation. */
export const afterConcert = {
  heading: 'Thank you for joining us',
  body: (dateLabel: string) => `The Healing Concert on ${dateLabel} has ended and registration is closed.`,
  banner: 'Concert ended',
};
