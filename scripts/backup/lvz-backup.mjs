#!/usr/bin/env node
// Nightly backup of the lvz.app Supabase project (database, sign-in records and stored files),
// and its restore check. Anthony chose this on 2026-12-17 (one app plan, decision ov-d05).
// The GitHub workflow .github/workflows/backup-nightly.yml runs it; docs/BACKUP.md explains it.
//
//   node scripts/backup/lvz-backup.mjs dump <dir> <run-id>
//     Reads the hosted project. Needs LVZ_BACKUP_DB_URL (session pooler URL), LVZ_BACKUP_API_URL
//     and LVZ_BACKUP_SERVICE_KEY. Writes <dir>/db (roles, schema, data, migration history,
//     manifest.json) and <dir>/blobs/<sha256>.
//
//   node scripts/backup/lvz-backup.mjs verify <dir> <run-id>
//     Restores <dir>/db into a throwaway LOCAL Supabase stack (needs Docker and the Supabase CLI),
//     compares every table's row count with the manifest, and checks every stored file's SHA-256.
//     It refuses any target that is not on this machine.
//
// The repository is public, so this script never prints row counts, names, emails or file names:
// only table names, totals and pass or fail.
import {spawnSync} from 'node:child_process';
import {createReadStream, createWriteStream, existsSync} from 'node:fs';
import {mkdir, readFile, writeFile, mkdtemp, rename, rm} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline';
import {pipeline} from 'node:stream/promises';
import {Readable} from 'node:stream';
import {createGzip, createGunzip} from 'node:zlib';
import {
  blobList, catalogFromDump, CATALOG_FIELDS, DB_PAYLOAD, fileFingerprint, materializeStorage,
  requireUnchangedCatalog, sha256, storagePath, storageRowsFromCopy, validRunId, verifyVersionedFiles,
} from './storage-snapshot.mjs';

const CLI = process.env.LVZ_SUPABASE_CLI || 'npx --yes supabase@3.7.0';
// pg_dump 17 comes from the same Supabase Postgres image the CLI itself uses for dumps.
const PG_IMAGE = process.env.LVZ_BACKUP_PG_IMAGE || 'public.ecr.aws/supabase/postgres:17.6.1.064';
// Mirrors what `supabase db dump --data-only` leaves out, so the comparison covers exactly what is backed up.
const SKIP_SCHEMAS = /^(information_schema|pg_.*|graphql|graphql_public|pgsodium|pgsodium_masks|pgtle|repack|tiger|tiger_data|timescaledb_.*|_timescaledb_.*|topology|vault|etl|extensions|pgbouncer|realtime|supabase_migrations|_analytics|_realtime|_supavisor|net|supabase_functions|cron)$/;
// Storage vector tables are platform-managed and refuse restores (Supabase's own restore guide skips them).
const VECTOR_TABLES = ['storage.buckets_vectors', 'storage.vector_indexes'];
const SKIP_TABLES = new Set(['auth.schema_migrations', 'storage.migrations', 'supabase_functions.migrations', ...VECTOR_TABLES]);
const COUNT_SQL = `select n.nspname||'.'||c.relname,
 (xpath('/row/c/text()',query_to_xml(format('select count(*) as c from %I.%I',n.nspname,c.relname),false,true,'')))[1]::text
 from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' order by 1`;

const die = (message) => { console.error(`FAIL: ${message}`); process.exit(1); };
const need = (name) => process.env[name] || die(`${name} is not set`);

// The run log is public, and PostgreSQL's DETAIL, CONTEXT and LINE lines (and values quoted after a
// colon) can carry row contents such as an email. Keep only the error lines, cut at the first quoted
// value, and drop anything holding a connection string.
export function safeErrors(stderr = '') {
  return stderr.split('\n')
    .filter(l => /\b(ERROR|FATAL|error):/.test(l) && !/postgres(ql)?:\/\//.test(l))
    .map(l => l.replace(/^psql:[^:]*:(\d+):/, 'psql line $1:').replace(/:\s*["'(].*$/, ': (value hidden)').slice(0, 300))
    .slice(-10).join('\n');
}

function run(command, args, {input, env, quiet} = {}) {
  const [bin, ...pre] = command.split(' ');
  const r = spawnSync(bin, [...pre, ...args], {input, env: {...process.env, ...env}, encoding: 'utf8', maxBuffer: 1 << 30});
  if (r.status !== 0) {
    // Never echo arguments: they can hold the database URL.
    if (!quiet) { const shown = safeErrors(r.stderr); if (shown) console.error(shown); }
    throw new Error(`${[bin, ...pre].join(' ')} exited ${r.status}`);
  }
  return r.stdout;
}

const psql = (url, sql) => run('psql', [url, '-X', '-At', '-F', '\t', '-v', 'ON_ERROR_STOP=1', '-c', sql]);

function tableCounts(url) {
  const counts = {};
  for (const line of psql(url, COUNT_SQL).trim().split('\n').filter(Boolean)) {
    const [table, n] = line.split('\t');
    const schema = table.split('.')[0];
    if (SKIP_SCHEMAS.test(schema) || SKIP_TABLES.has(table)) continue;
    counts[table] = Number(n);
  }
  return counts;
}

// Rows per table in a `--use-copy` data dump: each COPY block holds one line per row (newlines inside
// values are escaped) and ends with a line holding only "\.".
export async function copyRowCounts(path) {
  const counts = {};
  let table = null;
  const lines = createInterface({input: createReadStream(path), crlfDelay: Infinity});
  for await (const line of lines) {
    if (table) { if (line === '\\.') table = null; else counts[table]++; continue; }
    const m = /^COPY "?([^".\s]+)"?\."?([^".\s]+)"? .*FROM stdin;$/.exec(line);
    if (m) { table = `${m[1]}.${m[2]}`; counts[table] = counts[table] ?? 0; }
  }
  return counts;
}

// Supabase's own dump scripts (from `supabase db dump --dry-run`), run as the backup login itself.
// The CLI adds `--role "postgres"`, which needs the full owner role; the read-only `lvz_backup`
// login (pg_read_all_data, bypasses row security) reads everything without it, so that flag and
// the CLI's placeholder connection are removed and the real connection is passed in the environment.
async function dumpAsBackupLogin(dbUrl, flags, outFile) {
  const script = run(CLI, ['db', 'dump', '--remote=postgresql://placeholder:placeholder@127.0.0.1:5432/postgres', ...flags, '--dry-run'], {quiet: true});
  const start = script.indexOf('#!/usr/bin/env bash');
  if (start < 0) throw new Error('supabase db dump --dry-run gave no script');
  const body = script.slice(start).split('\n')
    .filter(line => !/^export PG(HOST|PORT|USER|PASSWORD|DATABASE)=/.test(line) && !/^\s*--role "postgres" \\$/.test(line))
    .join('\n');
  if (/placeholder|--role "postgres"/.test(body)) throw new Error('unexpected dump script from the Supabase CLI');
  const url = new URL(dbUrl);
  const local = ['127.0.0.1', 'localhost', '::1'].includes(url.hostname);
  const env = {
    PGHOST: url.hostname, PGPORT: url.port || '5432', PGDATABASE: decodeURIComponent(url.pathname.slice(1) || 'postgres'),
    PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGSSLMODE: local ? 'disable' : 'require',
  };
  const args = ['run', '--rm', '-i', '--network', 'host', ...Object.keys(env).flatMap(k => ['-e', k]), PG_IMAGE, 'bash', '-s'];
  await writeFile(outFile, run('docker', args, {input: body, env}));
}

async function gzipFile(path) {
  await pipeline(createReadStream(path), createGzip({level: 9}), createWriteStream(`${path}.gz`));
  await rm(path);
}

const objectUrl = (api, bucket, name) =>
  `${api.replace(/\/$/, '')}/storage/v1/object/${encodeURIComponent(bucket)}/${name.split('/').map(encodeURIComponent).join('/')}`;

async function dump(dir, runId) {
  const db = need('LVZ_BACKUP_DB_URL');
  const api = need('LVZ_BACKUP_API_URL');
  const key = need('LVZ_BACKUP_SERVICE_KEY');
  const out = join(dir, 'db');
  await mkdir(dir, {mode: 0o700}); // fresh output only: never recycle a previous run's local files
  await mkdir(out);

  // Which tables the backup must hold comes from the live database; how many rows each must have
  // comes from the data dump itself (one pg_dump snapshot), so a row added or removed by ordinary use
  // while the job runs cannot make a complete backup look incomplete.
  const live = tableCounts(db);
  for (const [file, flags] of [['roles.sql', ['--role-only']], ['schema.sql', []], ['data.sql', ['--data-only', '--use-copy', ...VECTOR_TABLES.flatMap(t => ['-x', t])]]]) {
    await dumpAsBackupLogin(db, flags, join(out, file));
  }
  const dumped = await copyRowCounts(join(out, 'data.sql'));
  const objects = await catalogFromDump(join(out, 'data.sql'));
  const counts = Object.fromEntries(Object.keys(live).map(table => [table, dumped[table] ?? 0]));
  for (const file of ['roles.sql', 'schema.sql', 'data.sql']) await gzipFile(join(out, file));
  // Migration history (the CLI leaves it out of the data dump); needed to restore into a new project.
  const history = run('psql', [db, '-X', '-v', 'ON_ERROR_STOP=1', '-c', '\\copy (select * from supabase_migrations.schema_migrations order by version) to stdout with csv header']);
  await writeFile(join(out, 'migrations.csv'), history);

  const blobs = join(dir, 'blobs');
  await mkdir(blobs);
  const temp = join(dir, 'download.tmp');
  const files = [];
  const cleanEtag = etag => String(etag).replace(/^W\//, '').replace(/^"|"$/g, '');
  for (const o of objects) {
    storagePath('/lvz-restore-validation', o.bucket, o.name);
    const res = await fetch(objectUrl(api, o.bucket, o.name), {
      headers: {authorization: `Bearer ${key}`, apikey: key},
      redirect: 'error',
      signal: AbortSignal.timeout(600_000),
    }).catch(() => { throw new Error('a storage download did not complete'); });
    if (!res.ok) throw new Error(`a stored file could not be downloaded (HTTP ${res.status})`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(temp));
    const {bytes, sha256: digest} = await fileFingerprint(temp);
    if (o.bytes !== null && o.bytes !== bytes) throw new Error('a stored file changed size during backup');
    if (o.etag !== null && cleanEtag(o.etag) !== cleanEtag(res.headers.get('etag'))) {
      throw new Error('a stored file fingerprint changed or was unavailable during backup');
    }
    const target = join(blobs, digest);
    if (existsSync(target)) await rm(temp);
    else await rename(temp, target);
    files.push({bucket: o.bucket, name: o.name, bytes, sha256: digest});
  }
  const current = psql(db, `copy (select ${CATALOG_FIELDS.join(', ')} from storage.objects) to stdout`);
  requireUnchangedCatalog(objects, storageRowsFromCopy(current));

  const manifest = {
    format: 2,
    run_id: runId,
    made_at: new Date().toISOString(),
    project: new URL(api).hostname.split('.')[0],
    postgres: psql(db, 'show server_version').trim(),
    tables: counts,
    storage: files,
    database: Object.fromEntries(await Promise.all(DB_PAYLOAD.map(async name => [
      name, await fileFingerprint(join(out, name)),
    ]))),
  };
  blobList(manifest);
  await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));
  const rows = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`PASS: dumped ${Object.keys(counts).length} tables and ${files.length} stored files.`);
  return rows;
}

async function gunzipTo(src, dest) { await pipeline(createReadStream(src), createGunzip(), createWriteStream(dest)); }

async function readManifest(dir) {
  return JSON.parse(await readFile(join(dir, 'db', 'manifest.json'), 'utf8'));
}

async function verify(dir, runId) {
  const manifest = await readManifest(dir);
  const problems = [];

  // 1. Check the exact copy downloaded from Drive before attempting a DB restore.
  if (manifest.format === 2) {
    await verifyVersionedFiles(dir, manifest, runId);
  } else {
    if (runId || manifest.format != null) throw new Error('unsupported legacy backup manifest');
    for (const f of manifest.storage) {
      const path = storagePath(join(dir, 'storage'), f.bucket, f.name);
      if (!existsSync(path)) { problems.push('a stored file is missing'); continue; }
      if ((await sha256(path)) !== f.sha256) problems.push('a stored file does not match its fingerprint');
    }
  }
  if (problems.length) throw new Error('legacy storage verification failed');

  // 2. The database restores into a throwaway local stack and every table has its rows.
  const work = await mkdtemp(join(tmpdir(), 'lvz-restore-'));
  const sql = {};
  for (const name of ['roles', 'schema', 'data']) { sql[name] = join(work, `${name}.sql`); await gunzipTo(join(dir, 'db', `${name}.sql.gz`), sql[name]); }
  const major = String(manifest.postgres).split('.')[0];
  if (!/^\d+$/.test(major)) throw new Error('invalid manifest PostgreSQL version');
  run(CLI, ['init', '--yes', '--workdir', work], {quiet: true});
  const configPath = join(work, 'supabase', 'config.jsonc');
  if (existsSync(configPath)) {
    let config = await readFile(configPath, 'utf8');
    config = config.replace(/"project_id":\s*"[^"]*"/, '"project_id": "lvz-restore-check"').replace(/"major_version":\s*\d+/, `"major_version": ${major}`);
    await writeFile(configPath, config);
  }
  // Sign-in (gotrue) and storage-api stay on: they create the auth and storage tables the backup restores into.
  const exclude = 'realtime,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor';
  let restored;
  try {
    run(CLI, ['start', '--workdir', work, '-x', exclude]);
    const status = JSON.parse(run(CLI, ['status', '--workdir', work, '-o', 'json']));
    const target = status.DB_URL;
    const host = new URL(target).hostname;
    if (!['127.0.0.1', 'localhost', '::1'].includes(host)) die('restore target is not a local throwaway database');
    run('psql', [target, '-X', '-q', '--single-transaction', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=terse',
      '-f', sql.roles, '-f', sql.schema, '-c', 'SET session_replication_role = replica', '-f', sql.data]);
    restored = tableCounts(target);
  } finally {
    spawnSync('sh', ['-c', `${CLI} stop --no-backup --workdir "${work}"`], {stdio: 'ignore'});
    await rm(work, {recursive: true, force: true});
  }

  for (const [table, n] of Object.entries(manifest.tables)) {
    if (!(table in restored)) problems.push(`${table} is missing after restore`);
    else if (restored[table] < n) problems.push(`${table} restored with fewer rows than the backup counted`);
  }
  if (problems.length) die(`restore check found ${problems.length} problem(s):\n- ${[...new Set(problems)].join('\n- ')}`);
  console.log(`PASS: restored ${Object.keys(manifest.tables).length} tables into a throwaway local database with every row, and ${manifest.storage.length} stored files match their fingerprints.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [command, directory, runId] = process.argv.slice(2);
  if (!directory || !['dump', 'verify', 'blob-list', 'extract-storage'].includes(command)) {
    die('usage: lvz-backup.mjs dump|verify|blob-list|extract-storage <dir> <run-id>');
  }
  const dir = resolve(directory);
  try {
    if (command === 'dump') await dump(dir, validRunId(runId));
    if (command === 'verify') await verify(dir, runId);
    if (command === 'blob-list') {
      const manifest = await readManifest(dir);
      if (manifest.run_id !== validRunId(runId)) throw new Error('backup manifest belongs to another run');
      for (const digest of blobList(manifest).keys()) console.log(digest);
    }
    if (command === 'extract-storage') await materializeStorage(dir, await readManifest(dir), runId);
  } catch (error) { die(error.message); }
}
