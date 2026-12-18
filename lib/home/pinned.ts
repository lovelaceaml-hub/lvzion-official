/**
 * Home's pinned announcement line (plan an-s02): when a notice this member can read is pinned and already
 * showing, Home puts its title on one line above Needs you; tapping it opens Announcements. Nothing shows
 * when nothing is pinned. Pure, so the page and tests share it.
 */
import type {Item} from '../announcements/contract.ts';

export const ANNOUNCEMENTS_ROUTE='/modules/announcements';

/** The newest pinned notice that has started and not ended; the workspace already lists pinned ones first. */
export function pinnedNotice(items:readonly Item[],today:string):Item|null{
 return items.find(i=>i.pinned&&(!i.startsOn||i.startsOn<=today)&&(!i.endsOn||i.endsOn>=today)&&i.title.trim()!=='')??null;
}
