import {vegasToday} from '../las-vegas-time.ts';

/** A concert is over from the Las Vegas day after its date. Then the public pages thank guests and take no new registrations. */
export function concertIsOver(eventDate: string, today: string = vegasToday()): boolean {
  return eventDate < today;
}

/** Draft wording for after the concert (option A in the pull request; option B is there too). */
export const afterConcert = {
  heading: 'Thank you for joining us',
  body: (dateLabel: string) => `The Healing Concert on ${dateLabel} has ended, and registration is closed. Thank you to everyone who shared this evening of Mother’s love and peace with us.`,
  banner: 'Thank you for coming',
};
