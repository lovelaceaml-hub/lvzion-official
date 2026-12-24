import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import test from 'node:test';
import config from '../../next.config.ts';
import {areaOf, closedWhy, nextPickUp} from '../../lib/studio/areas.ts';
import {readAssist, type AssistInput} from '../../lib/studio/assist.ts';
import {addChange, cssFor, readChange, readProposal, studioCode, type Change} from '../../lib/studio/changes.ts';
import {CORE_PAGES, WORKBENCH_PAGES} from '../../lib/studio/pages.ts';

const style: Change = {id: 'a1', kind: 'style', scope: 'one', selector: 'body > main > h1', what: 'Page title', prop: 'color', before: 'rgb(0, 0, 0)', after: '#112233', range: 'every', look: 'both'};
const pages = new Set(WORKBENCH_PAGES), fixed = (text: string) => text === 'Announcements';
const proposal = (changes: unknown[]) => ({page: '/members', note: '', changes, affects: ['/members', '/not-a-page']});

test('a change that could leave the style sheet or load something is refused', () => {
  assert.ok(readChange(style));
  for (const after of ['url(https://a.example/x)', 'url(//a.example/x)', 'red;}body{display:none', 'red}', 'image(x)', 'attr(title)', '"x"', '@import x', '', 'a\\26 b'])
    assert.equal(readChange({...style, after}), null, after);
  for (const selector of ['', 'h1{}', 'h1;a', 'h1/*', '</style>', 'a,b', '@media'])
    assert.equal(readChange({...style, selector}), null, selector);
  for (const prop of ['background-image', 'content', 'position', '--lvz-ink', 'constructor'])
    assert.equal(readChange({...style, prop}), null, prop);
  assert.equal(readChange({...style, kind: 'token', prop: '--other'}), null);
});
test('words that are not in the app’s own source are never kept', () => {
  const text = {...style, kind: 'text', prop: 'text', before: 'Announcements', after: 'News'};
  assert.ok(readProposal(proposal([text]), pages, fixed));
  assert.equal(readProposal(proposal([{...text, before: 'A Person'}]), pages, fixed), null);
  assert.equal(readProposal(proposal([{...style, what: 'Text “A Person”'}]), pages, fixed), null);
  assert.deepEqual(readProposal(proposal([style]), pages, fixed)?.affects, ['/members']);
  assert.equal(readProposal({...proposal([style]), page: '/api/x'}, pages, fixed), null);
});
test('a change is drawn at its own size and look, and the first before is kept', () => {
  assert.equal(cssFor([style]), ' body > main > h1{color:#112233!important}');
  assert.match(cssFor([{...style, range: 'phone', look: 'dark'}]), /^@media \(max-width:599px\)\{:root\[data-lvz-scheme="dark"\] body/);
  const again = addChange([style], {...style, id: 'a2', before: '#112233', after: '#445566'});
  assert.equal(again.length, 1); assert.equal(again[0].before, 'rgb(0, 0, 0)'); assert.equal(again[0].after, '#445566');
  assert.equal(addChange([style], {...style, id: 'a2', range: 'phone'}).length, 2);
});
test('the assistant can only suggest changes to the chosen part or a known shared value', () => {
  const input: AssistInput = {note: 'x', page: '/members', size: 'Phone', look: 'light', changes: [], tokens: [{name: '--lvz-ink', value: '#111111'}],
    selected: {selector: 'body > main > h1', shared: '.title', what: 'Page title', pages: 1, styles: {color: 'rgb(0, 0, 0)'}}};
  const answer = readAssist('Sure: ' + JSON.stringify({say: 'Calmer \u2014 done.', changes: [{...style, before: 'made up', what: 'A Person'}, {...style, selector: '.other'}, {...style, kind: 'token', prop: '--lvz-made-up'}, {...style, kind: 'token', prop: '--lvz-ink'}, {...style, kind: 'text', before: 'x', after: 'y'}]}), input);
  assert.deepEqual(answer?.changes.map(c => [c.kind, c.what, c.before]), [['style', 'Page title', 'rgb(0, 0, 0)'], ['token', '--lvz-ink', '#111111']]);
  assert.doesNotMatch(answer!.say, /[\u2013\u2014]/);
  assert.equal(readAssist('no', input), null);
});
test('only the listed pages may be framed, and only by lvz.app itself', async () => {
  const rules = (await config.headers!()).filter(r => r.headers.some(h => h.key === 'Content-Security-Policy'));
  const open = rules.filter(r => !r.source.startsWith('/149e9513-') /* bot check's own frame */ && !/frame-ancestors 'none'/.test(r.headers.find(h => h.key === 'Content-Security-Policy')!.value));
  assert.deepEqual(open.map(r => r.source).sort(), [...new Set([...WORKBENCH_PAGES, '/mothers-love/tv', '/mothers-love/tv/:path*'])].sort());
  for (const r of open) assert.equal(r.headers.find(h => h.key === 'Content-Security-Policy')!.value, "frame-ancestors 'self'; base-uri 'self'; object-src 'none'");
  assert.equal(rules[0].source, '/:path*'); assert.match(rules[0].headers.at(-1)!.value, /frame-ancestors 'none'/);
  for (const page of WORKBENCH_PAGES) assert.doesNotMatch(page, /[:*[(]/);
  for (const page of ['/studio', '/studio/workbench', '/concert', '/mothers-love', '/mothers-love/send', '/modules/concert', '/talk/[space]']) assert.ok(!WORKBENCH_PAGES.includes(page));
});
test('every page of the app has an area, and one that is not opened says why', () => {
  for (const page of CORE_PAGES) assert.equal(closedWhy(page), '');
  assert.equal(areaOf('/modules/study-rooms/members'), 'Study Rooms'); assert.equal(areaOf('/modules/new-thing'), 'New thing');
  for (const page of ['/studio', '/concert/x', '/talk/[space]', '/modules/new-thing']) assert.ok(closedWhy(page));
});
test('the pick-up time is the next real start of the run', () => {
  assert.equal(nextPickUp(new Date('2026-12-24T03:40:59Z')).toISOString(), '2026-12-24T03:41:00.000Z');
  assert.equal(nextPickUp(new Date('2026-12-24T03:41:00Z')).toISOString(), '2026-12-24T06:41:00.000Z');
  assert.equal(nextPickUp(new Date('2026-12-24T22:00:00Z')).toISOString(), '2026-12-25T00:41:00.000Z');
});
test('the pasted code carries the change and its label', () => {
  const code = studioCode('id1', 'Título', {page: '/members', note: 'n', changes: [style], affects: []});
  const read = JSON.parse(Buffer.from(code.slice(5), 'base64url').toString());
  assert.equal(read.title, 'Título'); assert.equal(read.changes[0].scope, 'This one'); assert.equal(read.changes[0].prop, 'Text color');
});
test('the workbench writes only to its own store', () => {
  const files = [...readdirSync('components/studio').map(f => 'components/studio/' + f), 'app/studio/workbench/page.tsx'].filter(f => f.endsWith('.tsx')).map(f => readFileSync(f, 'utf8')).join('\n');
  assert.deepEqual([...new Set([...files.matchAll(/['"`](\/api\/[\w/-]+)/g)].map(m => m[1]))].sort(), ['/api/studio/assist', '/api/studio/map', '/api/studio/viewer', '/api/studio/workbench']);
  assert.match(files, /sandbox="allow-scripts allow-same-origin"/);
});
