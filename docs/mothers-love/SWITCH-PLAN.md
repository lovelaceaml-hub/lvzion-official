# Mother's Love switch receipt and rollback

Anthony approved immediate handover. The final copy at **2026-12-22 00:45 UTC** found no differences. LVZ accepts new recognitions and reviews. The original site is closed to submissions. Its home, recognize and expressions pages redirect to LVZ. The original archive and TV remain accessible.

The native Church Display slide and private campaign song are live. All 11 screens completed the release check with no audio or feed failures. Physical TV playback and phone checks remain outstanding. The coordinator is tracking removal of the obsolete TV fallback separately.

See the [module guide](README.md#one-time-copy-slice-5) for final totals and copy-tool commands.

## Rollback (ml-p09)

Copy back LVZ activity before reopening the original writer. Each run needs Anthony’s approval through the coordinator.

1. In lvz.app's Manage, Settings: close sending and switch to **Neutral**. Neutral stops hearts as well, so nothing new arrives while the copy-back runs. Leave it there until step 5 is done.
2. Use the read-only old-site `export --out <baseline-file>` while the old site is frozen, before the first copy-back attempt. Keep that same baseline for retries. Then `export-back --since <switch time> --out <file>` reads lvz.app (read only): every recognition sent on lvz.app, every copied one changed there after the switch time, and every heart given there (as a one-way fingerprint, never the member).
3. `import-back --in <file> --dry-run`, then `import-back --in <file>` writes the old site in one transaction (`OLD_WRITE_DATABASE_URL`, a login that can write the `mothers_love` tables, strict TLS). New ones get the old site's never-expire rule and are counted through its own day-total function; a copied one is updated only if lvz.app holds a newer version. Running it twice changes nothing.
4. `compare-back --in <file> --baseline <baseline-file>` must report `matches: true`. It checks recognition fields, expressions, contributions, hearts and the stored day totals against the frozen baseline plus the copy-back changes. Keep both files owner-only until reconciliation passes, then remove them. If a comparison or copy guard fails, keep sending closed and reconcile the difference before reopening.
5. Remove the old site's redirect (if it was set) and the notice date, and reopen its sending; coordinate a compatible Church Display release before changing the TV source. Verify that the selected release still supports the intended source.

Not carried back, and why: lvz.app's review history (the old site's history needs an old admin login; it stays in lvz.app and its nightly backup), a heart taken back on lvz.app (it stays on the old site), and a recognition the owner deleted on lvz.app (the history shows each `delete`; repeat it on the old site's admin page).

The copy, catch-up and copy-back tests in `tests/mothers-love/mothers-love-copy.test.ts` use fictional records. The approved production move was independently reconciled.
