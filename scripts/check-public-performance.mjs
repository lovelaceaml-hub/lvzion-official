// Manual, anonymous production smoke. Node 24: node scripts/check-public-performance.mjs
// No cookies, redirects, query strings, visitor data or external telemetry.
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';

const origin = 'https://lvz.app';
const paths = ['/install', '/display', '/api/study-rooms/feed'];

export async function measure(fetcher = fetch) {
  return Promise.all(paths.map(async path => {
    const samples = [];
    for (let i = 0; i < 3; i++) {
      const started = performance.now();
      try {
        const response = await fetcher(origin + path, {
          credentials: 'omit', redirect: 'manual', signal: AbortSignal.timeout(8000)
        });
        const ttfbMs = Math.round(performance.now() - started);
        await response.body?.cancel();
        samples.push({
          status: response.status, ttfbMs,
          cache: response.headers.get('x-vercel-cache'),
          cacheControl: response.headers.get('cache-control'),
          age: response.headers.get('age')
        });
      } catch {
        samples.push({status: 0, error: 'Public request failed or timed out'});
      }
    }
    return {path, samples};
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await measure();
  console.log(JSON.stringify(report, null, 2));
  if (report.some(({samples}) => samples.some(({status}) => status !== 200))) process.exitCode = 1;
}
