import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import {test, type TestContext} from 'node:test';
import {changedFiles, plan} from '../scripts/focused-checks.mjs';

function fixture(t: TestContext, files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'lvz-focused-checks-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  for (const [file, content] of Object.entries(files)) {
    const target = join(root, file);
    mkdirSync(dirname(target), {recursive: true});
    writeFileSync(target, content);
  }
  return root;
}

// Module moves preserve filenames. Require exactly one match in the selected paths.
function requireSelected(paths: string[], filename: string, source: string) {
  const matches = paths.filter(path => basename(path) === filename);
  assert.equal(matches.length, 1, `${source}: expected one ${filename}, found ${JSON.stringify(matches)}`);
}

test('ledger and SQL changes run both migration checks plus any affected module checks', () => {
  const migrationChecks = ['tests/hosted-migration-ledger.test.ts', 'tests/migration-versions.test.ts'];
  assert.deepEqual(plan(['docs/HOSTED-MIGRATION-LEDGER.json']).unit.filter(
    file => file.includes('migration')), migrationChecks);
  const sql = plan(['supabase/migrations/20261219090500_preaching_counts.sql']);
  for (const file of [...migrationChecks, 'tests/preaching-database.test.ts', 'tests/group-merge-database.test.ts']) {
    requireSelected(sql.unit, basename(file), 'Preaching migration');
  }
  assert.ok(sql.specs.includes('tests/browser/preaching.spec.ts'));
});

test('nested tests run by exact path, module folder, legacy basename, and source reference', t => {
  const root = fixture(t, {
    'tests/preaching.test.ts': '',
    'tests/preaching/contracts/commands.test.ts': '',
    'tests/browser/preaching/screens/plans.spec.ts': '',
    'tests/browser/preaching/route-shots.spec.ts': '',
    'tests/browser/contacts/screens/plans.spec.ts': '',
    'tests/browser/contacts/contacts-existing.spec.ts': '',
    'tests/shared/references.test.ts': "read('lib/preaching/contract.ts');",
    'tests/frame-browser/nested/frame.spec.ts': '',
    'tests/wm-browser/nested/prayer.spec.ts': '',
  });
  const source = plan(['lib/preaching/contract.ts'], root);
  assert.deepEqual(source.unit, [
    'tests/preaching.test.ts', 'tests/preaching/contracts/commands.test.ts', 'tests/shared/references.test.ts',
  ]);
  assert.deepEqual(source.specs, ['tests/browser/preaching/screens/plans.spec.ts']);
  assert.deepEqual(plan(['tests/preaching/fixtures/removed.ts'], root).specs, source.specs);
  assert.deepEqual(plan(['tests/shared/references.test.ts'], root).unit, ['tests/shared/references.test.ts']);
  assert.deepEqual(plan(['tests/browser/contacts/screens/plans.spec.ts'], root).specs, [
    'tests/browser/contacts/contacts-existing.spec.ts', 'tests/browser/contacts/screens/plans.spec.ts',
  ]);
  assert.deepEqual(plan(['tests/frame-browser/nested/frame.spec.ts', 'tests/wm-browser/nested/prayer.spec.ts'], root).extra,
    ['browser:frame', 'browser:morning-prayer', 'races:morning-prayer']);
});

test('shared code selects consumer tests without relying on a source path in the test', () => {
  const cases = [
    {source: 'lib/las-vegas-time.ts', unit: ['morning-prayer-time', 'my-week', 'display-live-contract'], specs: ['study-room-current-time']},
    {source: 'lib/worship-duty/service-time.ts', unit: ['group-services-calendar-database', 'talk-departments-database'], specs: ['display-finish']},
    {source: 'lib/public-kit/server.ts', unit: ['announcements-database', 'mothers-love-database', 'signup'], specs: ['concert-registration', 'mothers-love-tv']},
    {source: 'instrumentation-client.ts', unit: ['signup'], specs: ['signup-resend', 'mothers-love-tv']},
    {source: 'next.config.ts', unit: ['signup'], specs: ['mothers-love-tv']},
    {source: 'lib/worship-duty/cover-handler.ts', unit: ['my-week-database', 'talk-departments-database'], specs: ['my-week']},
  ];
  for (const {source, unit, specs} of cases) {
    const result = plan([source]);
    for (const name of unit) requireSelected(result.unit, `${name}.test.ts`, source);
    for (const name of specs) assert.ok(result.specs.includes(`tests/browser/${name}.spec.ts`), `${source}: ${name}`);
    assert.ok(!result.unit.some(file => basename(file) === 'backup-log.test.ts'), source);
  }
});

test('docs-only PRs skip code checks and check configuration selects the planner test', () => {
  assert.deepEqual(plan(['docs/README.md']), {
    build: false, areas: [], unit: [], specs: [], extra: [], skipped: 1,
  });
  assert.ok(plan(['tests/display/display-live-contract.test.ts']).unit.includes('tests/focused-checks.test.ts'));
  assert.ok(plan(['.github/workflows/check.yml']).unit.includes('tests/focused-checks.test.ts'));
});

test('Talk Activity runs its gated views and checks Home in both modes', () => {
  const spec = 'tests/browser/home-talk-activity.spec.ts';
  for (const file of [spec, 'app/members/page.tsx', 'components/talk/home-activity.tsx', 'lib/announcements/activity.ts']) {
    const p = plan([file]);
    assert.ok(p.specs.includes(spec), file);
    assert.ok(p.extra.includes('browser:home-talk'), file);
  }
  for (const file of ['scripts/test-talk-activity-browser.mjs', 'app/api/talk/activity/view/route.ts',
    'tests/talk-activity-browser/member-fixture.ts', 'components/talk/use-activity.ts']) {
    assert.ok(plan([file]).extra.includes('browser:activity'), file);
  }
  const other = plan(['tests/qr/qr-session.test.ts']);
  assert.ok(!other.extra.includes('browser:activity') && !other.extra.includes('browser:home-talk'));
});

test('Talk privacy checks follow Settings and Saved without requiring a change to the harness', () => {
  for (const file of ['app/talk/settings/page.tsx', 'app/talk/saved/page.tsx',
    'app/api/talk/settings/route.ts', 'app/api/talk/saved/route.ts',
    'components/talk/settings.tsx', 'components/talk/saved.tsx', 'components/talk/use-talk-refresh.ts',
    'lib/talk/settings.ts', 'lib/server/talk-v2.ts', 'supabase/migrations/20261221080000_talk_alert_preferences.sql']) {
    const result = plan([file]);
    assert.ok(result.extra.includes('browser:activity'), file);
    assert.ok(!result.extra.includes('browser:home-talk'), file);
  }
  assert.ok(!plan(['components/talk/composer.tsx']).extra.includes('browser:activity'));
});

test('git changes preserve paths from both sides of a rename and a deletion', t => {
  const root = fixture(t, {'tests/old module/case.test.ts': '', 'tests/deleted.test.ts': ''});
  const git = (...args: string[]) => execFileSync('git', [
    '-c', 'user.name=Fictional Author', '-c', 'user.email=author@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args,
  ], {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
  git('init', '--template=');
  git('add', '.');
  git('commit', '-m', 'Fixture baseline');
  const base = git('rev-parse', 'HEAD').trim();
  git('mv', 'tests/old module/case.test.ts', 'tests/renamed.test.ts');
  git('rm', 'tests/deleted.test.ts');
  git('commit', '-m', 'Fixture changes');
  assert.deepEqual(changedFiles(base, root).sort(), [
    'tests/deleted.test.ts', 'tests/old module/case.test.ts', 'tests/renamed.test.ts',
  ]);
});
