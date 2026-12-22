import {runBrowserFixture} from './isolated-browser.mjs';

await runBrowserFixture({
  route: 'work-mission-prayer', component: 'morning-prayer/MorningPrayerLive',
  also: [{route:'work-mission-teams-fixture',component:'morning-prayer/MorningPrayerTeams'}],
  suite: 'wm-browser', spec: process.argv[2] || 'morning-prayer-live.spec.ts', port: 3016,
});
