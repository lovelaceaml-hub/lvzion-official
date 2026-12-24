/**
 * Pages the Studio may open. A core page is one whose opening changes nothing: a Talk conversation is left out because
 * opening it marks messages read, and the paired Church Display and the ticket desk because opening them claims a device.
 */
export const CORE_PAGES = [
  '/members', '/members/manage', '/appearance',
  '/settings/apps', '/settings/calendar', '/settings/home', '/settings/notifications',
  '/modules/announcements', '/modules/contacts', '/modules/continuous-display',
  '/modules/group-goals', '/modules/media-team', '/modules/preaching',
  '/modules/study-rooms', '/modules/study-rooms/members', '/modules/work-mission-prayer',
  '/modules/worship-duty', '/modules/worship-duty/setup',
  '/talk', '/talk/activity', '/talk/reports', '/talk/saved', '/talk/scheduled',
  '/talk/settings', '/talk/threads',
] as const;
/** Public pages the workbench may show beside the core pages. */
export const PUBLIC_PAGES = ['/sign-in', '/sign-up', '/reset-password', '/mothers-love/tv'] as const;
export const WORKBENCH_PAGES: readonly string[] = [...CORE_PAGES, ...PUBLIC_PAGES];
/** The made-up member Studio and the Live check sign in as. Its address gets no mail (docs/PLATFORM.md, Signed-in check). */
export const TEST_MEMBER_EMAIL = 'test-member@check.lvz.invalid';
