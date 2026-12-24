import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {liveDeployment, pendingChanges, stagedBuild} from '../../scripts/release-staged.mjs';

const workflow = readFileSync('.github/workflows/release-staged.yml', 'utf8');
const build = {id: 'dpl_New1', url: 'https://lvzion-official-abc123-lvzion.vercel.app', readyState: 'READY', target: 'production'};

test('the workflow builds without going live and never promotes', () => {
  assert.match(workflow, /vercel deploy --prod --skip-domain /);
  assert.equal(workflow.match(/vercel deploy/g)?.length, 1);
  assert.doesNotMatch(workflow, /vercel (?:promote|alias|rollback|redeploy)|secrets\./);
  assert.match(workflow, /on:\n {2}workflow_dispatch:/);
  assert.match(workflow, /github\.ref == 'refs\/heads\/main'/);
});

test('only a ready production build that is not live is accepted', () => {
  assert.deepEqual(stagedBuild({deployment: build}, 'dpl_Live'), {id: build.id, url: build.url});
  assert.deepEqual(stagedBuild(build, 'dpl_Live'), {id: build.id, url: build.url});
  for (const bad of [{...build, readyState: 'ERROR'}, {...build, target: null}, {...build, url: 'https://lvz.app'}, {}])
    assert.throws(() => stagedBuild(bad, 'dpl_Live'));
  assert.throws(() => stagedBuild(build, build.id), /already live/);
});

test('the live deployment is read from the page and a page without one is refused', async () => {
  assert.equal(await liveDeployment(() => new Response('<html lang="en" data-dpl-id="dpl_Live">')), 'dpl_Live');
  await assert.rejects(liveDeployment(() => new Response('<html>')), /does not name/);
  await assert.rejects(liveDeployment(() => new Response(null, {status: 403})), /403/);
});

test('waiting database changes are listed from the ledger', () => {
  assert.match(pendingChanges(JSON.parse(readFileSync('docs/HOSTED-MIGRATION-LEDGER.json', 'utf8'))), /^### Database changes/);
  assert.match(pendingChanges({unapplied_repository_migrations: [{source: 'supabase/migrations/1_a.sql', status: 'not applied'}]}), /`1_a\.sql` \(not applied\)/);
  const held = pendingChanges({unapplied_repository_migrations: [{source: 'supabase/migrations/2_b.sql', status: 'held'}]});
  assert.match(held, /still needs\n\nNone\.\n\n### Held, do not apply\n\n- `2_b\.sql`/);
});
