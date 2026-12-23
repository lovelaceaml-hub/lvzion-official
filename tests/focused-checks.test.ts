import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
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

test('backup scripts and workflow select the backup tests, while inputs and direct changes stay scoped', t => {
  const log = 'tests/backup-log.test.ts';
  const snapshot = 'tests/backup-snapshot.test.mjs';
  const input = 'tests/fixtures/backup/catalog.txt';
  const shared = 'tests/fixtures/shared/backup-catalog.txt';
  const planner = 'tests/focused-checks.test.ts';
  const unrelated = 'tests/preaching.test.ts';
  const smoke = 'tests/contracts.test.ts';
  const root = fixture(t, {
    [log]: '',
    [snapshot]: "readFile(new URL('./fixtures/shared/backup-catalog.txt', import.meta.url))",
    [input]: 'fictional module catalog',
    [shared]: 'fictional shared catalog',
    [planner]: '',
    [unrelated]: '',
    [smoke]: '',
  });

  for (const path of [
    'scripts/backup/lvz-backup.mjs',
    'scripts/backup/storage-snapshot.mjs',
    '.github/workflows/backup-nightly.yml',
  ]) {
    const p = plan([path], root);
    assert.deepEqual(p.areas, ['backup'], path);
    assert.deepEqual(p.unit, [log, snapshot, smoke], path);
    assert.deepEqual(p.specs, [], path);
    assert.deepEqual(p.extra, [], path);
  }

  assert.deepEqual(plan([input], root).unit, [log, snapshot, smoke]);
  assert.deepEqual(plan([shared], root).unit, [snapshot, smoke]);
  assert.deepEqual(plan([snapshot], root).unit, [snapshot, smoke, planner]);
  assert.deepEqual(plan([log], root).unit, [log, smoke, planner]);
  assert.deepEqual(plan(['lib/preaching/contract.ts'], root).unit, [smoke, unrelated]);
});

test('the full unit command discovers both TypeScript and ES module tests recursively', t => {
  const {scripts} = JSON.parse(readFileSync('package.json', 'utf8')) as {scripts: {test: string}};
  const fakeTest = (name: string) => `import {test} from 'node:test'; test('${name}', () => {});`;
  const root = fixture(t, {
    'package.json': JSON.stringify({type: 'module', scripts: {test: scripts.test}}),
    'tests/root.test.ts': fakeTest('root TypeScript fixture'),
    'tests/module/nested.test.ts': fakeTest('nested TypeScript fixture'),
    'tests/backup/nested.test.mjs': fakeTest('nested ES module fixture'),
    'tests/backup/helper.mjs': "throw new Error('A helper is not a test');",
  });
  const env = {...process.env};
  delete env.NODE_TEST_CONTEXT;
  const output = execFileSync('npm', ['run', 'test', '--silent'], {cwd: root, encoding: 'utf8', env});
  for (const name of ['root TypeScript fixture', 'nested TypeScript fixture', 'nested ES module fixture']) {
    assert.ok(output.includes(name), name);
  }
});

test('ledger and SQL changes run both migration checks plus any affected module checks', () => {
  const migrationChecks = ['tests/hosted-migration-ledger.test.ts', 'tests/migration-versions.test.ts'];
  assert.deepEqual(plan(['docs/HOSTED-MIGRATION-LEDGER.json']).unit.filter(
    file => file.includes('migration')), migrationChecks);
  const sql = plan(['supabase/migrations/20261219090500_preaching_counts.sql']);
  for (const file of [...migrationChecks, 'tests/platform/read-cost-database.test.ts', 'tests/preaching-database.test.ts', 'tests/group-merge-database.test.ts']) {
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
    {source: 'instrumentation-client.ts', unit: ['signup'], specs: ['mothers-love-tv']},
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

test('wave changes select their own module tests and browser specs', t => {
  const root = fixture(t, {
    'tests/media-team-model.test.ts': '',
    'tests/media-team/database/access.test.ts': '',
    'tests/browser/media-team/workspace.spec.ts': '',
    'tests/platform-cron-receipts-database.test.ts': '',
    'tests/platform-cron-receipts/routes/outcomes.test.ts': '',
    'tests/browser/platform-cron-receipts/history.spec.ts': '',
    'tests/group/prayer-counts/database/visibility.test.ts': '',
    'tests/group/group-hub-prayer-counts-database.test.ts': '',
    'tests/group/group-goals-prayer-routes.test.ts': '',
    'tests/browser/group/prayer-counts/screens.spec.ts': '',
    'tests/talk/talk-prayer-replies-database.test.ts': '',
    'tests/browser/group-hub.spec.ts': '',
    'tests/talk/talk-reports-database.test.ts': '',
    'tests/browser/talk/moderation/report.spec.ts': '',
    'tests/browser/concert-registration.spec.ts': '',
    'tests/browser/preaching.spec.ts': '',
    'tests/morning-prayer/morning-prayer-database.test.ts': '',
    'tests/hosted-migration-ledger.test.ts': '',
    'tests/migration-versions.test.ts': '',
  });
  const mediaUnit = ['tests/media-team-model.test.ts', 'tests/media-team/database/access.test.ts'];
  const receiptUnit = ['tests/platform-cron-receipts-database.test.ts', 'tests/platform-cron-receipts/routes/outcomes.test.ts'];
  const migrationChecks = ['tests/hosted-migration-ledger.test.ts', 'tests/migration-versions.test.ts'];

  const cases = [
    {files: ['components/media-team/workspace.tsx', 'tests/fixtures/media-team/round-2/project.json',
      'tests/browser/examples/media-team/leader/notes.txt'], unit: mediaUnit, specs: ['tests/browser/media-team/workspace.spec.ts']},
    {files: ['supabase/migrations/20261218185000_media_team_hub.sql'], unit: [...mediaUnit, ...migrationChecks],
      specs: ['tests/browser/media-team/workspace.spec.ts']},
    {files: ['lib/cron-outcomes.ts', 'lib/server/cron-receipt.ts', 'tests/fixtures/platform-cron-receipts.sql'],
      unit: receiptUnit, specs: ['tests/browser/platform-cron-receipts/history.spec.ts']},
    {files: ['supabase/migrations/20261218180000_platform_cron_receipts.sql'], unit: [...receiptUnit, ...migrationChecks],
      specs: ['tests/browser/platform-cron-receipts/history.spec.ts']},
    {files: ['supabase/migrations/20261121222231_concert_invitation_important_notes.sql'], unit: migrationChecks,
      specs: ['tests/browser/concert-registration.spec.ts']},
    {files: ['supabase/migrations/20261222150000_group_hub_prayer_counts.sql',
      'supabase/migrations/20261222040000_our_group_daily_prayer_counts.sql'],
      unit: [...migrationChecks, 'tests/group/prayer-counts/database/visibility.test.ts',
        'tests/group/group-hub-prayer-counts-database.test.ts', 'tests/group/group-goals-prayer-routes.test.ts',
        'tests/talk/talk-prayer-replies-database.test.ts'],
      specs: ['tests/browser/group-hub.spec.ts', 'tests/browser/group/prayer-counts/screens.spec.ts']},
  ];
  for (const {files, unit, specs} of cases) {
    for (const file of files) {
      const result = plan([file], root);
      assert.deepEqual(result.unit, [...unit].sort(), file);
      assert.deepEqual(result.specs, [...specs].sort(), file);
      assert.deepEqual(result.extra, [], file);
    }
  }

  for (const file of ['app/api/group-goals/prayers/[id]/counts/route.ts',
    'app/api/group-goals/prayers/[id]/replies/route.ts', 'lib/group-goals/prayer.ts']) {
    const result = plan([file], root);
    assert.ok(result.unit.includes('tests/group/group-goals-prayer-routes.test.ts'), file);
    assert.ok(result.specs.includes('tests/browser/group-hub.spec.ts'), file);
    assert.ok(!result.specs.includes('tests/browser/preaching.spec.ts'), file);
  }

  const replies = plan(['supabase/migrations/20261221150000_talk_prayer_replies.sql'], root);
  assert.ok(replies.unit.includes('tests/talk/talk-prayer-replies-database.test.ts'));
  assert.ok(replies.specs.includes('tests/browser/group-hub.spec.ts'));
  assert.ok(replies.specs.includes('tests/browser/talk/moderation/report.spec.ts'));
  assert.ok(!replies.unit.some(file => file.startsWith('tests/morning-prayer/')));

  const reporting = plan(['supabase/migrations/20261222020000_talk_reports.sql'], root);
  assert.ok(reporting.unit.includes('tests/talk/talk-reports-database.test.ts'));
  assert.ok(reporting.unit.includes(receiptUnit[0]));
  assert.ok(reporting.specs.includes('tests/browser/talk/moderation/report.spec.ts'));
  assert.ok(!reporting.specs.includes('tests/browser/preaching.spec.ts'));

  for (const file of ['app/api/concert/outreach/route.ts', 'app/api/talk/maintenance/route.ts']) {
    assert.ok(plan([file], root).unit.includes(receiptUnit[0]), file);
  }
});

test('nested examples outside a module folder select only tests that reference them', t => {
  const example = 'tests/examples/shared-area/nested/story.txt';
  const root = fixture(t, {
    [example]: 'fictional',
    'tests/consumer/uses-story.test.ts': `read('${example}');`,
    'tests/browser/consumer/uses-story.spec.ts': "import story from '../../examples/shared-area/nested/story.txt';",
    'tests/browser/consumer/other.spec.ts': '',
  });
  const selected = plan([example], root);
  assert.deepEqual(selected.unit, ['tests/consumer/uses-story.test.ts']);
  assert.deepEqual(selected.specs, ['tests/browser/consumer/uses-story.spec.ts']);
});

test('Talk report changes cover the gated queue and both Home layouts', () => {
  const spec = 'tests/browser/home-talk-report-need.spec.ts';
  for (const file of [spec, 'components/talk/report-need.tsx', 'app/talk/reports/page.tsx',
    'app/api/talk/reports/count/route.ts', 'lib/server/talk-moderation.ts', 'lib/talk/moderation.ts',
    'tests/talk-review-browser/review.spec.ts', 'supabase/migrations/20261222020000_talk_reports.sql']) {
    const p = plan([file]);
    assert.ok(p.specs.includes(spec), file);
    for (const key of ['browser:talk-review', 'browser:reports-home', 'browser:reports-home-v1']) {
      assert.ok(p.extra.includes(key), file);
    }
  }
  assert.ok(!plan(['tests/qr/qr-session.test.ts']).extra.includes('browser:talk-review'));
});
