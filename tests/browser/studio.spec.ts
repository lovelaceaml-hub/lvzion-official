import {spawn} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {expect, test} from '@playwright/test';
import {mockLocalBotChallenge} from './local-bot-challenge';
import type {StudioSummary} from '../../lib/server/studio-summary';

// Loopback-only UI regression fixture. The database test covers the owner check and aggregate separately.
const summary: StudioSummary = {
 modules: [],
 members: {active: 0, withSignIn: 0},
 matching: {confirmed: 0, open: 0, exceptions: 0, skipped: 0},
 worshipDuty: {unfilledAssignments: 1, pendingMatches: 2},
 studyRooms: {nextBookingDate: null, upcomingBookings: 0},
 workMission: [{team: 'brothers', enabled: true, nextGatheringDate: null, upcomingGatherings: 0,
  seriesLinkConfigured: true, readyLeaders: 0}],
 mothersLove: {held: 0, published: 0},
 talk: {openReports: 0},
 mediaTeam: {tasksInReview: 0},
 concert: {activeEvents: 0, nextEventDate: null},
};

test('Studio guards access and keeps the owner snapshot usable beside Little', async ({context, page}) => {
 test.setTimeout(70_000);
 const user = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', aud: 'authenticated', role: 'authenticated',
  email: 'studio-test@example.invalid', app_metadata: {}, user_metadata: {},
 };
 const jobs = [
  {job: 'talk-maintenance', outcome: 'partial', stale: true, completed: 0, waiting: 2, failed: null,
   started_at: '2026-12-19T10:30:00Z', finished_at: '2026-12-19T10:30:01Z', last_success_at: '2026-12-18T10:30:00Z'},
  {job: 'concert-outreach', outcome: null, stale: false, completed: null, waiting: null, failed: null,
   started_at: null, finished_at: null, last_success_at: null},
 ];
 let reads = 0;
 let summaryStatus: 200 | 403 | 503 = 403;
 const auth = createServer((request, response) => {
  response.setHeader('Content-Type', 'application/json');
  if (request.url === '/auth/v1/user') return response.end(JSON.stringify(user));
  if (request.url === '/rest/v1/rpc/my_membership_id') return response.end(JSON.stringify(user.id));
  if (request.url === '/rest/v1/rpc/member_initials') return response.end(JSON.stringify('SE'));
  if (request.url === '/rest/v1/rpc/studio_owner_summary') {
   reads++;
   if (summaryStatus === 200) return response.end(JSON.stringify(summary));
   if (summaryStatus === 503) return response.writeHead(503).end(JSON.stringify({message: 'Private upstream detail'}));
   return response.writeHead(403).end(JSON.stringify({code: '42501', message: 'Private upstream detail'}));
  }
  if (request.url === '/rest/v1/rpc/studio_owner_job_health') {
   if (summaryStatus === 200) return response.end(JSON.stringify(jobs));
   return response.writeHead(summaryStatus).end(JSON.stringify({code: summaryStatus === 403 ? '42501' : 'Unavailable'}));
  }
  response.writeHead(404).end('{}');
 });
 await once(auth.listen(54321, '127.0.0.1'), 'listening');
 const probe = createServer();
 await once(probe.listen(0, '127.0.0.1'), 'listening');
 const address = probe.address();
 if (!address || typeof address === 'string') throw new Error('Expected loopback port');
 const port = String(address.port);
 await new Promise<void>(resolve => probe.close(() => resolve()));
 const origin = 'http://127.0.0.1:' + port;
 const mode = process.env.LVZ_STUDIO_TEST_DEV === 'true' ? 'dev' : 'start';
 const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', mode, '--hostname', '127.0.0.1', '--port', port], {
  env: {...process.env, LVZ_MEMBER_SYSTEM_ENABLED: 'true', LVZ_SELF_SERVICE_SIGNUP_ENABLED: 'false',
   LVZ_DATABASE_ENV: 'local', LVZ_LOCAL_INTEGRATION: 'true', LVZ_APP_ORIGIN: 'http://127.0.0.1:3000',
   NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'fictional-loopback-key',
  },
  stdio: 'ignore',
 });
 try {
  await expect.poll(() => fetch(origin + '/api/studio/summary').then(response => response.status).catch(() => 0), {
   timeout: 40_000,
  }).toBe(401);
  expect((await context.request.get(origin + '/api/studio/jobs')).status()).toBe(401);
  expect(reads).toBe(0);
  await page.setViewportSize({width: 320, height: 740});
  await page.goto(origin + '/studio');
  const signIn = page.getByRole('link', {name: 'Sign in to LV Zion'});
  await expect(signIn).toHaveAttribute('href', '/sign-in?continue=studio');
  await expect(page.locator('.wd-sheep-button')).toHaveCount(0);
  await mockLocalBotChallenge(page, origin);
  await page.route('**/api/auth/sign-in', route => route.fulfill({json: {ok: true, next: '/members'}}));
  await signIn.click();
  await expect(page).toHaveURL(origin + '/sign-in?continue=studio');
  await page.getByLabel('Username or email').fill('studio_test');
  await page.getByLabel('Password', {exact: true}).fill('fictional-password-not-real');
  await page.getByRole('button', {name: 'Sign in', exact: true}).click();
  // The mocked response exercises the return only. The signed-in checks below use the loopback session.
  await expect(page).toHaveURL(origin + '/studio');
  expect(reads).toBe(0);

  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const payload = encode({alg: 'HS256', typ: 'JWT'}) + '.' + encode({sub: user.id, aud: user.aud, exp: expires_at});
  const signature = createHmac('sha256', 'studio-fictional-loopback').update(payload).digest('base64url');
  await context.addCookies([{
   name: 'sb-127-auth-token', url: origin, httpOnly: true,
   value: 'base64-' + encode({access_token: payload + '.' + signature, refresh_token: 'fictional',
    expires_at, expires_in: 3600, token_type: 'bearer', user}),
  }]);
  const jobsDenied = await context.request.get(origin + '/api/studio/jobs');
  expect(jobsDenied.status()).toBe(403);
  expect(await jobsDenied.json()).toEqual({error: 'Studio is available to the LV Zion owner.'});
  const denied = await context.request.get(origin + '/api/studio/summary');
  expect(denied.status()).toBe(403);
  expect(denied.headers()['cache-control']).toContain('no-store');
  expect(await denied.json()).toEqual({error: 'Studio is available to the LV Zion owner.'});
  expect(reads).toBeGreaterThan(0);
  await page.goto(origin + '/sign-in?continue=studio');
  await expect(page).toHaveURL(origin + '/studio');
  await expect(page.getByText('Studio is available to the LV Zion owner.')).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Operations'})).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Copy status'})).toHaveCount(0);
  await expect(page.getByRole('navigation', {name: 'Main navigation'})).toBeVisible();
  await expect(page.locator('.wd-sheep-button')).toHaveCount(0);
  summaryStatus = 503;
  const unavailableJobs = await context.request.get(origin + '/api/studio/jobs');
  expect(unavailableJobs.status()).toBe(503);
  expect(await unavailableJobs.json()).toEqual({error: 'Job health is temporarily unavailable.'});
  const unavailable = await context.request.get(origin + '/api/studio/summary');
  expect(unavailable.status()).toBe(503);
  expect(await unavailable.json()).toEqual({error: 'Studio status is temporarily unavailable.'});

  summaryStatus = 200;
  const jobsResponse = await context.request.get(origin + '/api/studio/jobs');
  expect(jobsResponse.status()).toBe(200);
  expect(jobsResponse.headers()['cache-control']).toContain('no-store');
  expect(await jobsResponse.json()).toEqual({jobs});
  expect((await context.request.post(origin + '/api/studio/jobs')).status()).toBe(405);
  const ownerResponse = await context.request.get(origin + '/api/studio/summary');
  expect(ownerResponse.status()).toBe(200);
  const apiSummary = await ownerResponse.json();
  expect(apiSummary).toEqual(summary);
  await page.addInitScript(() => {
   // Intercept this test's copy without writing to the system clipboard.
   Object.defineProperty(navigator.clipboard, 'writeText', {value: async (text: string) => {
    document.documentElement.dataset.studioTestCopy = text;
   }});
  });
  await page.route('**/api/assistant/**', route => route.fulfill({
   status: 503, json: {code: 'disabled', error: 'Little Assistant is not turned on.'},
  }));
  await page.setViewportSize({width: 669, height: 951});
  await page.goto(origin + '/studio');
  await expect(page.getByRole('banner', {name: 'Application header'}).getByRole('link', {name: 'LVZ Studio. Go to Home'}))
   .toHaveAttribute('href', '/');
  await expect(page.getByRole('navigation', {name: 'Main navigation'}).getByRole('link', {name: 'Back to Manage'}))
   .toHaveAttribute('href', '/members/manage?tab=manage');
  const operations = page.getByRole('region', {name: 'Operations'});
  const jobHealth = operations.getByRole('region', {name: 'Scheduled jobs'});
  await expect(jobHealth.getByText('Partial')).toBeVisible();
  await expect(jobHealth.getByText('Stale receipt')).toBeVisible();
  await expect(jobHealth.getByText('0 file queue entries cleared · 2 waiting')).toBeVisible();
  await expect(jobHealth.getByText('No run recorded')).toBeVisible();
  await expect(jobHealth.locator('time')).toHaveCount(3);
  const apps = page.getByRole('region', {name: 'App status'});
  await expect(operations.getByText('1 vacant upcoming slot')).toBeVisible();
  await expect(operations.getByText('2 occupied slots awaiting a match')).toBeVisible();
  const team = operations.getByRole('link', {name: /Work Mission · Brothers/});
  await expect(team).toContainText('No upcoming verified gatherings');
  await expect(team).toContainText('Series link on file');

  const columns = () => operations.evaluate(node => getComputedStyle(node.parentElement!).gridTemplateColumns.split(' ').length);
  await expect.poll(columns).toBe(2);
  await page.locator('.wd-sheep-button').click();
  const little = page.getByRole('dialog', {name: 'Little Assistant'});
  await expect(little).toBeVisible();
  await expect(little).toHaveAttribute('data-beside', 'true');
  await expect.poll(columns).toBe(1);
  const [operationsBox, appsBox, littleBox] = await Promise.all([
   operations.boundingBox(), apps.boundingBox(), little.boundingBox(),
  ]);
  expect(appsBox!.y).toBeGreaterThan(operationsBox!.y);
  expect(appsBox!.x + appsBox!.width).toBeLessThanOrEqual(littleBox!.x + 1);
  const jobBox = await jobHealth.boundingBox();
  expect(jobBox!.x + jobBox!.width).toBeLessThanOrEqual(littleBox!.x + 1);
  await little.getByRole('button', {name: 'Close Little Assistant'}).click();
  await expect(little).not.toBeVisible();
  await expect.poll(columns).toBe(2);
  await page.setViewportSize({width: 320, height: 740});
  await expect.poll(columns).toBe(1);

  await expect(jobHealth.getByText('Stale receipt')).toBeVisible();
  expect(await jobHealth.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);

  const copied = async () => page.locator('html').getAttribute('data-studio-test-copy');
  expect(await copied()).toBeNull();
  await page.getByRole('button', {name: 'Copy status'}).click();
  await expect(page.getByText('Status copied', {exact: true})).toBeVisible();
  const snapshot = JSON.parse((await copied())!);
  expect(snapshot).toEqual({schema: 1, checkedAt: expect.any(String), summary: apiSummary});
  expect(new Date(snapshot.checkedAt).toISOString()).toBe(snapshot.checkedAt);
 } finally {
  if (child.exitCode === null && child.signalCode === null) {
   const exited = once(child, 'exit');
   child.kill();
   await exited;
  }
  await new Promise<void>(resolve => auth.close(() => resolve()));
 }
});
