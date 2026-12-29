// Focused pull request checks (Anthony's standing rule, 2026-10-17; plan decision ss-d04, 2026-12-17).
// A pull request runs the type check and production build, plus only the tests tied to the files it
// changes. `npm run test:db` (every migration plus every permission assertion) is part of the full
// suite, so a migration change runs its areas' *-database tests instead. Full suites never start from a pull request: they run from the "Full suite (approved run)"
// workflow, started by hand with full_suite_approved ticked for that one run.
//
// Usage:
//   node scripts/focused-checks.mjs --base origin/main        print the plan only
//   node scripts/focused-checks.mjs --base origin/main --run  print the plan and run it
//   node scripts/focused-checks.mjs --files a.ts,b.ts         plan for a given file list (self-check)
import {execFileSync, spawnSync} from 'node:child_process';
import {readdirSync, readFileSync} from 'node:fs';
import {join, posix, relative, sep} from 'node:path';
import {pathToFileURL} from 'node:url';

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const value = name => {const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined;};

// Areas: a changed file whose path matches `src` selects that area's tests. Test files are matched by
// name with `tests` or by a directory matching the area key. `extra` lists the module harnesses.
export const AREAS = [
  {key: 'backup', src: /^(?:scripts\/backup\/|\.github\/workflows\/backup-nightly\.yml$)/, tests: /^backup-/},
  {key: 'study-rooms', src: /study[-_]?room|study[-_]group|study[-_]settings|study[-_]owner|lobby/i, tests: /^study-/,
    extra: ['races:study-rooms']},
  {key: 'worship-duty', src: /worship|duty[-_]assistant|song/i, tests: /^(worship|duty-assistant)/},
  {key: 'morning-prayer', src: /morning[-_]?prayer|work[-_]mission|wm[-_]/i, tests: /^morning-prayer/,
    extra: ['browser:morning-prayer', 'races:morning-prayer']},
  {key: 'gospel-planning', src: /gospel/i, tests: /^(gospel|group-merge)/},
  {key: 'preaching', src: /preach/i, tests: /^preaching/},
  {key: 'concert', src: /concert|outreach|rsvp|qr/i, tests: /^(concert|qr-session)/},
  {key: 'contacts', src: /contacts/i, tests: /^(contacts|group-contacts)/, extra: ['browser:frame']},
  {key: 'announcements', src: /announcement/i, tests: /^announcements/, extra: ['browser:frame']},
  {key: 'mothers-love', src: /mothers[-_]?love|public[-_]kit|components\/keep-place\./i, tests: /^mothers-love/},
  {key: 'display', src: /display/i, tests: /^display/},
  {key: 'media-team', src: /media[-_]team/i, tests: /^media-(?:team|production-guide)/},
  {key: 'platform-cron-receipts',
    src: /cron[-_](?:receipts?|outcomes)|(?:private|platform)[-_]job[-_]receipts|^app\/api\/(?:talk\/maintenance|concert\/outreach)\/|^lib\/concert\/outreach\.ts$|^supabase\/migrations\/\d{14}_talk_reports\.sql$/i,
    tests: /^(?:platform-cron-receipts|private-job-receipts)/},
  {key: 'group-goals', src: /group[-_]goals/i, tests: /^(group-goals|group-merge|group-contacts|group-services|gospel)/},
  {key: 'group-merge', src: /group[-_](merge|contacts|services|all[-_]day)/i, tests: /^(group-merge|group-contacts|group-services|group-goals|group-hub|gospel|preaching)/},
  {key: 'group-hub', src: /group[-_]hub|our[-_]group/i, tests: /^(group-hub|group-services)/},
  {key: 'group-prayer',
    src: /(?:^|[/_-])(?:group[-_]prayers?|daily[-_]prayers?|prayer[-_](?:counts|replies))(?:$|[./_-])|^(?:app\/api\/group-goals\/prayers\/|lib\/group-goals\/prayer\.)/i,
    tests: /^(?:group-(?:goals|hub|prayer)|our-group-prayer|daily-prayer|prayer-counts|talk-prayer-replies)/,
    folders: ['group/prayer-counts', 'group/prayer-replies']},
  {key: 'talk', src: /(?:^|\/)talk[-_/.]|talk-engine|^supabase\/migrations\/\d{14}_talk_/i, tests: /^(talk|group-goals)/},
  {key: 'guidance-teachers', src: /guidance|teachers/i, tests: /^guidance-teachers/},
  {key: 'my-week', src: /my[-_]week/i, tests: /^my-week/},
  {key: 'notifications', src: /notification|calendar[-_]link|all[-_]day|lib\/calendar\/|lib\/home\/|needs[-_]you|server\/push|public\/sw\.js|app\/settings\//i,
    tests: /^(notifications|offline-policy|member-experience)/, extra: ['browser:frame']},
  {key: 'home-cards', src: /home-cards|components\/home\/card|lib\/home\/cards|app\/settings\/home\/|components\/member-home\.tsx|components\/mothers-love\/home-card\.tsx/i, tests: /^home-cards/},
  {key: 'module-switches', src: /module[-_]switch|app\/settings\/apps/i, tests: /^module-switches/, extra: ['browser:frame']},
  {key: 'assistant', src: /assistant/i, tests: /^(assistant|duty-assistant|worship-assistant)/},
  {key: 'members', src: /organization|onboarding|signup|sign[-_]in|signed[-_]in|enrollment|placement|member|roster|session/i,
    tests: /^(organization|onboarding|signup|members-not-signed-in|sign-in-return|suggested-match|session-refresh|open-access-group-placement|member|enrollment|roster|readiness)/,
},
  {key: 'search', src: /app[-_]search|app\/api\/search\/|frame-drawer/i, tests: /^app-search/},
  {key: 'frame', src: /app[-_]frame|frame[-_]drawer|lib\/frame\/|assistant\/host|picker|ui[-_]kit|lvz-(tokens|ui)\.css|appearance|design/i,
    tests: /^(app-frame|frame-registry|appearance|design-tokens|design-contract)/, extra: ['browser:frame']},
];

// Always run: quick checks that guard the whole app's runtime contract.
const UNIT_TEST = /\.test\.(?:ts|mjs)$/;
const SMOKE_UNIT = /^(contracts|production|app-runtime|fresh-start)\.test\.ts$/;
const MIGRATION_RECORD = /^(docs\/HOSTED-MIGRATION-LEDGER\.json|supabase\/migrations\/.+\.sql)$/;
// read-cost-database is the speed guard: every database change is measured for per-row permission work.
const MIGRATION_TESTS = /^(hosted-migration-ledger|migration-versions|read-cost-database)\.test\.ts$/;
const PLANNER_FILES = new Set(['scripts/focused-checks.mjs', 'package.json', '.github/workflows/check.yml']);

// Shared implementations can affect consumers whose tests never name the shared file.
const SHARED_CONSUMERS = [
  {
    source: /^lib\/las-vegas-time\.ts$/,
    tests: /^(my-week|worship-contract-catalog|morning-prayer-time|study-room-current-time|study-room-helpers|group-goals|display-live-contract|concert-after-event|concert-outreach)\./,
  },
  {
    source: /^(supabase\/migrations\/\d{14}_worship_(?:catalog_services|board)\.sql|lib\/worship-duty\/service-time\.ts)$/,
    tests: /^(worship-catalog-services-database|worship-board-database|group-services-calendar-database|display-finish(?:-database)?|talk-departments-database|my-week)\./,
  },
  {
    source: /^(lib\/(?:public-kit\/|server\/bot-protection\.ts$)|instrumentation-client\.ts$|next\.config\.ts$)/,
    tests: /^(mothers-love(?:-tv|-database)?|announcements(?:-database)?|signup|session-refresh|concert(?:-registration)?)\./,
    extra: ['browser:frame'],
  },
  {
    source: /^lib\/worship-duty\/cover-(?:contract|handler)\.ts$/,
    tests: /^(my-week(?:-database)?|worship-board(?:-http|-database)?|talk-departments-database)\./,
  },
  {
    source: /^supabase\/migrations\/\d{14}_preaching_(?:module|places|counts)\.sql$/,
    tests: /^group-merge-database\./,
  },
];
// Files that can't change what the app does. Only by type: docs/ also holds executable files
// (for example the concert Google Apps Script receiver), and those must still select their tests.
const NO_CODE = /(\.(md|txt|png|jpe?g|gif|webp|svg|pdf|mov|mp4)$|^LICENSE$|^\.gitignore$|^\.vscode\/)/i;

const HOME_V1_BROWSER_SPEC = 'tests/browser/home-manage-v1.spec.ts';
const HOME_V1_BROWSER_SOURCE = /^(?:app\/(?:members|settings\/(?:home|calendar|notifications))\/|components\/(?:member-(?:area|home|workspace|manage-overview)|members\.css|my-week|home\/|app-frame|app-switcher|frame-drawer|assistant\/(?:host|sheet))|lib\/(?:home\/|my-week\/|frame\/|use-member-workspace\.ts)|tests\/browser\/my-week-fixture\.ts)/;

const ACTIVITY_SPEC = 'tests/browser/home-talk-activity.spec.ts';
const TALK_PRIVACY_SOURCE = /^(?:app\/(?:api\/)?talk\/(?:settings|saved)\/|components\/talk\/(?:settings|saved|use-talk-refresh)\.|lib\/(?:server\/talk-v2|talk\/settings)\.|supabase\/migrations\/\d+_talk_(?:alert_preferences|preferences|saved)\.sql$)/;
const ACTIVITY_SOURCE = /^(?:app\/(?:api\/)?talk\/activity\/|components\/talk\/(?:home-activity|activity|use-activity)\.|lib\/(?:talk|announcements)\/activity|tests\/talk-activity-browser\/|scripts\/test-talk-activity-browser\.mjs$)/;
const REPORT_SPEC = 'tests/browser/home-talk-report-need.spec.ts';
const REPORT_SOURCE = /^(?:app\/(?:api\/)?talk\/reports\/|components\/talk\/report|lib\/(?:server\/talk-moderation|talk\/moderation)\.|tests\/talk-review-browser\/|supabase\/migrations\/\d+_talk_reports\.sql$)/;
const HARNESS = {
  'browser:talk-review': ['node', ['tests/talk-review-browser/run.mjs']],
  'browser:reports-home': ['npx', ['playwright', 'test', '--workers=2', REPORT_SPEC], {LVZ_TALK_MODERATION_ENABLED:'true'}],
  'browser:reports-home-v1': ['npx', ['playwright', 'test', '--workers=2', REPORT_SPEC], {LVZ_TALK_MODERATION_ENABLED:'true', LVZ_HOME_V1_BROWSER:'true'}],
  'browser:activity': ['node', ['scripts/test-talk-activity-browser.mjs']],
  'browser:home-talk': ['npx', ['playwright', 'test', '--workers=2', ACTIVITY_SPEC], {LVZ_HOME_V1_BROWSER: 'true', LVZ_TALK_V2_ENABLED: 'true'}],
  'browser:home-v1': ['npx', ['playwright', 'test', '--workers=2', HOME_V1_BROWSER_SPEC], {LVZ_HOME_V1_BROWSER: 'true'}],
  'browser:frame': ['node', ['scripts/test-app-frame-browser.mjs']],
  'browser:morning-prayer': ['npm', ['run', 'test:morning-prayer:browser']],
  'races:morning-prayer': ['node', ['scripts/test-morning-prayer-races.mjs']],
  'races:study-rooms': ['node', ['scripts/study-rooms/test-races.mjs']],
};

function discoverTests(root) {
  return readdirSync(join(root, 'tests'), {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile())
    .map(entry => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'));
}

const TEST_ROOTS = ['tests', 'tests/browser', 'tests/fixtures', 'tests/examples', 'tests/browser/fixtures', 'tests/browser/examples'];

function inAreaFolder(file, area) {
  const folders = [area.key, ...(area.folders ?? [])];
  return TEST_ROOTS.some(root => folders.some(folder => file.startsWith(`${root}/${folder}/`)));
}

// Test inputs can matter even when their extension is documentation or media.
const testInput = file => file.startsWith('tests/') && /\/(?:fixtures|examples)\//.test(file);

export function plan(files, root = process.cwd()) {
  const discovered = discoverTests(root);
  const unitFiles = discovered.filter(file => UNIT_TEST.test(file));
  const specFiles = discovered.filter(file =>
    file.startsWith('tests/browser/') && file.endsWith('.spec.ts') &&
    posix.basename(file) !== 'route-shots.spec.ts');
  const code = files.filter(file => !NO_CODE.test(file) || testInput(file));
  const unit = new Set(), specs = new Set(), extra = new Set(), areas = new Set();
  const sources = code.filter(file => !file.startsWith('tests/'));
  const inputs = code.filter(testInput);
  const references = [...sources, ...inputs].flatMap(file => [
    file, file.replace(/\.[^./]+$/, ''), file.replace(/^public\//, ''),
  ]).filter(reference => reference.length >= 5);

  for (const file of code) {
    const harnessChange = file === 'scripts/focused-checks.mjs' || file === 'playwright.config.ts';
    if (REPORT_SOURCE.test(file) || file === REPORT_SPEC) {
      extra.add('browser:talk-review');
      if (specFiles.includes(REPORT_SPEC)) {
        specs.add(REPORT_SPEC);
        extra.add('browser:reports-home');
        extra.add('browser:reports-home-v1');
      }
    }
    if (ACTIVITY_SOURCE.test(file) || TALK_PRIVACY_SOURCE.test(file) || harnessChange) extra.add('browser:activity');
    if (file === ACTIVITY_SPEC || ACTIVITY_SOURCE.test(file) || HOME_V1_BROWSER_SOURCE.test(file) || harnessChange) {
      if (specFiles.includes(ACTIVITY_SPEC)) {
        specs.add(ACTIVITY_SPEC); // Existing member navigation with both flags off.
        extra.add('browser:home-talk');
      }
    }
    if (file === HOME_V1_BROWSER_SPEC || HOME_V1_BROWSER_SOURCE.test(file)) extra.add('browser:home-v1');
    if (file.startsWith('tests/frame-browser/') || file.startsWith('tests/design-sweep/')) extra.add('browser:frame');
    if (file.startsWith('tests/wm-browser/')) extra.add('browser:morning-prayer');
    for (const area of AREAS) {
      if (area.src.test(file) || inAreaFolder(file, area)) areas.add(area.key);
    }
  }

  const selectedAreas = AREAS.filter(area => areas.has(area.key));
  const shared = SHARED_CONSUMERS.filter(consumer => sources.some(file => consumer.source.test(file)));
  const checkMigrations = sources.some(file => MIGRATION_RECORD.test(file));
  const checkPlanner = code.some(file => PLANNER_FILES.has(file) || (file.startsWith('tests/') && UNIT_TEST.test(file)));
  // A test that names a changed source or fixture path runs too.
  function selects(file) {
    const name = posix.basename(file);
    if (code.includes(file) ||
        selectedAreas.some(area => area.tests.test(name) || inAreaFolder(file, area)) ||
        shared.some(consumer => consumer.tests.test(name))) return true;
    if (!references.length) return false;
    const text = readFileSync(join(root, file), 'utf8');
    return references.some(reference => text.includes(reference)) || inputs.some(input => {
      const fromTest = posix.relative(posix.dirname(file), input);
      const importPath = fromTest.startsWith('.') ? fromTest : './' + fromTest;
      return text.includes(importPath);
    });
  }
  for (const file of unitFiles) {
    const name = posix.basename(file);
    if ((code.length && SMOKE_UNIT.test(name)) ||
        (checkMigrations && MIGRATION_TESTS.test(name)) ||
        (checkPlanner && name === 'focused-checks.test.ts') ||
        selects(file)) unit.add(file);
  }
  for (const file of specFiles) {
    if (file !== HOME_V1_BROWSER_SPEC && selects(file)) specs.add(file);
  }
  for (const selection of [...selectedAreas, ...shared]) {
    for (const harness of selection.extra ?? []) extra.add(harness);
  }

  return {
    build: code.length > 0,
    areas: [...areas].sort(),
    unit: [...unit].sort(),
    specs: [...specs].sort(),
    extra: Object.keys(HARNESS).filter(key => extra.has(key)),
    skipped: files.length - code.length,
  };
}

export function changedFiles(base, cwd = process.cwd()) {
  // Treat a rename as deletion plus addition so both paths can select their consumers.
  const out = execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', `${base}...HEAD`], {cwd, encoding: 'utf8'});
  return out.split('\0').filter(Boolean);
}

function run(cmd, argv, extraEnv = {}) {
  console.log(`\n$ ${cmd} ${argv.join(' ')}`);
  const r = spawnSync(cmd, argv, {stdio: 'inherit', env: {...process.env, ...extraEnv}});
  if (r.status !== 0) {console.error(`Failed: ${cmd} ${argv.join(' ')}`); process.exit(r.status || 1);}
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const files = value('--files') ? value('--files').split(',').filter(Boolean) : changedFiles(value('--base') || 'origin/main');
  const p = plan(files);
  console.log(`Changed files: ${files.length} (${p.skipped} docs only)`);
  console.log(`Areas: ${p.areas.join(', ') || 'none'}`);
  console.log(`Build: ${p.build ? 'yes' : 'no'}`);
  console.log(`Unit and database tests (${p.unit.length}): ${p.unit.join(' ') || 'none'}`);
  console.log(`Browser specs (${p.specs.length}): ${p.specs.join(' ') || 'none'}`);
  console.log(`Module harnesses: ${p.extra.join(', ') || 'none'}`);
  console.log('Full suites run only from the "Full suite (approved run)" workflow.');
  if (flag('--run')) {
    if (p.build) run('npm', ['run', 'build']);
    if (p.unit.length) run('node', ['--experimental-strip-types', '--test', ...p.unit]);
    const needsBrowser = p.specs.length || p.extra.some(x => x.startsWith('browser:'));
    if (needsBrowser && process.env.GITHUB_ACTIONS) run('npx', ['playwright', 'install', '--with-deps', 'chromium']);
    if (p.specs.length) run('npx', ['playwright', 'test', '--workers=2', ...p.specs]);
    const pgEnv = {};
    if (p.extra.some(x => x.startsWith('races:')) && !process.env.LVZ_POSTGRES_BIN) {
      try {pgEnv.LVZ_POSTGRES_BIN = execFileSync('pg_config', ['--bindir'], {encoding: 'utf8'}).trim();} catch {}
    }
    for (const key of p.extra) {
      const [command, args, env] = HARNESS[key];
      run(command, args, {...pgEnv, ...env});
    }
    console.log('\nFocused checks passed.');
  }
}
