# Morning Prayer: switch to lvz.app for 2027

The separate Morning Prayer Gathering app (lv-wm-prayer) has no dates after 2026-12-31. From Monday 2027-01-04 the Work Mission gatherings run from lvz.app (plan choices ov-d08 and, until Anthony answers them, the recommended options of mp-d03 to mp-d08 in the One app plan page). This is the order of work on and before switch day. Every step marked **Anthony's yes** waits for his yes for that step.

Rehearsed on fictional data: `tests/morning-prayer-2027-database.test.ts`, test "switch rehearsal", runs steps 3 to 7 on a disposable database with a whole fictional 2027 year (261 weekdays, 5 PWP weeks) through the same file reader the app uses, and checks a member's Home for the week of January 4. The real run on lvz.app has not happened.

## Before switch day

1. **Release (Anthony's yes).** Apply the hosted migrations in this order, each once, then release the app to https://lvz.app:
   `20261218133100_morning_prayer_date_details`, `20261218143100_morning_prayer_import` (steps 1 to 3, `20261218100000`, `20261218110000` and `20261218123100`, were applied and released on 2026-12-18).
   Re-read the hosted migration list first and reconcile `docs/HOSTED-MIGRATION-LEDGER.json`. Check after: the module is approved, the series is enabled, an ordinary member's Home lists `join_gathering` and `view_materials`.
2. **Sign-ins.** On 2026-12-18 only 4 of 75 active members could sign in, and Anthony said no to sending invitations for now. So the switch does not depend on them: a coordinator assigns hosts (a host who cannot sign in, or a name only, counts as confirmed), and members who cannot sign in keep joining with the Zoom link they already use. Members who can sign in see everything in lvz.app. Invitations, when Anthony says yes, only add people.
3. **Zoom link (Anthony).** Without invitations, keep the current link and passcode at the switch: a new passcode would lock out every member who cannot sign in. Change the passcode (mp-d06) only once most members can sign in. Then in Manage, Meeting link: set the joining window (for example 30 minutes before) and save the **Recurring Zoom link** with the box ticked. The link lives only in Vault; it never goes in a file, chat or Git.
4. **Schedule file (Anthony's yes for loading real dates).** Get the 2027 Schedule sheet as CSV (Date, Host, Event, Daily Reading, Chapter Link, Chapter Title). In Manage, Schedule, **Import the year's schedule**: choose the file, fix anything listed under problems, **Review**. Check the counts (all New the first time), every name only, every "two members share this name" row and the dates that would lose a host. Tick the box and **Save the schedule**. If a part stops (or members changed since the review), the parts before it stay saved; review the file again and save the rest (saved dates show as Already the same).
5. **PWP file (same yes).** Get the PWP sheet as CSV (Month, Week, Date, Weekly PWP #1 and #2, Monthly PWP #1 to #3). In Manage, Materials, **Import PWP weeks**: choose the file, check the weeks and the left-out list, tick, **Save as drafts**, then **Publish all checked drafts**.
6. **Readings.** The schedule file carries each date's reading and watv.org link. Links to any other site are left out and listed.
7. **Check as a member.** Sign in as an ordinary member (or ask one): Home shows the PWP week for today and the next gathering with its host and reading; Schedule shows January 2027.

## Switch day, Monday 2027-01-04

- Before 7:00 AM: open lvz.app as a member inside the joining window and press **Join the gathering**. It must open the gathering's Zoom meeting.
- Tell members where to go (message text drafted for Anthony; sending it needs his yes).

## After the switch

- The old app: any change (a notice that it moved, taking the roster file offline, turning off its scheduled posts) needs Anthony's yes for each step. Its repository is already private (2026-12-18). The roster file is still served by the old site until it is taken offline.
- Outside jobs that read the old app: the GroupMe prayer post (repository wm-groupme-prayer-post, not attached here) and the Zoom attendance helper in church-announcements. They keep reading the old app until changed.
- Not built yet: attendance (mp-d05).
- Each new year: export that year's sheet and run steps 4 to 7 again. Importing the same file twice changes nothing; dates changed in the app are kept and listed.

## If something goes wrong

- A wrong import: fix single dates in Manage (host, event and reading, app day, cancel). Imported dates are never deleted by a later import, and a re-import never overwrites a date changed in the app.
- Join does not open: in Manage, Meeting link, check the joining window and save the recurring link again. One date can use its own link or be stopped.
- Code rollback: redeploy the previous Vercel production deployment. The migrations only add columns and functions; data entered stays.
