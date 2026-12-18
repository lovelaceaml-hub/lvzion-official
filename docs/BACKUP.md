# Nightly backup

Anthony's choice on 2026-12-17 (one app plan, decision ov-d05): "Nightly cloud backup, encrypted, to Google Drive". It runs in the cloud with the Mac off, covers the database, sign-in records and stored files, is restored as a test, and only Anthony can open it. It comes before any data from the other church apps moves into lvz.app.

## What runs

| What | Detail |
|---|---|
| When | Every night at 2:23 AM Pacific (10:23 UTC), and on demand from the **Nightly backup** workflow's **Run workflow** button |
| Where it runs | GitHub Actions, [.github/workflows/backup-nightly.yml](../.github/workflows/backup-nightly.yml), using [scripts/backup/lvz-backup.mjs](../scripts/backup/lvz-backup.mjs). The dumps are Supabase's own `supabase db dump` scripts, run as the read-only `lvz_backup` login (without the CLI's `--role postgres`) in the Supabase Postgres 17 image |
| What it copies | The whole Supabase database for `otecqlkqirncotytbfns` in Supabase's own backup format (roles, schema, data, including sign-in records in `auth` and file records in `storage`), the migration history, and every stored file (`display-media`, `concert-media` and any later bucket) |
| Where it goes | Anthony's Google Drive, folder **lvz.app backups**, encrypted (file contents and file names) with rclone's crypt format |
| Restore check | Every run downloads that night's encrypted copy back from Drive, restores it into a throwaway database on the GitHub runner (never production), and checks that every table came back with all its rows and every stored file matches its fingerprint. The run fails if anything is missing |
| Kept | Every night's database copy is kept under `db/<date>`; stored files are added to `storage/` and never deleted from the backup. Nothing is pruned (about 21 MB of database and 309 MB of files on 2026-12-18, well inside Drive's free 15 GB) |
| Cost | $0: GitHub Actions is free for this public repository, Google Drive's free space is enough, no paid service is used |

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
rclone lsf lvz:db                          # one folder per night
rclone copy lvz:db/2026-12-18 ./restore/db # roles.sql.gz, schema.sql.gz, data.sql.gz, migrations.csv, manifest.json
rclone copy lvz:storage ./restore/storage  # stored files by bucket
```

(`lvzbackup` is the rclone Drive remote made during setup.) To check a copy without touching anything hosted: `node scripts/backup/lvz-backup.mjs verify ./restore` (needs Docker; it starts a throwaway local Supabase and refuses any other target).

Into a new Supabase project, following Supabase's restore guide: unzip the three files, then
`psql --single-transaction -v ON_ERROR_STOP=1 -f roles.sql -f schema.sql -c 'SET session_replication_role = replica' -f data.sql -d <new project session pooler URL>`, upload `storage/<bucket>/` back into buckets of the same names, load `migrations.csv` into `supabase_migrations.schema_migrations`, and re-enter the settings listed in PLATFORM.md.

## Rehearsals

- 2026-12-18, fictional data (cloud session): a local Supabase stack with every repository migration, three fictional sign-in accounts, two fictional members and two stored files was backed up, encrypted with rclone crypt, read back, and restored into a second throwaway stack: 166 tables and 2 files matched. A tampered copy (one member row removed, one file changed) failed the check as intended.
- 2026-12-18, real data (GitHub Actions run 50193476236, about 3 minutes): 168 tables and 15 stored files backed up, encrypted to Drive, downloaded again and restored into a throwaway database on the runner; every table had all its rows and every file matched its fingerprint. Two earlier runs that day stopped before reading anything (rclone read the `RCLONE_VERSION` setting as its own flag; the CLI's `--role postgres` needs the full owner role) and were fixed. Every nightly run repeats this check.
