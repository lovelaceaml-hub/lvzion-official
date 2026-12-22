# Mother's Love: side-by-side checks, switch day and rollback

One app plan items ml-p08 (side-by-side checks), ml-p09 (rollback plan and visitor warning) and ml-p10 (switch day). Written 2026-12-18 by build thread A2. Every step that touches a hosted database, a release, the old site or Church Display is a named request to the project coordinator, and each run of the copy tool needs Anthony's yes for that run (AGENTS.md, "One-time data moves"). Reading or writing the old database runs on Anthony's Mac, not through the cloud connector, which reaches only lvz.app.

The old site stays the only place to send and review until switch day. lvz.app is a read-only mirror until then.

## 1. Side-by-side checks (ml-p08)

### Getting ready (one named request)

1. Apply `20261218213000_mothers_love`, `20261218223500_mothers_love_tv` and `20261219050000_mothers_love_notices` (after the shared `notification_channels`) to the hosted database and release lvz.app (the TV flag stays unset, so Church Display keeps the old slide).
2. Approve the module. Sending on lvz.app stays **closed**; mode stays Normal.
3. First real copy with the copy tool (`export`, `counts`, `import --dry-run`, `import`, `compare`; see the module guide). `compare` must report `matches: true`. Record the run in the guide.

While the two run side by side:

- Send and review only on the old site. A review action taken on lvz.app on a copied recognition is replaced by the old site's version at the catch-up.
- Hearts given on lvz.app are real and stay (they are lvz.app's own and are never replaced).
- To refresh lvz.app with what happened on the old site since, run `sync` with a new export, then `compare` (each run needs Anthony's yes). Do this at least once before the TV check. If a recognition removed on the old site still has hearts given on lvz.app, both forms of `sync` stop before writing. Resolve the affected recognition and hearts privately before authorizing another run.

### What Anthony and the reviewers check on their phones

Each on their own phone, signed in to lvz.app, while the old site is open next to it. Report what looks wrong; nothing here changes records.

| Where | Check |
|---|---|
| lvz.app/mothers-love | The same recognitions as the old site, newest first; Show older reaches the oldest; hearts counts match the old site (plus any given on lvz.app); "sending is closed" message on Send |
| The nine expressions, Sharing guide | Wording matches the old site word for word |
| Apps, Mother's Love (member page) | Same feed inside the app frame; the sheep button and bottom bar are there |
| Home | The newest recognition shows under Today at a glance |
| Share on a recognition | The picture shows who it thanks, the message and the expressions, never who sent it |
| Manage (reviewers) | Review list, All with search, a recognition's details and history ("Earlier reviewer" for old actions), Insights totals equal the old site's, totals download opens in Excel |
| Manage, Settings (managers) | The TV screen list, seconds and motion; the QR poster prints and its code opens lvz.app/mothers-love/send |
| Phone settings | Light and dark, larger text, Reduce Motion; on the iPhone Duo both screens and sideways |

### The TV next to the old slide

Open `https://lvz.app/mothers-love/tv` full screen in the church TV's browser (or on a second screen beside it) while Church Display still plays the old slide. Check: all 11 screens in the saved order and timing, the QR code scans to lvz.app/mothers-love/send, names and messages match the old slide, Quiet clears names and messages, Reduce Motion on the TV holds everything still, and the song plays only during the Mother's Love turn once it is uploaded to the private `display-media` bucket. The jump to a new recognition is checked on switch day, right after sending opens on lvz.app.

The side-by-side passes when Anthony says so. The reviewers' notes and his answer go into the module guide.

## 2. Visitor warning (ml-p09)

A few days before switch day the old site shows a notice on every page: "Mother's Love is moving to lvz.app/mothers-love on {day}. Anything you send here before then moves with it." It is prepared in the mothers-love repository behind a setting (`NEXT_PUBLIC_ML_MOVING_DATE`), and is live on the old site since 2026-12-18 (mothers-love PR 67, merged with the coordinator's go), showing nothing until the date is set. Setting the date is part of the switch-day named request.

## 3. Switch day (ml-p10, for planning; Anthony approves the day)

1. Close sending on the old site (its admin page), so nothing arrives during the move. Note the time: this is the **switch time**.
2. On Anthony's Mac: `export` a fresh file, `sync --dry-run`, `sync`, `compare` until `matches: true`.
3. Open sending on lvz.app (Manage, Settings). Send one test recognition from Anthony's phone and watch it appear on lvz.app/mothers-love/tv (the arrival jump), then hide it with reason "test".
4. Turn the old site into a redirect to lvz.app/mothers-love (prepared as a separate mothers-love branch for that day).
5. Set `NEXT_PUBLIC_LVZ_MOTHERS_LOVE_TV=native` in Vercel production and release lvz.app, so Church Display plays the new slide. This is the last step.
6. Delete the export files from the Mac. From this moment lvz.app is the only record.

## 4. Rollback (ml-p09)

Nothing sent or hearted on lvz.app is dropped: it is copied back to the old site first.

The same steps apply whenever lvz.app has been open, before or after switch day, because hearts can be given on lvz.app from the side-by-side weeks on (one named request, each copy run with Anthony's yes):

1. In lvz.app's Manage, Settings: close sending and switch to **Neutral**. Neutral stops hearts as well, so nothing new arrives while the copy-back runs. Leave it there until step 5 is done.
2. Use the read-only old-site `export --out <baseline-file>` while the old site is frozen, before the first copy-back attempt. Keep that same baseline for retries. Then `export-back --since <switch time> --out <file>` reads lvz.app (read only): every recognition sent on lvz.app, every copied one changed there after the switch time, and every heart given there (as a one-way fingerprint, never the member). Before switch day, use the time the first copy ran; the file then holds only hearts.
3. `import-back --in <file> --dry-run`, then `import-back --in <file>` writes the old site in one transaction (`OLD_WRITE_DATABASE_URL`, a login that can write the `mothers_love` tables, strict TLS). New ones get the old site's never-expire rule and are counted through its own day-total function; a copied one is updated only if lvz.app holds a newer version. Running it twice changes nothing.
4. `compare-back --in <file> --baseline <baseline-file>` must report `matches: true`. It checks recognition fields, expressions, contributions, hearts and the stored day totals against the frozen baseline plus the copy-back changes. Keep both files owner-only until reconciliation passes, then remove them. If a comparison or copy guard fails, keep sending closed and reconcile the difference before reopening.
5. Remove the old site's redirect (if it was set) and the notice date, and reopen its sending; unset `NEXT_PUBLIC_LVZ_MOTHERS_LOVE_TV` and release lvz.app (Church Display plays the old slide again); set lvz.app's module back to draft.

Not carried back, and why: lvz.app's review history (the old site's history needs an old admin login; it stays in lvz.app and its nightly backup), a heart taken back on lvz.app (it stays on the old site), and a recognition the owner deleted on lvz.app (the history shows each `delete`; repeat it on the old site's admin page).

All of this is rehearsed on made-up records in `tests/mothers-love/mothers-love-copy.test.ts` (copy, switch-day catch-up with lvz.app's own records left alone, copy-back run twice). No rehearsal on real records has run yet; that is the next named request.
