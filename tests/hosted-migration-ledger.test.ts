import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import {test} from 'node:test';

type LedgerEntry = {
  name: string;
  repository_version: string;
  hosted_version?: string;
  status?: string;
  source?: string;
  source_commit?: string;
  source_sha256?: string;
};

const migrations = 'supabase/migrations';
const ledger = JSON.parse(readFileSync('docs/HOSTED-MIGRATION-LEDGER.json', 'utf8')) as {
  entries: LedgerEntry[];
  applied_outside_current_tree: {
    hosted_version: string;
    name: string;
    status: string;
    source_commit: string;
    source: string;
    source_sha256: string;
  }[];
  unapplied_repository_migrations: LedgerEntry[];
};

test('the hosted migration ledger accounts for every repository migration once', () => {
  const files = new Set(readdirSync(migrations).filter(file => file.endsWith('.sql')));
  const hostedVersions = new Set<string>();
  for (const historical of ledger.applied_outside_current_tree) {
    const {hosted_version: version, source, name} = historical;
    assert.equal(historical.status, 'applied', name);
    assert.match(version, /^\d{14}$/, name);
    assert.ok(!hostedVersions.has(version), 'Repeated hosted version ' + version);
    hostedVersions.add(version);
    assert.match(historical.source_commit, /^[a-f0-9]{40}$/, name);
    assert.match(historical.source_sha256, /^[a-f0-9]{64}$/, name);
    assert.match(source, /^supabase\/migrations\/\d{14}_[a-z0-9_]+\.sql$/, name);
    assert.ok(source.endsWith('_' + name + '.sql'), name);
    assert.ok(!files.has(source.slice(migrations.length + 1)),
      'Restore the applied ledger mapping for ' + source + ' instead of replaying it');
  }
  const entries = [...ledger.entries, ...ledger.unapplied_repository_migrations];

  for (const entry of entries) {
    assert.match(entry.repository_version, /^\d{14}$/, entry.name);
    const file = `${entry.repository_version}_${entry.name}.sql`;
    assert.ok(files.delete(file), `Missing or repeated ledger mapping for ${file}`);
    const source = `${migrations}/${file}`;
    if (entry.source !== undefined) assert.equal(entry.source, source, file);

    // Archived source restored to the tree must keep its applied identity and exact fingerprint.
    if (entry.source_commit !== undefined) {
      assert.equal(entry.status, 'applied', file);
      assert.equal(entry.source, source, file);
      assert.match(entry.source_commit, /^[a-f0-9]{40}$/, file);
      assert.match(entry.source_sha256 ?? '', /^[a-f0-9]{64}$/, file);
    }

    switch (entry.status) {
      case 'pending':
      case 'not applied':
      case 'held': // Waits for Anthony's answer; the release report says not to apply it.
        assert.equal(entry.hosted_version, undefined, `${file} is held`);
        break;
      case undefined: // Older applied entries predate the status field.
      case 'applied':
        assert.ok(entry.hosted_version, `${file} needs a hosted version`);
        assert.match(entry.hosted_version, /^\d{14}$/, file);
        assert.ok(!hostedVersions.has(entry.hosted_version), `Repeated hosted version ${entry.hosted_version}: ${file}`);
        hostedVersions.add(entry.hosted_version);
        break;
      default:
        assert.fail(`Unknown ledger status for ${file}: ${entry.status}`);
    }

    if (entry.source_sha256 !== undefined) {
      const hash = createHash('sha256').update(readFileSync(source)).digest('hex');
      assert.equal(hash, entry.source_sha256, `${file} differs from its recorded source hash`);
    }
  }

  assert.deepEqual([...files].sort(), [], 'SQL files missing from the hosted migration ledger');
});
