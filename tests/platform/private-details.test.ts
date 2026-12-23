import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {addedLines, kinds, readNames} from '../../scripts/check-private-details.mjs';

// Built from parts so this file does not trip the check itself.
const join = (...parts: string[]) => parts.join('');
const names = readNames(readFileSync('.github/private-check-names.txt', 'utf8'));

test('each kind of private detail is found', () => {
  for (const [kind, line] of [
    ['email address', join('write to someone', '@', 'gmail.com')],
    ['phone number', join('call (702) ', '234-9876')],
    ['phone number', join('+1702', '2349876')],
    ['phone number', join('702', '2349876')],
    ['Zoom meeting link', join('https://us06web.zoom', '.us/j/', '83451276009')],
    ['Signal group id', join('"group', 'Id": "', 'Q'.repeat(43), '="')],
    ['secret', join('gh', 'p_', 'a1'.repeat(18))],
    ['secret', join('-----BEGIN ', 'PRIVATE KEY-----')],
    ['database address with a password', join('postgres', '://admin:hunter22', '@db.host.net/x')],
    ['member name', join('S', '. Zzyzx')],
    ['member name', join('Brother ', 'Zzyzx')],
  ]) assert.ok(kinds(line, names).includes(kind), kind);
});

test('made-up details used in tests pass', () => {
  for (const line of ['a@example.invalid, b@Example.com, noreply@github.com', '(702) 555-0100 and 702-555-0143', '20261225010000 2027-01-01',
    'https://zoom.us/j/12345678901?pwd=Fictional.1', 'S. Leah and Sister Ava', 'postgres://postgres:postgres@127.0.0.1:5432/x'])
    assert.deepEqual(kinds(line, names), [], line);
  assert.deepEqual(kinds(join('S', '. Zzyzx // private-check: allow fictional'), names), []);
  assert.deepEqual(kinds(join('S', '. Zzyzx // private-check: allow'), names), ['member name']);
});

test('a diff gives the added lines with their numbers', () => {
  const diff = ['diff --git a/a.md b/a.md', '--- a/a.md', '+++ b/a.md', '@@ -3 +4,2 @@ head', '-old', '+one', '+++ two',
    'diff --git a/gone.md b/gone.md', '--- a/gone.md', '+++ /dev/null', '@@ -1 +0,0 @@', '-old'].join('\n');
  assert.deepEqual(addedLines(diff), [{file: 'a.md', number: 4, text: 'one'}, {file: 'a.md', number: 5, text: '++ two'}]);
});
