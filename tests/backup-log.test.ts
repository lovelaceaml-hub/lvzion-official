// The nightly backup's run log is public: database errors must never show row contents.
import assert from 'node:assert/strict';
import test from 'node:test';
import {copyRowCounts, safeErrors} from '../scripts/backup/lvz-backup.mjs';
import {mkdtemp, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('backup errors keep the error line and hide values and connection strings', () => {
  const stderr = [
    'psql:/tmp/lvz-restore-x/data.sql:1380: ERROR:  duplicate key value violates unique constraint "users_email_key"',
    'DETAIL:  Key (email)=(ava.example@example.test) already exists.',
    'CONTEXT:  COPY users, line 2: "11111111-1111-4111-8111-000000000001\tava.example@example.test"',
    'ERROR:  invalid input syntax for type uuid: "ava.example@example.test"',
    'LINE 1: select \'ava.example@example.test\'',
    'pg_dump: error: connection to server at "postgresql://postgres.ref:secret@pooler.example:5432/postgres" failed',
  ].join('\n');
  const shown = safeErrors(stderr);
  assert.match(shown, /psql line 1380: ERROR: {2}duplicate key value violates unique constraint "users_email_key"/);
  assert.match(shown, /invalid input syntax for type uuid: \(value hidden\)/);
  assert.doesNotMatch(shown, /ava\.example|secret|DETAIL|CONTEXT|LINE 1/);
});

test('expected row counts come from the data dump itself', async () => {
  const path = join(await mkdtemp(join(tmpdir(), 'lvz-backup-test-')), 'data.sql');
  await writeFile(path, [
    'SET session_replication_role = replica;',
    'COPY "auth"."users" ("id", "email") FROM stdin;',
    'a\tava@example.test', 'b\tline one\\nline two', '\\.',
    'COPY "public"."members" ("id") FROM stdin;', '\\.',
    '',
  ].join('\n'));
  assert.deepEqual(await copyRowCounts(path), {'auth.users': 2, 'public.members': 0});
});
