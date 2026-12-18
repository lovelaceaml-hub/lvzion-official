# Nightly backup

Anthony's choice on 2026-12-17 (one app plan, decision ov-d05): "Nightly cloud backup, encrypted, to Google Drive". It runs in the cloud with the Mac off, covers the database, sign-in records and stored files, is restored as a test, and only Anthony can open it. It comes before any data from the other church apps moves into lvz.app.

## What runs

| What | Detail |
|---|---|
| When | Every night at 2:23 AM Pacific (10:23 UTC), and on demand from the **Nightly backup** workflow's **Run workflow** button |
| Where it runs | GitHub Actions, [.github/workflows/backup-nightly.yml](../.github/workflows/backup-nightly.yml), using [scripts/backup/lvz-backup.mjs](../scripts/backup/lvz-backup.mjs). The dumps are Supabase's own `supabase db dump` scripts, run as the read-only `lvz_backup` login (without the CLI's `--role postgres`) in the Supabase Postgres 17 image |
| What it copies | The whole Supabase database for `otecqlkqirncotytbfns` in Supabase's own backup format (roles, schema, data, including sign-in records in `auth` and file records in `storage`), the migration history, and every stored file (`display-media`, `concert-media` and any later bucket) |
| Where it goes | Anthony's Google Drive, folder **lvz.app backups**, encrypted (file contents and file names) with rclone's crypt format |
| Restore check | Each run reads its database bundle and only its referenced Storage blobs back from Drive. It verifies their SHA-256 fingerprints, tests the database restore on the runner (never production), and writes a `verified` marker only after checks pass. |
| Kept | Each run or rerun has its own immutable `runs/<GitHub-run-ID>-<attempt>/db` bundle, even on the same day. File bytes are kept once by SHA-256 in `blobs/sha256/`; only the files listed in that run’s manifest are restored. Old same-day paths and shared legacy files are left alone. Nothing is pruned automatically; monitor existing Drive capacity before it runs out. |
| Cost | No new service or upgrade. The workflow uses the existing standard runner and encrypted Drive destination. Versioned data grows with unique file content and separate database bundles; do not add storage or paid runners without approval. |

Not included: Supabase's `realtime` and `vault` schemas (vault holds no rows today) and the platform's own migration tables; settings kept outside the database (Vercel environment variables, Supabase Auth settings, SMTP and hook settings) are documented in [PLATFORM.md](PLATFORM.md) and not copied.

## Who can open it

- The Drive folder belongs to Anthony and is not shared.
- The Drive access the workflow holds is rclone's `drive.file` scope: it sees only the files it created, nothing else in his Drive.
- The passphrase exists in two places only: the GitHub secret `LVZ_BACKUP_PASSPHRASE` and Anthony's Mac Keychain (item `lvz-backup-passphrase`). Without it the backup cannot be read, so it must not be lost.
- The repository is public. The run log shows only pass or fail, table names and totals, never member data, and the job uploads no workflow artifacts.

## Setup (done 2026-12-18)

GitHub secrets on `lovelaceaml-hub/lvzion-official` (Settings, Secrets and variables, Actions):

| Secret | What it is |
|---|---|
| `LVZ_BACKUP_DB_URL` | Session pooler address (`aws-0-us-west-1.pooler.supabase.com:5432`) for the read-only login `lvz_backup` (member of `pg_read_all_data`, bypasses row security, cannot write; made 2026-12-18 at Anthony's request). Its password is in the Mac Keychain as `lvz-backup-db-password`. The direct connection does not work from GitHub (no IPv6) |
| `LVZ_BACKUP_SERVICE_KEY` | The project's service role key (used only to download stored files) |
| `LVZ_BACKUP_PASSPHRASE` | The encryption passphrase, also in the Mac Keychain as `lvz-backup-passphrase` |
| `LVZ_BACKUP_DRIVE_TOKEN`, `LVZ_BACKUP_DRIVE_CLIENT_ID`, `LVZ_BACKUP_DRIVE_CLIENT_SECRET` | Google Drive sign-in for Anthony's personal Google account, `drive.file` scope, through the Desktop sign-in client "lvz.app nightly backup" in his "Drive Backups" Google Cloud project (published, so the sign-in does not expire after 7 days). rclone's shared client was refused by Google's limit. The Mac keeps the matching rclone remote `lvzbackup` |

All set on 2026-12-18 from Anthony's Mac; no value was printed or stored anywhere else.

## Restoring

A restore into production, or into a new Supabase project, needs Anthony's yes for that action. To read a copy on the Mac:

```sh
export RCLONE_CONFIG_LVZ_TYPE=crypt RCLONE_CONFIG_LVZ_REMOTE='lvzbackup:lvz.app backups'
export RCLONE_CONFIG_LVZ_PASSWORD="$(rclone obscure "$(security find-generic-password -a anthony -s lvz-backup-passphrase -w)")"
rclone lsf -R --files-only --include '*/verified' lvz:runs
# Choose the ID from one verified path. Use a new private, empty directory.
run='123456789-1'
restore="$(mktemp -d)"
umask 077
rclone copy "lvz:runs/$run/db" "$restore/db"
node scripts/backup/lvz-backup.mjs blob-list "$restore" "$run" > "$restore/blob-list.txt"
if [ -s "$restore/blob-list.txt" ]; then
  rclone copy --files-from-raw "$restore/blob-list.txt" lvz:blobs/sha256 "$restore/blobs"
fi
node scripts/backup/lvz-backup.mjs verify "$restore" "$run"
node scripts/backup/lvz-backup.mjs extract-storage "$restore" "$run"
```

(`lvzbackup` is the rclone Drive remote made during setup.) Confirm the `verified` marker before choosing a run. Read `db/manifest.json` privately for the capture time; separate same-day reruns deliberately coexist. `verify` needs Docker and the Supabase CLI; it starts a throwaway local Supabase and refuses other targets. `extract-storage` verifies the files before rebuilding the exact bucket paths into a fresh `storage` directory. Never overlay them onto an older restore.

The Storage catalog comes from the backed-up Postgres data snapshot. The job checks file sizes and, where the snapshot contains an ETag, the download's ETag. It also rechecks the captured objects' versions and metadata before publishing; a mid-backup change or deletion fails without a verified marker. A file added after the data snapshot is intentionally absent. The database schema, roles and migration history are still captured separately from the data snapshot; avoid running migrations during backup.

**Legacy backups.** Before the per-run format, `lvz:db/<date>` contained that date’s last database bundle and `lvz:storage` was a mutable shared tree. Do not assume a previous version survives there. For a legacy restore, copy those paths to `$restore/db` and `$restore/storage`, then run `node scripts/backup/lvz-backup.mjs verify "$restore"` without an ID. Verification fails if the historical files no longer match that date’s manifest. New runs do not modify those paths.

Into a new Supabase project, following Supabase's restore guide: unzip the three files, then
`psql --single-transaction -v ON_ERROR_STOP=1 -f roles.sql -f schema.sql -c 'SET session_replication_role = replica' -f data.sql -d <new project session pooler URL>`, upload `storage/<bucket>/` back into buckets of the same names, load `migrations.csv` into `supabase_migrations.schema_migrations`, and re-enter the settings listed in PLATFORM.md.

## Rehearsals

- 2026-12-18, fictional data (cloud session): a local Supabase stack with every repository migration, three fictional sign-in accounts, two fictional members and two stored files was backed up, encrypted with rclone crypt, read back, and restored into a second throwaway stack: 166 tables and 2 files matched. A tampered copy (one member row removed, one file changed) failed the check as intended.
- 2026-12-18, real data (GitHub Actions run 50193476236, about 3 minutes): 168 tables and 15 stored files backed up, encrypted to Drive, downloaded again and restored into a throwaway database on the runner; every table had all its rows and every file matched its fingerprint. Two earlier runs that day stopped before reading anything (rclone read the `RCLONE_VERSION` setting as its own flag; the CLI's `--role postgres` needs the full owner role) and were fixed. Every nightly run repeats this check.

- Versioned backup regression checks use fictional files only: `node --test tests/backup-snapshot.test.mjs tests/backup-log.test.ts` (Node 24). The new layout is not verified against production until its first authorized scheduled run completes.
- 2026-12-18, versioned-layout rehearsal (fictional, on the Mac): two same-day attempts used real local PostgreSQL 16 dumps and rclone 1.76.1 crypt against a local folder. Both encrypted copies restored to separate throwaway PostgreSQL databases (3 and 2 catalog rows); the earlier copy retained the old and since-deleted files, and the second excluded the deleted file. Five file references across both attempts used four encrypted blobs. The hosted workflow and Drive were not run for this change.
