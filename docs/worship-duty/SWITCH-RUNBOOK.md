# Moving Worship Duty to lvz.app

**Proposed, December 24, 2026. Not decided and not scheduled.** The [duty app](https://lv-zion-duties.web.app) stays the only place to change duties until Anthony says yes to this switch. Each real data run, the pause of the duty app, any message to members and any deletion need his own yes as well.

## Proposed date

**Sunday, January 31, 2027**, with a go or no-go on Thursday, January 28.

- No service that day. The last service in the duty app is Saturday evening, January 30. The first in lvz.app is Tuesday, February 2, 7:30 PM.
- Leaders fill a month shortly before it starts. At a month's end, the fewest filled duties are moving.
- January is the full month side by side that the plan asks for (choice C1).

If one condition below is missing on January 28, the switch moves to the next month's end (Sunday, February 28). Nothing is lost by waiting.

## Go or no-go

Run [`scripts/worship-switch-readiness.sql`](../../scripts/worship-switch-readiness.sql) (read only, counts only).

| Condition | Needed | December 24 |
| --- | --- | --- |
| Names matched to members | 0 open | 49 confirmed, 1 left out, 10 open |
| Match list approved by the owner | Yes, after the last change | No |
| Leaders ready | Each of the 9 departments has a leader who has signed in and can manage it | 0 of 9. Only the owner |
| Presiders ready | Everyone presiding in February has signed in and opened a song plan | Not counted |
| Members ready | At least 8 of 10 people with a duty in February have signed in. The leader reaches the others | 1 of 32 people with an upcoming duty; 41 of the 49 matched have a login prepared |
| January side by side | Weekly comparison, no unexplained difference | December 24: 212 upcoming services and 279 duties, 0 differences |
| Tools on live | The switch day migration applied, song and Sheet settings ready | Built and rehearsed, not applied |
| Backup | Nightly backup from that morning, and one restore test on record | Check that day |

8 of 10 is a proposal. Signing in is the condition that decides the date; everything else is work that can be scheduled.

## Before the day

1. **Weekly in January.** Export the duty app (below) and compare. Differences are expected while leaders edit the duty app. Run `refresh` before the monthly check so only unexplained ones are left. Do the dry run of step 6 each time too: it also finds undecided names that only appear in the rosters and settings.
2. **Settle the open names** in **Manage › Match list**. Place members who serve but have no group.
3. **Leaders.** In **Worship Duty › Setup › People**, the owner taps **Approve participation grant** for each leader, then **Approve participation** and **Grant department scheduling** for their department. The leader signs in and opens **Worship Duty › Manage** once.
4. **Requests and song plans.** By Saturday, January 30, leaders answer open change requests and cover asks in the duty app. They do not move. Presiders enter February song plans in lvz.app after the switch.
5. **Duty app release.** Apply the prepared change (`worship-switch/old-duty-app-moved-page.patch` in the project files) after the repository's history rewrite, then release its Functions `ics` and `publicSchedule` by name. Nothing changes for members until the two fields in step 9 below are set.
6. **Song tool.** Install the version with `songData.enabled` on the Mac. Create a new token of 32 or more characters, save it in Vercel as `WORSHIP_SONG_INGEST_TOKEN` and keep the same value ready for the Keychain item `lv-zion-song-ingest`. Never write it in a file or chat.
7. **Sheet copy.** Open the duty Sheet, then **Extensions › Apps Script**, and paste [`google-sheets/Code.gs`](google-sheets/Code.gs). Save a second token in Vercel as `WORSHIP_SHEET_EXPORT_TOKEN` and in the script's properties under the same name. Do not start its timer yet.

## Switch day

Set `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `LVZ_WORSHIP_DUTY_ENABLED=true` for these commands only. Every command below runs as a dry run first. Read the counts, then add `--apply`. Files hold member names: keep them outside Git and delete them afterwards.

`RANGE` is `--from 2026-12-01 --to 2027-12-31`. `ROSTER` stands for `node --experimental-strip-types scripts/worship-roster-holds.mjs`.

| Step | Do | Go on when |
| --- | --- | --- |
| 1 | Stop everything that writes to the duty app: ask leaders to stop editing the Sheet, hold the song tool, wait 15 minutes for the last Sheet import | No new change in the Sheet or the app |
| 2 | Pause the duty app: Firestore document `app/writerPause`, `paused` = `true` ([details](https://github.com/lovelaceaml-hub/worship-duty-app/blob/main/docs/writer-pause.md)) | A test change is refused; reading still works |
| 3 | Export: in worship-duty-app, `functions/scripts/export-firestore-backup.js --project lv-zion-duties --output /private/final.json`. Export twice | Both exports hold the same schedule |
| 4 | `ROSTER refresh --backup /private/final.json RANGE`. Read every line of `serviceChanges`: a service missing from the export would be cancelled here | Each listed service really changed in the duty app; no conflicts ([what they mean](#when-refresh-lists-a-conflict)); `namesNotListed` is 0. If not, add those names in **Manage › Match list** and settle them |
| 5 | `ROSTER compare --backup /private/final.json RANGE` | 0 differences |
| 6 | `node --experimental-strip-types scripts/worship-import.mjs --backup /private/final.json --match-list --place-members`: who takes which duty, departments, defaults, days away, pairs, songs | No unsettled name. A name still open counts as unsettled even if a member is spelled the same |
| 7 | The owner approves the list in **Manage › Match list**, then `ROSTER attach-all` | `blocked` is empty. Otherwise read each reason (a day away, two services at once) and settle it with that member's leader. If it cannot be settled that evening, step 8 opens that member's upcoming duties |
| 8 | `ROSTER release-unmatched`, with `--match-id ID` for each member still blocked: opens upcoming duties whose name was never confirmed, and theirs. Run `attach-all` again for their history. Leaders fill the listed dates. Then compare again. From here on use only `compare`: another `refresh` would lock the opened duties again | Only those dates differ |
| 9 | Point the duty app here: release its Hosting with "maintenance" ticked, and add `moved` = `true` and `movedOn` = `2027-01-31` to `app/writerPause` | The old address shows "Worship duties are now in lvz.app"; an old calendar address holds one note |
| 10 | Song tool: in `config.local.json` set `songData.enabled` to `false` and `lvZion.url` to `https://lvz.app/api/worship-duty/song-ingest`, change the Keychain token, run once | The log says `lvz.app only` and `lv-zion dual-write ON (lvz.app)` |
| 11 | Sheet: run `installHourlyCopy` once. Protect the old tabs | The tab "From lvz.app" matches this week |
| 12 | Stop the old LV Zion app's two duty jobs, `onVercelScheduleWrite` and `worshipVercelReconcile` (choice wd-d06 c, its own yes) | They no longer run |

**Check with real people the same evening:** one member sees their February duties; one leader changes a duty and changes it back; one presider saves a song plan; one member adds the calendar link. On Tuesday, February 2, check the evening's names against the final export, and on Friday check that a song post arrived.

**Members do for themselves:** turn on reminders and add the calendar link in lvz.app. Neither moves. Old calendar links show one note for 30 days (choice wd-d08 b). The Home Screen duty widget needs the new calendar address.

## Going back

Possible at any time. Decide by Wednesday, February 3; after that, more has to be entered again by hand.

1. Ask leaders to stop editing in lvz.app.
2. List what changed here since the switch: `ROSTER compare --backup /private/final.json RANGE`, then the dates in **Schedule**. Re-enter those changes in the duty app after step 3. Song plans and requests made here are read from the screen.
3. Remove `moved`, set `paused` to `false`, and release the duty app without "maintenance".
4. Put the song tool's two settings and its token back. Remove the Sheet timer and the protection.
5. Keep every record in lvz.app. The next attempt starts again at step 4 of the switch: `refresh` never overwrites a duty a member holds. Where the duty app now says something else it stops and lists the date. Run `compare` as well: it also shows duties that leaders gave to someone else here.

`scripts/rollback/worship-switch-day.sql` removes the tools themselves. It is not needed to go back to the duty app.

## When refresh lists a conflict

It lists dates and duties, never names, and changes nothing until the list is empty.

| Kind | Meaning | Do |
| --- | --- | --- |
| `cancelled-here` | Someone cancelled this service in lvz.app; the duty app still has it | Agree which is right. Cancel it in the duty app too and export again |
| `time-taken` | Another service here already has that time | Change or cancel the other one in **Church services** |
| `held-duty-does-not-fit` | The new kind of worship has no place for a duty already copied | Empty that duty or correct the kind in the duty app, then export again |
| `already-attached`, `assigned-here`, `service-gone-with-members`, `service-moved-with-members` | A member already holds a duty there in lvz.app | Only after step 7, or on a second attempt. Make the change by hand in one of the two apps |

If a member still cannot be matched because a service was cancelled in lvz.app after the last refresh, cancel it in the duty app too, export and refresh again before step 8. If the run stops with "Review the existing shared service first", a church service here already has the time of a new one: settle it in **Church services**.

## What was rehearsed

`tests/worship-duty/worship-switch-day-database.test.ts` runs steps 4 to 8 and the way back through the real scripts on made-up members: a changed name, an emptied duty, a moved, a cancelled and a new service, an unmatched name, a service that comes back, one given another label, times that shift along, one cancelled here, a name not on the list, a late change after the switch, and access refused to members. A separate reviewer read the database change on December 24; what it found is fixed and tested. `tests/worship-duty/worship-sheet-export.test.ts` covers the Sheet copy. The duty app change and the song tool change have their own tests in those repositories.

**Not rehearsed:** the real export through steps 4 to 8 on a private copy, the Sheet script in Google, the song tool on the Mac against lvz.app, and any real member's phone. Do the first one by January 21, with Anthony's yes for using a copy of the real data.
