import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {
  blobList, catalogFromDump, DB_PAYLOAD, fileFingerprint, materializeStorage, requireUnchangedCatalog,
  storageRowsFromCopy, verifyVersionedFiles,
} from '../scripts/backup/storage-snapshot.mjs';

async function directory(t) {
  const root = await mkdtemp(join(tmpdir(), 'lvz-backup-test-'));
  t.after(() => rm(root, {force: true, recursive: true}));
  return root;
}

const first = '1234567-1';
const second = '1234567-2';
const timestamp = '2026-12-18 17:00:00.012345+00';
const metadata = '{"size":3,"eTag":"changed"}';

test('reads only the Storage catalog from pg_dump COPY, with escaped paths and metadata', async t => {
  const root = await directory(t);
  const target = join(root, 'data.sql');
  const line = ['1', 'display-media', 'images/caf\\303\\251\\tfile.png', 'v1', timestamp, metadata].join('\t');
  await writeFile(target, [
    'COPY public.dummy (x) FROM stdin;', 'COPY storage.objects (id) FROM stdin;', '\\.',
    'COPY storage.objects (id, bucket_id, name, version, updated_at, metadata) FROM stdin;',
    line, '\\.', '',
  ].join('\n'));
  const catalog = await catalogFromDump(target);
  assert.deepEqual(catalog, [{id: '1', bucket: 'display-media', name: 'images/café\tfile.png',
    version: 'v1', updatedAt: timestamp, bytes: 3, etag: 'changed'}]);
  assert.deepEqual(storageRowsFromCopy(line + '\n'), catalog);
  assert.doesNotThrow(() => requireUnchangedCatalog(catalog, [...catalog, {...catalog[0], id: 'new'}]));
  assert.throws(() => requireUnchangedCatalog(catalog, []), /changed during backup/);
  assert.throws(() => requireUnchangedCatalog(catalog, [{...catalog[0], version: 'v2'}]), /changed during backup/);
  await writeFile(target, 'COPY storage.objects (id) FROM stdin;\n\\.\n');
  await assert.rejects(catalogFromDump(target), /COPY layout/);
});

async function stage(root, runId, input) {
  const dir = join(root, runId);
  await mkdir(join(dir, 'db'), {recursive: true});
  await mkdir(join(dir, 'blobs'));
  const database = {};
  for (const name of DB_PAYLOAD) {
    const path = join(dir, 'db', name);
    await writeFile(path, `${runId}: ${name}\n`);
    database[name] = await fileFingerprint(path);
  }
  const storage = [];
  for (const [name, content] of Object.entries(input)) {
    const source = join(dir, 'object');
    await writeFile(source, content);
    const info = await fileFingerprint(source);
    await writeFile(join(dir, 'blobs', info.sha256), content);
    storage.push({bucket: 'fixtures', name, ...info});
  }
  return {dir, manifest: {format: 2, run_id: runId, made_at: '2026-12-18T12:00:00Z', database, storage}};
}

test('same-day attempts keep separate database bytes, restore old object versions, and omit deleted objects', async t => {
  const root = await directory(t);
  const a = await stage(root, first, {'changed.txt': 'old', 'deleted.txt': 'removed later', 'sub/kept.txt': 'shared'});
  const b = await stage(root, second, {'changed.txt': 'new', 'sub/kept.txt': 'shared', 'duplicate.txt': 'shared'});
  assert.notEqual(a.manifest.database['data.sql.gz'].sha256, b.manifest.database['data.sql.gz'].sha256);
  assert.equal(blobList(a.manifest).size, 3);
  assert.equal(blobList(b.manifest).size, 2);
  assert.equal(new Set([...blobList(a.manifest).keys(), ...blobList(b.manifest).keys()]).size, 4);
  await materializeStorage(a.dir, a.manifest, first);
  await materializeStorage(b.dir, b.manifest, second);
  assert.equal(await readFile(join(a.dir, 'storage/fixtures/changed.txt'), 'utf8'), 'old');
  assert.equal(await readFile(join(b.dir, 'storage/fixtures/changed.txt'), 'utf8'), 'new');
  assert.equal(await readFile(join(a.dir, 'storage/fixtures/deleted.txt'), 'utf8'), 'removed later');
  assert.deepEqual((await readdir(join(b.dir, 'storage/fixtures'))).sort(), ['changed.txt', 'duplicate.txt', 'sub']);
  await assert.rejects(materializeStorage(b.dir, b.manifest, second), /EEXIST/);
});

test('rejects wrong run, unexpected file paths, tampered payloads and missing blobs', async t => {
  const dir = await directory(t);
  const a = await stage(dir, first, {'a.txt': 'old'});
  const blob = a.manifest.storage[0];
  await assert.rejects(verifyVersionedFiles(a.dir, a.manifest, second), /another run/);
  assert.throws(() => blobList({...a.manifest, storage: [{...blob, name: '../a.txt'}]}), /safely/);
  assert.throws(() => blobList({...a.manifest, storage: [blob, blob]}), /duplicate/);
  const path = join(a.dir, 'blobs', blob.sha256);
  await writeFile(path, 'new');
  await assert.rejects(verifyVersionedFiles(a.dir, a.manifest, first), /stored file/);
  await rm(path);
  await assert.rejects(verifyVersionedFiles(a.dir, a.manifest, first), /stored file/);
  await writeFile(path, 'old');
  await writeFile(join(a.dir, 'db', 'migrations.csv'), 'bad');
  await assert.rejects(verifyVersionedFiles(a.dir, a.manifest, first), /database backup file/);
});

test('supports an empty Storage snapshot with no blob restore', async t => {
  const dir = await directory(t);
  const a = await stage(dir, first, {});
  assert.equal(await verifyVersionedFiles(a.dir, a.manifest, first), 0);
  await materializeStorage(a.dir, a.manifest, first);
  assert.deepEqual(await readdir(join(a.dir, 'storage')), []);
});
