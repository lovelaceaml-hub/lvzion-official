// Node 24. Read-only route checks; Vercel deployment identity is verified separately.
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';

const production = 'https://lvz.app';
const routes = [
  {path:'/install',mime:'text/html'},
  {path:'/sign-in',mime:'text/html'},
  {path:'/api/study-rooms/feed',mime:'application/json'},
  {path:'/api/announcements/feed',mime:'application/json'},
  {path:'/modules/media-team',redirectPath:'/sign-in',status:307},
];

function targets(args) {
  if (args.length === 1 && args[0] === '--production') return {mode:'production',origin:production};
  if (args.length === 2 && args[0] === '--staged' &&
      /^https:\/\/lvzion-official-[a-z0-9]+(?:-[a-z0-9]+)*\.vercel\.app\/?$/.test(args[1])) {
    return {mode:'staged',origin:new URL(args[1]).origin};
  }
  throw new Error('Use --production or --staged <exact https://lvzion-official-...vercel.app origin>.');
}

function redirectMatches(location, base, path) {
  try {
    if (!location) return false;
    const target = new URL(location, base);
    return target.origin === base && target.pathname === path && !target.hash && !target.username && !target.password;
  } catch {
    return false;
  }
}

/**
 * @param {string[]} args
 * @param {(url: string, options: RequestInit) => Response | Promise<Response>} fetcher
 */
export async function checkRelease(args, fetcher = fetch) {
  const {mode,origin} = targets(args);
  const checks = routes.map(route => ({origin, ...route}));
  if (mode === 'production') checks.push({
    origin:'https://www.lvz.app',path:'/',redirectPath:'/',redirectOrigin:production,status:308,
  });
  const results = await Promise.all(checks.map(async check => {
    const started = performance.now();
    const base = {origin:check.origin,path:check.path};
    try {
      const response = await fetcher(check.origin + check.path,{
        method:'GET',redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(8000),
      });
      const ms = Math.round(performance.now() - started);
      const type = response.headers.get('content-type')?.split(';',1)[0]?.trim().toLowerCase();
      const pass = check.redirectPath
        ? response.status === check.status && redirectMatches(
          response.headers.get('location'), check.redirectOrigin ?? check.origin, check.redirectPath,
        ) && (!check.redirectOrigin || response.headers.get('location') === check.redirectOrigin + check.redirectPath)
        : response.status === 200 && type === check.mime;
      await response.body?.cancel();
      return {...base,status:response.status,ms,result:pass?'pass':'unexpected-response'};
    } catch {
      return {...base,status:0,ms:Math.round(performance.now() - started),result:'unreachable-or-timeout'};
    }
  }));
  return {mode,origin,passed:results.every(({result}) => result === 'pass'),results};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const report = await checkRelease(process.argv.slice(2));
    console.log(JSON.stringify(report,null,2));
    if (!report.passed) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
