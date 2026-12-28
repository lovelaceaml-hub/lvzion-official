import {WORKBENCH_PAGES} from './pages.ts';

/** Where a page sits in the explorer. New pages fall into the area of their address without any change here. */
const NAMES: Record<string, string> = {members: 'Home and members', settings: 'Settings', appearance: 'Settings', talk: 'Talk', concert: 'Concert', studio: 'LVZ Studio', display: 'Church Display',
  'mothers-love': 'Mother’s Love', 'continuous-display': 'Church Display', 'group-goals': 'Our Group', 'work-mission-prayer': 'Work Mission', 'media-team': 'Media Department', 'worship-duty': 'Worship Duty', 'study-rooms': 'Study Rooms',
  'sign-in': 'Sign-in', 'sign-up': 'Sign-in', 'reset-password': 'Sign-in'};
const words = (slug: string) => slug.replace(/[[\]]/g, '').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
export function areaOf(route: string): string {
  const parts = route.split('/').filter(Boolean), key = parts[0] === 'modules' ? parts[1] || 'modules' : parts[0] || '';
  return NAMES[key] || (key ? words(key) : 'Home and members');
}
export function pageName(route: string): string {
  const parts = route.split('/').filter(Boolean);
  const rest = parts[0] === 'modules' ? parts.slice(2) : parts.slice(1);
  return rest.length ? rest.map(words).join(', ') : parts[0] === 'modules' || NAMES[parts[0]] === undefined ? 'Main page' : ({members: 'Home', appearance: 'Appearance', 'sign-in': 'Sign in', 'sign-up': 'Sign up', 'reset-password': 'Reset password'} as Record<string, string>)[parts[0]] || 'Main page';
}
/** Why a page is listed but not opened in the workbench. */
export function closedWhy(route: string): string {
  if (WORKBENCH_PAGES.includes(route)) return '';
  if (route.includes('[')) return 'Shows one record, so it has no page of its own to open';
  if (/^\/talk/.test(route)) return 'Opening it marks messages as read';
  if (/^\/(concert|modules\/concert)/.test(route)) return 'Keeps its own design and is not opened here';
  if (/display|qr|desk|scan/.test(route)) return 'Opening it uses a device';
  if (/^\/studio/.test(route)) return 'Studio itself';
  return 'Not opened in the workbench yet';
}
/** The next time the project's own run starts: minute 41 of every third hour, UTC. */
export function nextPickUp(now: Date): Date {
  const at = new Date(now);
  at.setUTCMinutes(41, 0, 0);
  while (at.getUTCHours() % 3 || at <= now) at.setUTCHours(at.getUTCHours() + 1);
  return at;
}
