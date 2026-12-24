// Steps of .github/workflows/release-staged.yml. Reads only; it never deploys or promotes.
//   node release-staged.mjs pending             database changes this commit still needs, from the ledger
//   node release-staged.mjs live                deployment id lvz.app serves now
//   node release-staged.mjs unmoved <id>        fails if lvz.app serves another deployment than <id>
//   node release-staged.mjs staged <file> <id>  checks the saved `vercel deploy --json` answer and prints its address
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const DEPLOYMENT = /^dpl_[A-Za-z0-9]+$/;

/** The page names the deployment that served it. @param {string} html */
export function deploymentId(html) {
  const id = /\sdata-dpl-id="(dpl_[A-Za-z0-9]+)"/.exec(html)?.[1];
  if (!id) throw new Error('The page does not name its deployment.');
  return id;
}

/** @param {(url: string, options: RequestInit) => Response | Promise<Response>} fetcher */
export async function liveDeployment(fetcher = fetch) {
  const response = await fetcher('https://lvz.app/install', {redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(15000)});
  if (response.status !== 200) throw new Error('lvz.app answered ' + response.status + '.');
  return deploymentId(await response.text());
}

/** @param {any} answer @param {string} liveId */
export function stagedBuild(answer, liveId) {
  const build = answer?.deployment ?? answer;
  const url = 'https://' + String(build?.url ?? '').replace(/^https:\/\//, '').replace(/\/$/, '');
  if (!DEPLOYMENT.test(build?.id ?? '') || !/^https:\/\/lvzion-official-[a-z0-9-]+\.vercel\.app$/.test(url))
    throw new Error('Vercel did not name the new build.');
  if (build.readyState !== 'READY') throw new Error('The build is not ready.');
  if (build.target !== 'production') throw new Error('This is not a production build.');
  if (build.id === liveId) throw new Error('The new build is already live.');
  return {id: build.id, url};
}

/** @param {any} ledger */
export function pendingChanges(ledger) {
  const all = ledger.unapplied_repository_migrations, held = all.filter(entry => entry.status === 'held');
  const names = entries => entries.map(entry => '- `' + entry.source.split('/').pop() + '` (' + entry.status + ')').join('\n');
  return '### Database changes this commit still needs\n\n' + (names(all.filter(entry => entry.status !== 'held')) || 'None.') + '\n'
    + (held.length ? '\n### Held, do not apply\n\n' + names(held) + '\n' : '');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [step, first, second] = process.argv.slice(2);
  try {
    if (step === 'pending') console.log(pendingChanges(JSON.parse(readFileSync('docs/HOSTED-MIGRATION-LEDGER.json', 'utf8'))));
    else if (step === 'live') console.log(await liveDeployment());
    else if (step === 'unmoved' && DEPLOYMENT.test(first ?? '')) {
      if (await liveDeployment() !== first) throw new Error('lvz.app now serves a different deployment. Check it before anything else.');
      console.log('lvz.app still serves `' + first + '`.\n');
    } else if (step === 'staged' && first && DEPLOYMENT.test(second ?? '')) console.log(stagedBuild(JSON.parse(readFileSync(first, 'utf8')), second).url);
    else throw new Error('Use pending, live, unmoved <id>, or staged <file> <id>.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
