import {spawn} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {expect, test} from '@playwright/test';

// Loopback only: the app is real, the database is a stand-in that answers as the owner's would.
// The database test covers the owner check itself.
test('the owner points at a real page, changes it, compares, saves and sends', async ({context, page}) => {
 test.setTimeout(110_000);
 const user = {id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', aud: 'authenticated', role: 'authenticated', email: 'studio-test@example.invalid', app_metadata: {}, user_metadata: {}};
 const items = new Map<string, Record<string, unknown>>(), wrote: string[] = [];
 let owner = false, broken = false;
 const memberId = 'aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb', asked: string[] = [], seen = new Set<string>();
 const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
 const sessionFor = (who: typeof user) => {
  const expires_at = Math.floor(Date.now() / 1000) + 3600, payload = encode({alg: 'HS256', typ: 'JWT'}) + '.' + encode({sub: who.id, aud: who.aud, exp: expires_at});
  return {access_token: payload + '.' + createHmac('sha256', 'x').update(payload).digest('base64url'), refresh_token: 'fictional', expires_at, expires_in: 3600, token_type: 'bearer', user: who};
 };
 const auth = createServer(async (request, response) => {
  response.setHeader('Content-Type', 'application/json');
  const url = request.url || '', chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const input = chunks.length ? JSON.parse(Buffer.concat(chunks).toString() || '{}') : {};
  const deny = () => response.writeHead(403).end(JSON.stringify({code: '42501', message: 'Private upstream detail'}));
  // The made-up member's sign-in: a link made for its address alone, then a session of its own.
  if (url.startsWith('/auth/v1/admin/generate_link')) { asked.push(input.type + ' ' + input.email); return response.end(JSON.stringify({...user, id: memberId, email: input.email, action_link: 'http://127.0.0.1/x', email_otp: '1', hashed_token: 'fictional-hash', verification_type: 'recovery', redirect_to: ''})); }
  if (url.startsWith('/auth/v1/verify')) return response.end(JSON.stringify(sessionFor({...user, id: memberId, email: 'test-member@check.lvz.invalid'})));
  if (url === '/auth/v1/user') { const who = JSON.parse(Buffer.from(String(request.headers.authorization).split('.')[1] || '', 'base64url').toString() || '{}').sub; seen.add(who); return response.end(JSON.stringify(who === memberId ? {...user, id: memberId, email: 'test-member@check.lvz.invalid'} : user)); }
  if (url === '/rest/v1/rpc/my_membership_id') return response.end(JSON.stringify(user.id));
  if (url === '/rest/v1/rpc/member_initials') return response.end(JSON.stringify('SE'));
  if (url === '/rest/v1/rpc/module_switches') return owner ? response.end('{"modules":[]}') : deny();
  if (url === '/rest/v1/rpc/studio_workbench') return !owner ? deny() : broken ? response.writeHead(503).end('{}') : response.end(JSON.stringify([...items.values()]));
  if (url === '/rest/v1/rpc/studio_workbench_save') {
   if (!owner) return deny();
   if (broken) return response.writeHead(503).end('{}');
   const now = new Date().toISOString();
   items.set(input.p_id, {id: input.p_id, kind: input.p_kind, title: input.p_title, body: input.p_body, createdAt: now, updatedAt: now, archived: false});
   return response.end(JSON.stringify(now));
  }
  if (url === '/rest/v1/rpc/studio_workbench_archive') { if (!owner) return deny(); const item = items.get(input.p_id); if (item) item.archived = input.p_archived; return response.end('true'); }
  if (request.method !== 'GET' && !/^\/rest\/v1\/rpc\//.test(url)) wrote.push(request.method + ' ' + url);
  response.writeHead(404).end('{}');
 });
 await once(auth.listen(54321, '127.0.0.1'), 'listening');
 // Local sign-in accepts one fixed address only.
 const port = '3000';
 const origin = 'http://127.0.0.1:' + port;
 const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', port], {
  env: {...process.env, LVZ_MEMBER_SYSTEM_ENABLED: 'true', LVZ_SELF_SERVICE_SIGNUP_ENABLED: 'false', LVZ_DATABASE_ENV: 'local', LVZ_LOCAL_INTEGRATION: 'true', LVZ_APP_ORIGIN: origin,
   NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'fictional-loopback-key',
   SUPABASE_SECRET_KEY: 'fictional-loopback-secret', LVZ_RATE_LIMIT_SECRET: 'fictional-rate-limit-secret-for-tests-only'}, stdio: 'ignore'});
 const shot = async (name: string) => { if (process.env.LVZ_SHOTS) await page.screenshot({path: `${process.env.LVZ_SHOTS}/${name}.png`}); };
 try {
  await expect.poll(() => fetch(origin + '/api/studio/map').then(r => r.status).catch(() => 0), {timeout: 40_000}).toBe(401);
  const post = (path: string, data: unknown) => context.request.post(origin + path, {data, headers: {origin, 'content-type': 'application/json'}});
  const id = 'cccccccc-cccc-4ccc-8ccc-000000000001';
  await test.step('signed out and ordinary members get nothing', async () => {
   for (const path of ['/api/studio/workbench']) expect((await context.request.get(origin + path)).status()).toBe(401);
   expect((await post('/api/studio/workbench', {action: 'archive', id, archived: true})).status()).toBe(401);
   expect((await post('/api/studio/assist', {note: 'x'})).status()).toBe(401);
   expect((await post('/api/studio/viewer', {})).status()).toBe(401);
   await page.goto(origin + '/studio/workbench');
   await expect(page.getByRole('link', {name: 'Sign in to LV Zion'})).toHaveAttribute('href', '/sign-in?continue=studio-workbench');
   await context.addCookies([{name: 'sb-127-auth-token', url: origin, httpOnly: true, value: 'base64-' + encode(sessionFor(user))}]);
   for (const path of ['/api/studio/map', '/api/studio/workbench']) { const r = await context.request.get(origin + path); expect(r.status(), path).toBe(403); expect(await r.text()).not.toContain('upstream'); }
   expect((await post('/api/studio/workbench', {action: 'archive', id, archived: true})).status()).toBe(403);
   expect((await post('/api/studio/assist', {note: 'x'})).status()).toBe(403);
   expect((await post('/api/studio/viewer', {})).status()).toBe(403);
   expect(asked).toEqual([]);
   await page.goto(origin + '/studio/workbench');
   await expect(page.getByText('Studio is available to the LV Zion owner.')).toBeVisible();
   await expect(page.locator('iframe')).toHaveCount(0);
  });
  await test.step('only listed pages may be framed, by lvz.app itself', async () => {
   for (const [path, who] of [['/members', "'self'"], ['/sign-in', "'self'"], ['/studio', "'none'"], ['/studio/workbench', "'none'"], ['/concert', "'none'"], ['/mothers-love', "'none'"], ['/members/other', "'none'"]])
    expect((await context.request.get(origin + path, {maxRedirects: 0})).headers()['content-security-policy'], path).toBe(`frame-ancestors ${who}; base-uri 'self'; object-src 'none'`);
  });
  owner = true;
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto(origin + '/studio/workbench?page=/appearance');
  const inspector = page.getByRole('complementary', {name: 'Inspector'}), explorer = page.getByRole('navigation', {name: 'Explorer'}), stage = page.getByRole('region', {name: 'Preview'});
  const shown = page.frameLocator('iframe').first(), heading = shown.locator('h1').first();
  await expect(heading).toBeVisible({timeout: 15_000});
  await expect(explorer.getByText('Read from the version built')).toBeVisible();
  await expect(explorer.getByText('On this page now')).toBeVisible();
  await shot('wide-first');
  const point = async (target = heading) => { const box = (await target.boundingBox())!; await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); };
  await test.step('pointing at a part reads it and never presses it', async () => {
   await point();
   await expect(inspector.getByText('What you are changing', {exact: true}).first()).toBeVisible();
   const at = await shown.locator('body').evaluate(() => location.pathname);
   const link = shown.locator('a[href],button').first(); await point(link);
   await page.waitForTimeout(300);
   expect(await shown.locator('body').evaluate(() => location.pathname)).toBe(at);
   await point();
  });
  await test.step('a change is drawn, kept as a draft, and undone', async () => {
   const before = await heading.evaluate(e => getComputedStyle(e).fontSize);
   await inspector.getByLabel('Text size').fill('41');
   await expect.poll(() => heading.evaluate(e => getComputedStyle(e).fontSize)).toBe('41px');
   await expect(page.getByText('Draft saved')).toBeVisible({timeout: 5000});
   const draft = [...items.values()][0] as {kind: string; body: {changes: {before: string; after: string}[]}};
   expect(draft.kind).toBe('draft'); expect(draft.body.changes[0]).toMatchObject({before, after: '41px'});
   await page.getByRole('button', {name: 'Undo', exact: true}).click();
   await expect.poll(() => heading.evaluate(e => getComputedStyle(e).fontSize)).toBe(before);
   await inspector.getByLabel('Text size').fill('41');
  });
  await test.step('words, hiding and a note about behaviour', async () => {
   const words = inspector.getByLabel('Words', {exact: true}), old = (await heading.textContent())!;
   await words.fill('Look and feel');
   await expect(heading).toHaveText('Look and feel');
   await words.fill(old); await expect(heading).toHaveText(old);
   await inspector.getByLabel('What it should do').fill('Go back to Home when tapped');
   await inspector.getByRole('button', {name: 'Add to the changes'}).click();
   await expect(inspector.getByRole('heading', {name: 'Your changes (2)'})).toBeVisible();
   await inspector.getByRole('button', {name: 'Hide it'}).click();
   await expect(heading).toBeHidden();
   await page.getByRole('button', {name: 'Undo', exact: true}).click();
   await expect(heading).toBeVisible();
  });
  await test.step('side by side keeps the live page unchanged', async () => {
   await page.getByRole('button', {name: 'Side by side'}).click();
   await expect(page.locator('iframe')).toHaveCount(2);
   const now = page.frameLocator('iframe').nth(0).locator('h1').first(), next = page.frameLocator('iframe').nth(1).locator('h1').first();
   await expect(next).toBeVisible();
   await expect.poll(() => next.evaluate(e => getComputedStyle(e).fontSize)).toBe('41px');
   expect(await now.evaluate(e => getComputedStyle(e).fontSize)).not.toBe('41px');
   await expect(stage.getByText('Now, live code')).toBeVisible(); await expect(stage.getByText('Preview, your draft')).toBeVisible();
   await shot('wide-both');
  });
  await test.step('sizes, dark and the signed-out view', async () => {
   await page.getByRole('button', {name: 'With changes'}).click();
   await page.getByRole('button', {name: 'Dark', exact: true}).click();
   await expect.poll(() => shown.locator('html').getAttribute('data-lvz-scheme')).toBe('dark');
   for (const size of ['duo-closed', 'duo-open', 'tablet', 'desktop', 'tv', 'phone']) {
    await page.getByLabel('Screen size').first().selectOption(size);
    await expect(heading).toBeVisible();
    if (size === 'desktop') await shot('wide-dark-desktop');
   }
   await page.getByRole('button', {name: 'Light', exact: true}).click();
   await page.getByLabel('Seen as').selectOption('out');
   await expect.poll(() => shown.locator('body').evaluate(() => document.cookie.length + ':' + location.pathname).catch(() => 'closed'), {timeout: 10_000}).not.toBe('closed');
   await shot('wide-out');
   await page.getByLabel('Seen as').selectOption('me');
   await expect(heading).toBeVisible();
  });
  await test.step('a suggestion is shown beside the page and only kept on a yes', async () => {
   await point();
   const seen: string[] = [];
   await page.route('**/api/studio/assist', async route => { const sent = route.request().postDataJSON(); seen.push(JSON.stringify(sent)); await route.fulfill({json: {say: 'Lighter title.', changes: [{id: 'a0', kind: 'style', scope: 'one', selector: sent.selected.selector, what: sent.selected.what, prop: 'font-weight', before: '700', after: '400', range: 'every', look: 'both'}]}}); });
   await inspector.getByLabel('Ask for a change').fill('Calmer title');
   await inspector.getByRole('button', {name: 'Suggest'}).click();
   await expect(inspector.getByText('Lighter title.')).toBeVisible();
   await expect(inspector.getByRole('heading', {name: 'Your changes (2)'})).toBeVisible();
   await inspector.getByRole('button', {name: 'Keep these'}).click();
   await expect(inspector.getByRole('heading', {name: 'Your changes (3)'})).toBeVisible();
   expect(seen).toHaveLength(1);
  });
  await test.step('a version is saved, compared and restored; a request is sent', async () => {
   await inspector.getByRole('button', {name: 'Save a version'}).click();
   await expect(inspector.getByRole('button', {name: 'Compare'})).toBeVisible();
   await inspector.getByRole('button', {name: 'Clear', exact: true}).click();
   await expect(inspector.getByRole('heading', {name: 'Your changes (0)'})).toBeVisible();
   await inspector.getByRole('button', {name: 'Compare'}).click();
   await expect(stage.getByText(/^Version: /)).toBeVisible();
   await inspector.getByRole('button', {name: 'Restore'}).click();
   await expect(inspector.getByRole('heading', {name: 'Your changes (3)'})).toBeVisible();
   await inspector.getByRole('button', {name: 'Send to be built'}).click();
   await expect(inspector.getByText('Nothing is being built yet.')).toBeVisible();
   await expect(inspector.getByText(/^LVZ1\./)).toBeVisible();
   expect([...items.values()].filter(i => i.kind === 'request')).toHaveLength(1);
   await shot('wide-sent');
  });
  await test.step('a failed save says so and can be tried again', async () => {
   broken = true;
   await inspector.getByLabel('Name', {exact: true}).fill('Calmer look');
   await expect(page.getByText('Not saved', {exact: true})).toBeVisible({timeout: 5000});
   broken = false;
   await page.getByRole('button', {name: 'Save again'}).click();
   await expect(page.getByText('Draft saved')).toBeVisible();
  });
  await test.step('the draft is there after reopening, on a phone and an open Duo', async () => {
   await page.setViewportSize({width: 390, height: 844});
   await page.reload();
   await expect(heading).toBeVisible({timeout: 15_000});
   await expect.poll(() => heading.evaluate(e => getComputedStyle(e).fontSize)).toBe('41px');
   const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
   expect(await fits()).toBe(true); await shot('phone-look');
   await page.getByRole('button', {name: 'Pages', exact: true}).click(); await expect(explorer).toBeVisible(); expect(await fits()).toBe(true); await shot('phone-pages');
   await page.getByRole('button', {name: /^Changes/}).click(); await expect(inspector).toBeVisible(); expect(await fits()).toBe(true); await shot('phone-changes');
   await page.setViewportSize({width: 669, height: 951});
   await page.getByRole('button', {name: 'Preview', exact: true}).click();
   await expect(inspector).toBeVisible(); await expect(heading).toBeVisible(); expect(await fits()).toBe(true); await shot('duo');
  });
  await test.step('find a part, open its page', async () => {
   await page.setViewportSize({width: 1440, height: 900});
   await explorer.getByRole('searchbox').fill('announcements');
   await explorer.getByRole('button', {name: 'Main page'}).first().click();
   await expect(page).toHaveURL(/page=%2Fmodules%2Fannouncements/);
   await expect(shown.locator('body')).toBeVisible();
   await shot('wide-found');
   await explorer.getByRole('searchbox').fill('');
   await page.goto(origin + '/studio/workbench?page=/members');
   seen.clear(); await page.getByLabel('Seen as').selectOption('out');
   const apart = () => page.locator('iframe').first().evaluate(f => (f as HTMLIFrameElement & {contentWindow: {credentialless?: boolean}}).contentWindow.credentialless);
   await expect.poll(apart).toBe(true);
   // The signed-out frame carries no session: Home sends a visitor to sign in or offers it.
   await expect(shown.getByRole('link', {name: /sign in/i}).or(shown.getByRole('button', {name: /sign in/i})).first()).toBeVisible({timeout: 15_000});
   await shot('wide-signed-out');
   // The made-up member signs in inside the frame alone, by its fixed address, and the owner stays signed in outside it.
   const mine = await context.cookies(origin); seen.clear();
   await page.getByLabel('Seen as').selectOption('member');
   await expect.poll(() => seen.has(memberId), {timeout: 15_000}).toBe(true);
   expect(await apart()).toBe(true); await page.waitForTimeout(500); seen.clear();
   await shown.locator('body').evaluate(() => fetch('/api/members/avatar')); expect([...seen]).toEqual([memberId]);
   await expect(page.getByText('could not sign in')).toHaveCount(0);
   expect([...new Set(asked)]).toEqual(['recovery test-member@check.lvz.invalid']);
   expect(await context.cookies(origin)).toEqual(expect.arrayContaining(mine)); // the frame's own is listed beside it
   seen.clear(); expect(await page.evaluate(() => fetch('/api/studio/workbench').then(r => r.status))).toBe(200);
   expect(seen.has(user.id)).toBe(true);
   await shot('wide-member');
  });
  expect(wrote).toEqual([]);
 } finally {
  if (child.exitCode === null && child.signalCode === null) { const exited = once(child, 'exit'); child.kill(); await exited; }
  await new Promise<void>(resolve => auth.close(() => resolve()));
 }
});
