import assert from 'node:assert/strict';
import test from 'node:test';
import {checkRelease} from '../../scripts/check-release-smoke.mjs';

const stage = 'https://lvzion-official-abc123-lvzion.vercel.app';
function expected(url:string) {
  const {hostname,pathname} = new URL(url);
  if (hostname === 'www.lvz.app') return new Response(null,{status:308,headers:{location:'https://lvz.app/'}});
  if (pathname === '/modules/media-team') return new Response(null,{status:307,headers:{location:'/sign-in?continue=media-team'}});
  return new Response(null,{headers:{'content-type':pathname.startsWith('/api/')?'application/json':'text/html; charset=utf-8'}});
}

test('staged checks use only the exact origin and no cookies or redirects', async () => {
  const urls:string[] = [];
  const report = await checkRelease(['--staged',stage + '/'], (url:string, options:RequestInit) => {
    urls.push(url);
    assert.equal(options.method,'GET');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'manual');
    assert.ok(options.signal);
    assert.equal(new URL(url).origin,stage);
    assert.equal(new URL(url).search,'');
    return expected(url);
  });
  assert.equal(report.passed,true);
  assert.equal(urls.length,5);
});

test('production checks both canonical and redirect aliases', async () => {
  const report = await checkRelease(['--production'],expected);
  assert.equal(report.passed,true);
  assert.equal(report.results.length,6);
  assert.ok(report.results.some(({origin,status}) => origin === 'https://www.lvz.app' && status === 308));
});

test('the staged identity reaches the staged build only and stays out of the report', async () => {
  const sent:(string|null)[] = [];
  const watch = (url:string, options:RequestInit) => {
    sent.push(new Headers(options.headers).get('x-vercel-trusted-oidc-idp-token'));
    return expected(url);
  };
  const staged = await checkRelease(['--staged',stage],watch,'fictional-identity');
  assert.deepEqual([...new Set(sent)],['fictional-identity']);
  assert.doesNotMatch(JSON.stringify(staged),/fictional-identity/);
  sent.length = 0;
  await checkRelease(['--production'],watch,'fictional-identity');
  assert.deepEqual([...new Set(sent)],[null]);
});

test('a login wall, malformed MIME, wrong redirect or transport failure never passes', async () => {
  const report = await checkRelease(['--staged',stage], (url:string) => {
    switch (new URL(url).pathname) {
      case '/sign-in': return new Response(null,{status:401});
      case '/api/study-rooms/feed': return new Response(null,{headers:{'content-type':'text/html'}});
      case '/modules/media-team': return new Response(null,{status:307,headers:{location:'https://lvz.app/sign-in?secret=value'}});
      case '/api/announcements/feed': throw new Error('Private response detail');
      default: return expected(url);
    }
  });
  assert.equal(report.passed,false);
  assert.equal(report.results.filter(({result}) => result !== 'pass').length,4);
  assert.doesNotMatch(JSON.stringify(report),/secret|Private response detail/);
});

test('invalid staged input is refused before any network request', async () => {
  for (const bad of ['https://lvz.app','https://lvzion-official-x.vercel.app.evil.invalid',
    stage + '?token=flag', stage + '/install', 'http://lvzion-official-abc123-lvzion.vercel.app']) {
    await assert.rejects(checkRelease(['--staged',bad], () => assert.fail('Unexpected request')),/exact/);
  }
});

const combined = ['--staged',stage,'--combined'];
const teamReads = [
  '/api/morning-prayer?team=brothers&from=2027-01-01&to=2027-01-01',
  '/api/morning-prayer?team=sisters&from=2027-01-01&to=2027-01-01',
  '/api/morning-prayer/access?team=brothers',
  '/api/morning-prayer/access?team=sisters',
];

const studioHeading = '<header><h1>LVZ Studio</h1></header>';
const studioSignIn = (href:string) => `<a class="ui-row" href="${href}">Sign in to LV Zion</a>`;
const signedOutStudio = studioHeading + studioSignIn('/sign-in');

function combinedResponse(url:string) {
  const {hostname,pathname,searchParams} = new URL(url);
  if (hostname === 'www.lvz.app') return expected(url);
  const headers = new Headers({
    'content-type':pathname.startsWith('/api/')?'application/json':'text/html; charset=utf-8',
    'cache-control':'private, no-store, max-age=0',
    vary:'RSC, Cookie',
  });
  const isTV = pathname === '/mothers-love/tv' || pathname === '/mothers-love/tv/renderer.html';
  headers.set('content-security-policy',isTV ? "frame-ancestors 'self'; base-uri 'self'" : "frame-ancestors 'none'");
  const team = searchParams.get('team');
  const redirects:Record<string,string> = {
    '/':'/sign-in',
    '/modules/guidance-teachers':'/modules/worship-duty',
    '/modules/worship-duty':'/sign-in?continue=worship-duty',
    '/modules/media-team':'/sign-in?continue=media-team',
    '/modules/work-mission-prayer':'/sign-in?continue=work-mission-' + team,
  };
  if (redirects[pathname]) {
    headers.set('location',redirects[pathname]);
    return new Response(null,{status:307,headers});
  }
  if (pathname.endsWith('/feed')) {
    headers.set('cache-control','public, max-age=60');
    return new Response(null,{headers});
  }
  if (pathname === '/studio') {
    return new Response(signedOutStudio,{headers});
  }
  if (pathname.startsWith('/api/') && pathname !== '/api/mothers-love' && pathname !== '/api/mothers-love/tv') {
    return new Response(pathname === '/api/studio/owner' ? '{"owner":false}' : '{"error":"Sign in."}',{status:401,headers});
  }
  return new Response(null,{headers});
}

test('combined checks only read the target and cover both teams, Studio, the retired app and the native campaign', async () => {
  const urls:string[] = [];
  const report = await checkRelease(combined,(url:string,options:RequestInit) => {
    const target = new URL(url);
    assert.equal(target.origin,stage);
    assert.equal(options.method,'GET');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'manual');
    assert.equal(options.headers,undefined);
    assert.equal(options.body,undefined);
    urls.push(target.pathname + target.search);
    return combinedResponse(url);
  });

  assert.deepEqual(report.results.filter(({result}) => result !== 'pass'),[]);
  assert.equal(report.passed,true);
  assert.equal(urls.length,new Set(urls).size);
  for (const path of [
    '/studio','/api/studio/owner','/api/studio/summary','/modules/guidance-teachers',
    '/modules/work-mission-prayer?team=brothers','/modules/work-mission-prayer?team=sisters',
    ...teamReads,'/api/members','/api/assistant/chats','/api/study-rooms?day=2027-01-01',
    '/mothers-love','/mothers-love/send','/mothers-love/expressions','/mothers-love/sharing',
    '/mothers-love/poster','/mothers-love/tv','/mothers-love/tv/renderer.html','/api/mothers-love',
    '/api/mothers-love/tv','/api/mothers-love/member','/api/mothers-love/manage',
  ]) assert.ok(urls.includes(path),path);
});

test('combined rejects status, redirect, Studio disclosure, cache and framing regressions without reporting values', async () => {
  const failures = new Map([
    ['/modules/guidance-teachers','redirect'],
    ['/modules/work-mission-prayer?team=brothers','redirect'],
    [teamReads[3],'status'],
    ['/studio','studio-denial'],
    ['/api/studio/owner','studio-denial'],
    ['/api/studio/summary','vary'],
    ['/api/members','cache-control'],
    ['/api/announcements/feed','cache-control'],
    ['/api/mothers-love/tv','cache-control'],
    ['/mothers-love/tv','frame-ancestors'],
  ]);
  const report = await checkRelease(combined,(url:string) => {
    const {pathname,search} = new URL(url);
    const response = combinedResponse(url);
    const headers = new Headers(response.headers);
    switch (failures.get(pathname + search)) {
      case 'redirect':
        headers.set('location',pathname.endsWith('guidance-teachers')
          ? '/modules/worship-duty?unexpected=private-value' : '/sign-in?continue=work-mission-sisters');
        break;
      case 'status':
        return new Response('{"private-value":true}',{headers});
      case 'studio-denial':
        return pathname === '/studio'
          ? new Response(signedOutStudio + '<div id="studio-app-status">private-value</div>',{headers})
          : new Response('{"owner":false,"private-value":true}',{status:401,headers});
      case 'vary':
        headers.set('vary','RSC');
        break;
      case 'cache-control':
        headers.set('cache-control',pathname.endsWith('/feed') ? 'public, max-age=60, s-maxage=600' : 'public, max-age=60');
        break;
      case 'frame-ancestors':
        headers.set('content-security-policy',"frame-ancestors 'none'");
        break;
    }
    return new Response(response.body,{status:response.status,headers});
  });

  assert.equal(report.passed,false);
  const rejected = report.results.filter(({result}) => result !== 'pass');
  assert.equal(rejected.length,failures.size);
  for (const entry of rejected) {
    assert.ok("failedCheck" in entry,entry.path);
    assert.equal(entry.failedCheck,failures.get(entry.path),entry.path);
  }
  assert.doesNotMatch(JSON.stringify(report),/private-value/);
});

test('combined production includes the www redirect and still refuses invalid staged origins', async () => {
  const report = await checkRelease(['--production','--combined'],combinedResponse);
  assert.equal(report.passed,true);
  assert.ok(report.results.some(({origin,status}) => origin === 'https://www.lvz.app' && status === 308));
  await assert.rejects(checkRelease(['--staged',stage + '?token=flag','--combined'],
    () => assert.fail('Unexpected network request')),/exact/);
});

test('Studio denial passes with either sign-in return and does not rely on the message copy', async () => {
  for (const body of [
    studioHeading + '<p>Sign in, then reopen LVZ Studio from Codex.</p>' + studioSignIn('/sign-in'),
    studioHeading + '<p>Sign in, then open LVZ Studio from Manage.</p>' + studioSignIn('/sign-in'),
    studioHeading + studioSignIn('/sign-in?continue=studio'),
  ]) {
    const report = await checkRelease(combined,url => {
      const response = combinedResponse(url);
      return new URL(url).pathname === '/studio' ? new Response(body,{headers:response.headers}) : response;
    });
    assert.equal(report.passed,true);
  }
});

test('Studio requires its own rendered sign-in action and no owner controls', async () => {
  for (const body of [
    '<a class="app-frame-session" href="/sign-in">Sign in</a>' + studioHeading,
    studioHeading + `<script>${studioSignIn('/sign-in')}</script>`,
    studioHeading + studioSignIn('https://other.example/sign-in'),
    studioHeading + studioSignIn('/sign-in?continue=members-manage'),
    '<header><h1>LVZ Studio</h1><button>Copy status</button></header>' + studioSignIn('/sign-in'),
    signedOutStudio + '<section aria-labelledby="studio-operations"></section>',
  ]) {
    const report = await checkRelease(combined,url => {
      const response = combinedResponse(url);
      return new URL(url).pathname === '/studio' ? new Response(body,{headers:response.headers}) : response;
    });
    assert.equal(report.passed,false);
    const studio = report.results.find(({path}) => path === '/studio');
    assert.equal(studio?.result,'unexpected-response');
    assert.ok(studio && 'failedCheck' in studio);
    assert.equal(studio.failedCheck,'studio-denial');
  }
});
