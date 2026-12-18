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
import {readdirSync, existsSync, readFileSync} from 'node:fs';

const args = process.argv.slice(2);
const flag = name => args.includes(name);
const value = name => {const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined;};

// Areas: a changed file whose path matches `src` selects that area's tests. Test files are matched by
// name with `tests`. `extra` lists the module harnesses that only that area needs.
export const AREAS = [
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
  {key: 'mothers-love', src: /mothers[-_]?love|public[-_]kit/i, tests: /^mothers-love/},
  {key: 'display', src: /display/i, tests: /^display/},
  {key: 'group-goals', src: /group[-_]goals/i, tests: /^(group-goals|group-merge|group-contacts|group-services|gospel)/},
  {key: 'group-merge', src: /group[-_](merge|contacts|services|all[-_]day)/i, tests: /^(group-merge|group-contacts|group-services|group-goals|group-hub|gospel|preaching)/},
  {key: 'group-hub', src: /group[-_]hub|our[-_]group/i, tests: /^(group-hub|group-services)/},
  {key: 'talk', src: /(^|\/)talk[-_/.]|talk-engine/i, tests: /^(talk|group-goals)/},
  {key: 'guidance-teachers', src: /guidance|teachers/i, tests: /^guidance-teachers/},
  {key: 'my-week', src: /my[-_]week/i, tests: /^my-week/},
  {key: 'notifications', src: /notification|calendar[-_]link|all[-_]day|lib\/calendar\/|lib\/home\/|needs[-_]you|server\/push|public\/sw\.js|app\/settings\//i,
    tests: /^(notifications|offline-policy|member-experience)/, extra: ['browser:frame']},
  {key: 'home-cards', src: /home-cards|components\/home\/card|lib\/home\/cards|app\/settings\/home\/|components\/member-home\.tsx|components\/mothers-love\/home-card\.tsx/i, tests: /^home-cards/},
  {key: 'module-switches', src: /module[-_]switch|app\/settings\/apps/i, tests: /^module-switches/, extra: ['browser:frame']},
  {key: 'assistant', src: /assistant/i, tests: /^(assistant|duty-assistant|worship-assistant)/},
  {key: 'members', src: /organization|onboarding|signup|sign[-_]in|enrollment|placement|member|roster|session/i,
    tests: /^(organization|onboarding|signup|sign-in-return|session-refresh|open-access-group-placement|member|enrollment|roster|readiness)/,
},
  {key: 'frame', src: /app[-_]frame|frame[-_]drawer|lib\/frame\/|assistant\/host|picker|ui[-_]kit|lvz-(tokens|ui)\.css|appearance|design/i,
    tests: /^(app-frame|frame-registry|appearance|design-tokens|design-contract)/, extra: ['browser:frame']},
];

// Always run: quick checks that guard the whole app's runtime contract.
const SMOKE_UNIT = ['contracts.test.ts', 'production.test.ts', 'app-runtime.test.ts', 'fresh-start.test.ts'];
// Files that can't change what the app does. Only by type: docs/ also holds executable files
// (for example the concert Google Apps Script receiver), and those must still select their tests.
const NO_CODE = /(\.(md|txt|png|jpe?g|gif|webp|svg|pdf|mov|mp4)$|^LICENSE$|^\.gitignore$|^\.vscode\/)/i;

const HARNESS = {
  'browser:frame': ['node', ['scripts/test-app-frame-browser.mjs']],
  'browser:morning-prayer': ['npm', ['run', 'test:morning-prayer:browser']],
  'races:morning-prayer': ['node', ['scripts/test-morning-prayer-races.mjs']],
  'races:study-rooms': ['node', ['scripts/study-rooms/test-races.mjs']],
};

const list = dir => existsSync(dir) ? readdirSync(dir) : [];

export function plan(files) {
  const unitFiles = list('tests').filter(f => f.endsWith('.test.ts'));
  const specFiles = list('tests/browser').filter(f => f.endsWith('.spec.ts'));
  const code = files.filter(f => !NO_CODE.test(f));
  const unit = new Set(), specs = new Set(), extra = new Set(), areas = new Set();
  for (const file of code) {
    const name = file.split('/').pop();
    // A changed test runs itself.
    if (/^tests\/[^/]+\.test\.ts$/.test(file) && unitFiles.includes(name)) unit.add(name);
    if (/^tests\/browser\/[^/]+\.spec\.ts$/.test(file) && specFiles.includes(name)) specs.add(name);
    if (file.startsWith('tests/frame-browser/') || file.startsWith('tests/design-sweep/')) extra.add('browser:frame');
    if (file.startsWith('tests/wm-browser/')) extra.add('browser:morning-prayer');
    for (const area of AREAS) if (area.src.test(file)) areas.add(area.key);
  }
  // A test that names a changed file by path (for example proxy.ts or public/sw.js) runs too.
  const read = path => {try {return readFileSync(path, 'utf8');} catch {return '';}};
  const sources = [...unitFiles.map(f => ['unit', f, read(`tests/${f}`)]), ...specFiles.map(f => ['spec', f, read(`tests/browser/${f}`)])];
  for (const file of code.filter(f => !f.startsWith('tests/'))) {
    const needles = [file, file.replace(/\.[^./]+$/, ''), file.replace(/^public\//, '')].filter(n => n.length >= 5);
    for (const [kind, name, text] of sources) if (needles.some(n => text.includes(n))) (kind === 'unit' ? unit : specs).add(name);
  }
  for (const area of AREAS.filter(a => areas.has(a.key))) {
    unitFiles.filter(f => area.tests.test(f)).forEach(f => unit.add(f));
    specFiles.filter(f => area.tests.test(f)).forEach(f => specs.add(f));
    (area.extra || []).forEach(x => extra.add(x));
  }
  if (code.length) SMOKE_UNIT.filter(f => unitFiles.includes(f)).forEach(f => unit.add(f));
  // Route shots are the full-suite visual sweep; keep them out of pull requests.
  specs.delete('route-shots.spec.ts');
  return {
    build: code.length > 0,
    areas: [...areas].sort(),
    unit: [...unit].sort(),
    specs: [...specs].sort(),
    extra: Object.keys(HARNESS).filter(k => extra.has(k)),
    skipped: files.length - code.length,
  };
}

function changedFiles(base) {
  const out = execFileSync('git', ['diff', '--name-only', '--diff-filter=ACMRD', `${base}...HEAD`], {encoding: 'utf8'});
  return out.split('\n').map(s => s.trim()).filter(Boolean);
}

function run(cmd, argv, extraEnv = {}) {
  console.log(`\n$ ${cmd} ${argv.join(' ')}`);
  const r = spawnSync(cmd, argv, {stdio: 'inherit', env: {...process.env, ...extraEnv}});
  if (r.status !== 0) {console.error(`Failed: ${cmd} ${argv.join(' ')}`); process.exit(r.status || 1);}
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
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
    if (p.unit.length) run('node', ['--experimental-strip-types', '--test', ...p.unit.map(f => `tests/${f}`)]);
    const needsBrowser = p.specs.length || p.extra.some(x => x.startsWith('browser:'));
    if (needsBrowser && process.env.GITHUB_ACTIONS) run('npx', ['playwright', 'install', '--with-deps', 'chromium']);
    if (p.specs.length) run('npx', ['playwright', 'test', '--workers=2', ...p.specs.map(f => `tests/browser/${f}`)]);
    const pgEnv = {};
    if (p.extra.some(x => x.startsWith('races:')) && !process.env.LVZ_POSTGRES_BIN) {
      try {pgEnv.LVZ_POSTGRES_BIN = execFileSync('pg_config', ['--bindir'], {encoding: 'utf8'}).trim();} catch {}
    }
    for (const key of p.extra) run(HARNESS[key][0], HARNESS[key][1], pgEnv);
    console.log('\nFocused checks passed.');
  }
}
