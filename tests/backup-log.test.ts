// The nightly backup's run log is public: database errors must never show row contents.
import assert from 'node:assert/strict';
import test from 'node:test';
import {safeErrors} from '../scripts/backup/lvz-backup.mjs';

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
