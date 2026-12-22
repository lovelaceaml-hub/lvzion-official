import {vegasToday} from '../las-vegas-time.ts';

/** A concert is over from the Las Vegas day after its date. Then the public pages thank guests and take no new registrations. */
export function concertIsOver(eventDate: string, today: string = vegasToday()): boolean {
  return eventDate < today;
}

export const afterConcert = {
  status: 'The concert has ended. Registration is closed.',
  banner: 'Thank you for coming',
};
