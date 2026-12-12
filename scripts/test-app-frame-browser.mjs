import {runBrowserFixture} from './isolated-browser.mjs';

await runBrowserFixture({
  route: 'contacts', component: 'contacts/live-workspace',
  suite: 'frame-browser', spec: process.argv[2] || 'frame-navigation.spec.ts', port: 3018,
});
