// Node 24. Read-only route checks; Vercel deployment identity is verified separately.
// Add --combined at the end of either command to verify the current native release state.
// The combined profile assumes Work Mission teams and Little are enabled.
// The staged release workflow sets LVZ_STAGED_IDENTITY to GitHub's short-lived identity, which Vercel accepts in place
// of its sign-in screen. It goes to the staged build only.
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';

const production = 'https://lvz.app';
const html = 'text/html';
const json = 'application/json';
const pageRoutes = [
  {path:'/install',mime:html},
  {path:'/sign-in',mime:html},
  {path:'/api/study-rooms/feed',mime:json},
  {path:'/api/announcements/feed',mime:json},
];
const mediaTeamRoute = {path:'/modules/media-team',redirectPath:'/sign-in',status:307};

const privateJson = (path, options = {}) => ({
  path, mime:json, status:401, cache:'private', ...options,
});
const signIn = (path, app) => ({
  path, status:307, redirectPath:'/sign-in', redirectSearch:app ? '?continue=' + app : '',
  cache:'private',
});
const smokeDay = '2027-01-01'; // Required request input; signed-out reads never load this date.
const combinedRoutes = [
  signIn('/'),
  signIn('/modules/media-team','media-team'),
  signIn('/modules/worship-duty','worship-duty'),
  {path:'/modules/guidance-teachers', status:307, redirectPath:'/modules/worship-duty', redirectSearch:''},
  {path:'/modules/study-rooms', mime:html},
  {path:'/talk', mime:html, cache:'private'},
  {path:'/studio', mime:html, cache:'private', studioBody:'page'},
  privateJson('/api/studio/owner', {varyCookie:true, studioBody:'owner'}),
  privateJson('/api/studio/summary', {varyCookie:true, studioBody:'summary'}),
  ...['brothers','sisters'].flatMap(team => [
    signIn('/modules/work-mission-prayer?team=' + team, 'work-mission-' + team),
    privateJson('/api/morning-prayer?team=' + team + '&from=' + smokeDay + '&to=' + smokeDay),
    privateJson('/api/morning-prayer/access?team=' + team),
  ]),
  ...['','/send','/expressions','/sharing','/poster'].map(suffix => ({
    path:'/mothers-love' + suffix, mime:html, frameAncestors:"'none'",
  })),
  {path:'/mothers-love/tv', mime:html, cache:'private', frameAncestors:"'self'"},
  {path:'/mothers-love/tv/renderer.html', mime:html, frameAncestors:"'self'"},
  ...['/api/mothers-love','/api/mothers-love/tv'].map(path => privateJson(path, {status:200})),
  ...[
    '/api/mothers-love/member','/api/mothers-love/manage','/api/members','/api/talk',
    '/api/study-rooms?day=' + smokeDay,'/api/worship-duty','/api/assistant/chats','/api/announcements',
  ].map(path => privateJson(path)),
];

function targets(args) {
  if (args.length === 1 && args[0] === '--production') return {mode:'production',origin:production};
  if (args.length === 2 && args[0] === '--staged' &&
      /^https:\/\/lvzion-official-[a-z0-9]+(?:-[a-z0-9]+)*\.vercel\.app\/?$/.test(args[1])) {
    return {mode:'staged',origin:new URL(args[1]).origin};
  }
  throw new Error('Use --production or --staged <exact https://lvzion-official-...vercel.app origin>, optionally followed by --combined.');
}

function redirectMatches(location, base, path, search) {
  try {
    if (!location) return false;
    const target = new URL(location, base);
    return target.origin === base && target.pathname === path && !target.hash &&
      !target.username && !target.password && (search === undefined || target.search === search);
  } catch {
    return false;
  }
}

function cacheMatches(headers, cache) {
  const directives = (headers.get('cache-control') ?? '').toLowerCase().split(',').map(value => value.trim());
  if (cache === 'private') {
    return directives.includes('private') && directives.includes('no-store') &&
      !directives.includes('public') && !directives.some(value => value.startsWith('s-maxage='));
  }
  // Vercel consumes s-maxage at the edge and sends max-age to clients.
  return directives.includes('public') && directives.includes('max-age=60') &&
    !directives.some(value => /^(?:private|no-store|no-cache)(?:=|$)/.test(value) ||
      (/^(?:s-maxage|max-age)=/.test(value) && !['s-maxage=60','max-age=60'].includes(value)));
}

async function studioBodyMatches(response, kind) {
  if (kind === 'page') {
    const page = await response.text();
    // Exclude embedded React data when looking for the rendered sign-in action.
    const html = page.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
    const heading = /<header\b[^>]*>\s*<h1\b[^>]*>LVZ Studio<\/h1>([\s\S]*?)<\/header>/i.exec(html);
    if (!heading || /<button\b/i.test(heading[1]) ||
        page.includes('studio-operations') || page.includes('studio-app-status')) return false;

    const rows = html.slice(heading.index + heading[0].length).matchAll(/<a\b[^>]*>/gi);
    return [...rows].some(([tag]) => {
      const classes = /\sclass=(["'])(.*?)\1/i.exec(tag)?.[2].split(/\s+/);
      const href = /\shref=(["'])(.*?)\1/i.exec(tag)?.[2];
      return classes?.includes('ui-row') && (href === '/sign-in' || href === '/sign-in?continue=studio');
    });
  }

  try {
    const body = await response.json();
    if (typeof body !== 'object' || !body || Object.keys(body).length !== 1) return false;
    return kind === 'owner' ? body.owner === false : typeof body.error === 'string' && !!body.error;
  } catch {
    return false;
  }
}

async function failedCheck(response, check) {
  if (response.status !== (check.status ?? 200)) return 'status';
  const {headers} = response;
  if (check.redirectPath && (
    !redirectMatches(headers.get('location'), check.redirectOrigin ?? check.origin, check.redirectPath, check.redirectSearch) ||
    (check.redirectOrigin && headers.get('location') !== check.redirectOrigin + check.redirectPath)
  )) return 'redirect';

  const type = headers.get('content-type')?.split(';',1)[0]?.trim().toLowerCase();
  if (check.mime && type !== check.mime) return 'content-type';
  if (check.cache && !cacheMatches(headers, check.cache)) return 'cache-control';
  if (check.varyCookie && !headers.get('vary')?.toLowerCase().split(',').some(value => value.trim() === 'cookie'))
    return 'vary';
  if (check.frameAncestors && !headers.get('content-security-policy')?.split(';').some(
    value => value.trim() === 'frame-ancestors ' + check.frameAncestors,
  )) return 'frame-ancestors';
  if (check.studioBody && !await studioBodyMatches(response, check.studioBody)) return 'studio-denial';

  return null;
}

/**
 * @param {string[]} args
 * @param {(url: string, options: RequestInit) => Response | Promise<Response>} fetcher
 * @param {string} [identity]
 */
export async function checkRelease(args, fetcher = fetch, identity) {
  const combined = args.at(-1) === '--combined';
  const {mode,origin} = targets(combined ? args.slice(0,-1) : args);
  const selected = combined ? [
    ...pageRoutes.map(route => ({
      ...route,
      cache: route.mime === json ? 'public-feed' : route.path === '/sign-in' ? 'private' : undefined,
    })),
    ...combinedRoutes,
  ] : [...pageRoutes, mediaTeamRoute];
  const checks = selected.map(route => ({origin, ...route}));
  if (mode === 'production') checks.push({
    origin:'https://www.lvz.app',path:'/',redirectPath:'/',redirectOrigin:production,status:308,
  });
  const headers = mode === 'staged' && identity ? {'x-vercel-trusted-oidc-idp-token':identity} : undefined;
  const runCheck = async check => {
    const started = performance.now();
    const base = {origin:check.origin,path:check.path};
    try {
      const response = await fetcher(check.origin + check.path,{
        method:'GET',redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(8000),...(headers && {headers}),
      });
      const failed = await failedCheck(response, check);
      if (!response.bodyUsed) await response.body?.cancel();
      const ms = Math.round(performance.now() - started);
      return {
        ...base,status:response.status,ms,result:failed?'unexpected-response':'pass',
        ...(combined && failed ? {failedCheck:failed} : {}),
      };
    } catch {
      return {...base,status:0,ms:Math.round(performance.now() - started),result:'unreachable-or-timeout'};
    }
  };
  const results = [];
  // Keep deployment traffic bounded even when the combined profile gains routes.
  const batchSize = 6;
  for (let index = 0; index < checks.length; index += batchSize) {
    results.push(...await Promise.all(checks.slice(index,index + batchSize).map(runCheck)));
  }
  return {mode,origin,passed:results.every(({result}) => result === 'pass'),results};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const report = await checkRelease(process.argv.slice(2),fetch,process.env.LVZ_STAGED_IDENTITY);
    console.log(JSON.stringify(report,null,2));
    if (!report.passed) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
