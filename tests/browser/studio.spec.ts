import {spawn} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {expect, test} from '@playwright/test';

test('Studio denies signed-out and nonowner requests without disclosing upstream errors', async ({context, page}) => {
 test.setTimeout(70_000);
 const user = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', aud: 'authenticated', role: 'authenticated',
  email: 'studio-test@example.invalid', app_metadata: {}, user_metadata: {},
 };
 let reads = 0;
 let summaryAvailable = true;
 const auth = createServer((request, response) => {
  response.setHeader('Content-Type', 'application/json');
  if (request.url === '/auth/v1/user') return response.end(JSON.stringify(user));
  if (request.url === '/rest/v1/rpc/studio_owner_summary') {
   reads++;
   if (!summaryAvailable) return response.writeHead(503).end(JSON.stringify({message: 'Private upstream detail'}));
   return response.writeHead(403).end(JSON.stringify({code: '42501', message: 'Private upstream detail'}));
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
  expect(reads).toBe(0);
  await page.goto(origin + '/studio');
  await expect(page.getByRole('link', {name: 'Sign in to LV Zion'})).toHaveAttribute('href', '/sign-in');

  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const payload = encode({alg: 'HS256', typ: 'JWT'}) + '.' + encode({sub: user.id, aud: user.aud, exp: expires_at});
  const signature = createHmac('sha256', 'studio-fictional-loopback').update(payload).digest('base64url');
  await context.addCookies([{
   name: 'sb-127-auth-token', url: origin, httpOnly: true,
   value: 'base64-' + encode({access_token: payload + '.' + signature, refresh_token: 'fictional',
    expires_at, expires_in: 3600, token_type: 'bearer', user}),
  }]);
  const denied = await context.request.get(origin + '/api/studio/summary');
  expect(denied.status()).toBe(403);
  expect(denied.headers()['cache-control']).toContain('no-store');
  expect(await denied.json()).toEqual({error: 'Studio is available to the LV Zion owner.'});
  expect(reads).toBeGreaterThan(0);
  await page.goto(origin + '/studio');
  await expect(page.getByText('Studio is available to the LV Zion owner.')).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Operations'})).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Copy status'})).toHaveCount(0);
  summaryAvailable = false;
  const unavailable = await context.request.get(origin + '/api/studio/summary');
  expect(unavailable.status()).toBe(503);
  expect(await unavailable.json()).toEqual({error: 'Studio status is temporarily unavailable.'});
 } finally {
  if (child.exitCode === null && child.signalCode === null) {
   const exited = once(child, 'exit');
   child.kill();
   await exited;
  }
  await new Promise<void>(resolve => auth.close(() => resolve()));
 }
});
