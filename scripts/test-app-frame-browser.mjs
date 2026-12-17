import {runBrowserFixture} from './isolated-browser.mjs';

await runBrowserFixture({
  route: 'contacts', component: 'contacts/live-workspace',
  also: [{route: 'announcements', component: 'announcements/workspace'}],
  suite: 'frame-browser', spec: process.argv[2], port: 3018,
});
