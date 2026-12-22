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
