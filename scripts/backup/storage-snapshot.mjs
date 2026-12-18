// Helpers for immutable backup bundles. No provider credentials or network calls.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {copyFile, lstat, mkdir, readdir, stat} from 'node:fs/promises';
import {dirname, join, resolve, sep} from 'node:path';
import {createInterface} from 'node:readline';
import {pipeline} from 'node:stream/promises';

export const DB_PAYLOAD = ['roles.sql.gz', 'schema.sql.gz', 'data.sql.gz', 'migrations.csv'];
const SHA256 = /^[0-9a-f]{64}$/;
const RUN_ID = /^[1-9][0-9]*-[1-9][0-9]*$/;
const COPY_HEADER = /^COPY "?storage"?\."?objects"? \((.*)\) FROM stdin;$/;
export const CATALOG_FIELDS = ['id', 'bucket_id', 'name', 'version', 'updated_at', 'metadata'];
const ESCAPES = {b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\'};

export function validRunId(id) {
  if (typeof id !== 'string' || !RUN_ID.test(id)) throw new Error('invalid backup run ID');
  return id;
}

export async function sha256(path) {
  const h = createHash('sha256');
  await pipeline(createReadStream(path), h);
  return h.digest('hex');
}

// COPY text has actual TAB separators and escaped field values. Decode supported PostgreSQL
// pg_dump escapes, including hex/octal byte escapes, without changing UTF-8 in object names.
function decodeCopyField(field) {
  if (field === '\\N') return null;
  const parts = [];
  let last = 0;
  for (const match of field.matchAll(/\\(x[0-9a-fA-F]{1,2}|[0-7]{1,3}|[bfnrtv\\])/g)) {
    const token = match[1];
    parts.push(Buffer.from(field.slice(last, match.index)));
    parts.push(token in ESCAPES ? Buffer.from(ESCAPES[token]) : Buffer.from([
      token.startsWith('x') ? parseInt(token.slice(1), 16) : parseInt(token, 8),
    ]));
    last = match.index + match[0].length;
  }
  parts.push(Buffer.from(field.slice(last)));
  return Buffer.concat(parts).toString('utf8');
}

export function storageRow(fields) {
  const [id, bucket, name, version, updatedAt, rawMetadata] = fields;
  if (!id || !bucket || !name || !updatedAt) throw new Error('storage backup catalog row is incomplete');
  let m;
  try { m = rawMetadata ? JSON.parse(rawMetadata) : {}; }
  catch { throw new Error('storage backup catalog contains invalid JSON metadata'); }
  const bytes = m?.size == null ? null : Number(m.size);
  if (bytes !== null && (!Number.isSafeInteger(bytes) || bytes < 0)) {
    throw new Error('storage backup catalog contains an invalid file size');
  }
  return {id, bucket, name, version, updatedAt, bytes, etag: m?.eTag ?? m?.etag ?? null};
}

export function storageRowsFromCopy(text) {
  return text.split('\n').filter(Boolean).map(line => storageRow(line.split('\t').map(decodeCopyField)));
}

// Capture the Storage catalog from the *same* COPY data dump we restore, not a later live query.
export async function catalogFromDump(path) {
  const rows = [];
  let fields;
  let found = false;
  let inOtherCopy = false;
  const lines = createInterface({input: createReadStream(path), crlfDelay: Infinity});
  for await (const line of lines) {
    if (line === '\\.') { fields = undefined; inOtherCopy = false; continue; }
    if (fields) {
      const values = line.split('\t');
      // Unexpected shape should fail closed, not omit a file from the manifest.
      if (values.length !== fields.total) throw new Error('storage COPY row does not match its header');
      rows.push(storageRow(fields.indexes.map(i => decodeCopyField(values[i]))));
      continue;
    }
    if (inOtherCopy) continue;
    const m = COPY_HEADER.exec(line);
    if (m) {
      const columns = m[1].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
      const indexes = CATALOG_FIELDS.map(c => columns.indexOf(c));
      if (found || indexes.includes(-1)) throw new Error('unsupported storage COPY layout');
      fields = {total: columns.length, indexes};
      found = true;
    } else if (/^COPY .* FROM stdin;$/.test(line)) {
      inOtherCopy = true;
    }
  }
  if (!found || fields) throw new Error('complete storage.objects COPY block not found in the database dump');
  return rows;
}

export function requireUnchangedCatalog(snapshot, current) {
  const byId = new Map(current.map(row => [row.id, JSON.stringify(row)]));
  if (snapshot.some(row => byId.get(row.id) !== JSON.stringify(row))) {
    throw new Error('Storage changed during backup; no verified snapshot was created. Retry later.');
  }
  // New objects outside the database snapshot are deliberately not included.
}

export function storagePath(root, bucket, name) {
  if (typeof bucket !== 'string' || typeof name !== 'string' || !bucket || !name ||
      bucket.includes('/') || [bucket, ...name.split('/')].some(s => !s || s === '.' || s === '..' || s.includes('\0') || s.includes('\\'))) {
    throw new Error('a stored file name cannot be represented safely in a local restore');
  }
  const path = resolve(root, bucket, name);
  if (!path.startsWith(resolve(root) + sep)) throw new Error('a stored file name points outside the backup folder');
  return path;
}

export function blobList(manifest) {
  if (manifest.format !== 2 || !Array.isArray(manifest.storage)) throw new Error('unsupported backup manifest');
  validRunId(manifest.run_id);
  if (!Number.isFinite(Date.parse(manifest.made_at)) || !manifest.database ||
      Object.keys(manifest.database).length !== DB_PAYLOAD.length ||
      DB_PAYLOAD.some(name => !SHA256.test(manifest.database[name]?.sha256 ?? '') ||
        !Number.isSafeInteger(manifest.database[name]?.bytes) || manifest.database[name].bytes < 0)) {
    throw new Error('invalid database fingerprints in backup manifest');
  }
  const blobs = new Map();
  const names = new Set();
  for (const {bucket, name, bytes, sha256: digest} of manifest.storage) {
    storagePath('/lvz-restore-validation', bucket, name);
    const key = JSON.stringify([bucket, name]);
    if (names.has(key) || !SHA256.test(digest ?? '') || !Number.isSafeInteger(bytes) || bytes < 0 ||
        (blobs.has(digest) && blobs.get(digest) !== bytes)) throw new Error('invalid or duplicate storage backup entry');
    names.add(key);
    blobs.set(digest, bytes);
  }
  return blobs;
}

export async function fileFingerprint(path) {
  return {bytes: (await stat(path)).size, sha256: await sha256(path)};
}

async function requireFile(path, bytes, digest, label) {
  const info = await lstat(path).catch(() => null);
  if (!info?.isFile() || info.size !== bytes || await sha256(path) !== digest) {
    throw new Error(label + ' missing or fingerprint mismatch');
  }
}

export async function verifyVersionedFiles(dir, manifest, expectedRunId) {
  if (manifest.run_id !== validRunId(expectedRunId)) throw new Error('backup manifest belongs to another run');
  const blobs = blobList(manifest);
  for (const [name, {bytes, sha256: digest}] of Object.entries(manifest.database)) {
    await requireFile(join(dir, 'db', name), bytes, digest, 'a database backup file is');
  }
  for (const [digest, bytes] of blobs) await requireFile(join(dir, 'blobs', digest), bytes, digest, 'a stored file is');
  return blobs.size;
}

export async function materializeStorage(dir, manifest, expectedRunId) {
  await verifyVersionedFiles(dir, manifest, expectedRunId);
  const root = join(dir, 'storage');
  await mkdir(root); // refuse to overlay an older restore, including files deleted since then
  const files = manifest.storage.map(f => [join(dir, 'blobs', f.sha256), storagePath(root, f.bucket, f.name)]);
  try {
    for (const [blob, dest] of files) {
      await mkdir(dirname(dest), {recursive: true});
      await copyFile(blob, dest);
    }
  } catch {
    const partial = (await readdir(root)).length > 0;
    throw new Error(partial ? 'file extraction was incomplete; discard the restore folder and retry' : 'file extraction failed');
  }
}
