# Moving Morning Prayer Gathering into LV Zion Official

Written 2026-12-16 from code, not from a live check. Paths marked **LVZ** are in this repository. Paths marked **MPG** are in `morning-prayer-app` (commit `933f10d`). Paths marked **GM** are in `wm-groupme-prayer-post`, read at `origin/main` (`ea2f04c`); the local checkout was 4 commits behind and does not contain the newest Cloud Functions.

Anthony decided on 2026-12-16 that this app joins LV Zion Official. That replaces the "no other app" rule in `AGENTS.md` for bringing in these features. LV Zion Official must still have no runtime link to the old app once the switch is done.

## In short

1. LV Zion already has most of this app: schedule, hosting requests, approvals, materials, a protected Zoom link, and hosting turns in My Week. Extend that module; do not copy the old code.
2. It is not ready for members yet. In the code, an ordinary member gets no Join button and no Materials, the old app's Zoom link format is refused, and the owner cannot be made a host.
3. Still to build: one recurring Zoom link, daily reading links, event labels, importing the schedule and PWP, and attendance.
4. The old app still has open database writes. Anyone on the internet can change its schedule, approvals, requests and PWP card, and can read its Zoom link.
5. Do it in seven small pull requests, rehearse beside the old app, then switch on a Monday with the 2027 schedule. Keep the old app ready to come back for two weeks.

## What it does today

Plain JavaScript in one file (`app.js`), Firestore for data, an anonymous sign-in for every browser, and Cloud Functions owned by the GM repository.

**Roles.** There are only two. A *member* picks a name from the roster and enters a 6-digit PIN. The *admin* (Anthony) enters a separate 6-digit PIN, good for 7 days. The roster also stores `leader` and `assistant`, but `app.js` never uses them for permission.

| Screen | Feature | Source (MPG unless marked) |
|---|---|---|
| Entry | Pick a name by team, create or enter a PIN, switch person | `renderIdentityPicker`, `renderPinGate` in `app.js`; GM `functions/mpg-members.js` (`createPin`, `verifyPin`, `signOut`) |
| Home | Greeting with first name and date | `renderHome` |
| Home | PWP card: current month, week buttons opening on the current week, two weekly activities, "About this month" with quote and activity | `renderPwpCard` |
| Home | Reminder bar linking to wm.watv.org to record the PWP card | `renderHome` |
| Home | Large card for today or the next gathering: host, reading, reading link, volunteer. **Join Zoom** shows all day on the day | `renderHeroCard`, `heroTarget` |
| Home | Monday to Friday strip; tap a day for details | `renderWeekStrip`, `chipHtml` |
| Schedule | Month grid, day details, list grouped by week, special-event labels | `renderSchedule`, `renderMonthGrid`, `dayDetailHtml`, `dayRowHtml` |
| Schedule | Open dates for this month and next month, choose several, send together | `renderOpenDatesCard`, `submitRequests` |
| Me | Profile and team, gatherings attended this month, next hosting date | `renderMe` |
| Me | Attendance calendar: tap to mark yourself; days from the Zoom report are locked | `renderAttendanceCard`; GM `functions/mpg-members.js` (`markAttendance`) |
| Me | Hosting dates (6 weeks, then all), request a change with an optional reason, cancel, last 10 requests | `renderMe`, `resolveRequest` |
| Manage | Approve or decline. Approving a volunteer declines the others for that date; approving a change reopens it | `renderManage`, `approveRequest`, `writeRequestDecision` |
| Manage | "Copy back to the sheet": approvals not yet typed into the Google Sheet | `unappliedOverrides`, `removeOverride` |
| Manage | Four Google Sheet links, Sync now, Zoom link, PIN reset, admin PIN change | `renderManage`; GM `functions/mpg-members.js` (`mpgAdmin`) |
| Manage | Schedule hosts whose names match nobody on the roster | `renderManage` |
| All | Live updates, offline viewing, home screen install | `initFirebase`, `sw.js`, `manifest.json` |

Other facts that shape the move:

- The Google Sheet is the source of truth. An approval in the app is stored as an *override* that wins over the Sheet until the Sheet says the same thing (`effectiveHost`).
- Two special host values are not people: `VOLUNTEER` (open date) and `PRAY DAILY APP` (no live gathering).
- The bundled `seed-data.js` (from July 2026) has 261 weekday dates from January 1 to December 31, 2026: 36 Pray Daily days, 22 open dates, 19 event labels, a reading on every date and 218 reading links, all to watv.org sites. It also has 53 PWP weeks. Live data will differ. **Nothing in the code covers 2027.**
- No push notifications. `mpg_tokens` is reserved but unused. Nobody is told when a request arrives or is answered.
- `docs/IMPLEMENTATION.md` is mostly right, but its deploy warning names only two Functions. There are five.

### Is the old database still open to writes?

**Yes, partly.** The claim is still true for four places, going by `firestore.rules` and `docs/HANDOFF.md` (which says these rules went live December 16). The live rules were not read.

| Data | Read | Write |
|---|---|---|
| `mpg_schedule`, `mpg_overrides`, `mpg_requests` | Anyone, no sign-in | **Any browser** after the automatic anonymous sign-in: create, change or delete, no content checks |
| `mpg_app/pwp` | Anyone | **Any browser** |
| `mpg_app/settings` (Zoom link and Sheet links) | **Anyone, no sign-in** | Closed |
| `mpg_members` (names, teams, attendance) | Any browser after anonymous sign-in | Closed |
| PIN, session and lockout collections | Closed | Closed |

So the PIN and admin checks on requests and approvals are only in the page. A person with the public web address could approve their own request, change a host or empty the schedule. The December work closed PINs, settings and the member list, not this. The Zoom link with its passcode is also written in `app.js`, which the site serves publicly, and in GM `functions/index.js`.

## What LVZ already has

| Feature | State | LVZ path and what is different |
|---|---|---|
| Real sign-in instead of name and PIN | There | `lib/server/supabase.ts`; each request acts as the signed-in member |
| Schedule, week and month views, day details | There | `components/morning-prayer/ScheduleTab.tsx`, `MorningPrayerVolunteer.tsx`, `GatheringDetail.tsx` |
| **Member sees Join and Materials** | **Broken in code** | `mpg_private.live_home` (migration `20261015004856`) lists only explicit grants. The open-access change in `20261024170000` updated `allowed()` but not this list, so a member without a grant gets an empty list and `MorningPrayerLive.tsx` hides both. The database test only checks that the page data is an object |
| Zoom link | Partly | One link per date, encrypted in Vault (`meeting_settings`, `live_join`). No recurring link, so it needs about 260 entries a year |
| **The current Zoom link format** | **Refused** | The link in the old code has a dot in its `pwd` value. `meeting_settings`, `live_join` and `app/api/morning-prayer/join/route.ts` allow only letters, digits, `_` and `-` |
| Join timing | Different | At most 30 minutes before the start until the end time. The old app allows all day and has no end time |
| Volunteer for one or several dates | Partly | Up to 12, shown month only. Needs a host grant plus a separate eligibility step per person; the old app lets every member ask |
| **Owner as host** | **Missing** | `owner_access_command` refuses to change the owner, so the owner can never be eligible. Anthony hosts regularly in the 2026 starter schedule |
| Host without a login | Missing | `eligible()` needs an enabled account. There is nowhere to keep a name for someone not in LV Zion |
| Who sees host names | Different | Only the same group and managers; others see "Assigned host" (`workspace`). The old app shows everyone |
| Request a change | Partly | There, but `MeTab.tsx` always sends an empty reason. The server accepts 200 characters, and My Week already sends one |
| Withdraw, approve, decline | There | `command_legacy_impl`. Competing requests are closed automatically. Nobody approves their own |
| Confirm hosting, change time, cancel, restore, history | There, new | Not in the old app. `ManageTab.tsx`, `MorningPrayerOperations.tsx` |
| Pray Daily days | There | `kind = 'app_day'` |
| Special-event label on a date | Missing | No column |
| Daily reading with a link | Partly | A reading must be written as a material, published and linked by hand. `check_material` refuses any web address |
| PWP weeks | Partly | Title, summary and items fit, entered one at a time. `MorningPrayerLive.tsx` always opens week 1, not the current week. Activities are not on Home |
| PWP reminder link | Partly | At the bottom of `MaterialsTab.tsx`, not on Home |
| My hosting dates and My Week | There, better | `MeTab.tsx`, `lib/my-week/use-my-week.ts`, `components/my-week.tsx` (confirm, "I can't make it", calendar file) |
| Attendance and monthly count | Missing | Listed as "not included" in `docs/morning-prayer/README.md` |
| Load a schedule from a Sheet | Missing | Add one date, or a run of weekdays without hosts or readings. Future dates only, 62 at a time, 180 days ahead |
| Unmatched host report, copy back to the Sheet | Missing | Covered by the import review below. Copy back ends when LV Zion is the master |
| Evening GroupMe post | Missing | Paused since 2026-09-14 in the old setup |
| Live updates | Close enough | Refreshes every 30 seconds and on focus |
| Offline viewing | Not offered on purpose | `public/sw.js` never stores member data |
| Little Assistant | There, switched off | `lib/assistant/areas.ts` |

## Recommended fit

Keep one app, **Morning Prayer**, at `/modules/work-mission-prayer`. Add what is missing to it. Do not add a second tile or a copy of the old screens.

- **LV Zion becomes the master schedule at the switch.** The Sheet becomes something a manager can import, with a review step, not a background sync. This removes the 30-minute job, the published Sheet links and the copy-back chore.
- **Members arrive with their LV Zion account.** Names, PINs and teams do not come across. Teams are replaced by LV Zion groups.
- **One recurring Zoom link** in Vault for the series, with the existing per-date link as an exception.
- **Screens stay in the December 2026 design** (`AGENTS.md`, `docs/design/redesign-2026-12/LVZ-APP.md`). Home order: next gathering with Join, this week, PWP with the current week open, then the PWP card link. Use `components/ui-kit.tsx` and the existing tokens. No Daybreak colors and no emoji.
- **Keep the stronger rules**: series lock, version check, request ID, audit, private tables, actor taken from the session.

## What to copy, rewrite or leave

| Old file or part | Action | Where it goes in LVZ |
|---|---|---|
| `app.js` `parseCSV`, `parseSheetDate`, `headerIndex`, row rules in `syncSchedule` and `syncPwp` | Copy the logic, rewrite in TypeScript | new `lib/morning-prayer/import.ts` |
| GM `functions/mpg-members.js` `parseAttendanceFlat`, `parseAttendanceGrid` | Copy the logic, rewrite | same file |
| `app.js` `hostKey` | Copy the rule only (drop a one-letter title, collapse spaces, ignore case) | `lib/morning-prayer/import.ts` |
| `HOST_ALIASES` in `app.js` and both GM files | **Do not copy.** It holds real names | entered once in the import review, stored in the database |
| `tests/app.test.mjs`, GM `test/mpg-members.test.js` | Reuse the cases with made-up people | new `tests/morning-prayer-import.test.ts` |
| `renderPwpCard`, `renderWeekStrip`, `renderAttendanceCard` | Rewrite the behavior | `HomeTab.tsx`, new `AttendanceCard.tsx` |
| Requests, approvals, schedule views | Leave; LVZ has them | |
| PIN screens, `mpgMember`, `mpgAdmin` PIN actions | Leave; replaced by accounts | |
| `index.html`, `icon.svg`, `manifest.json`, `sw.js`, `docs/design-daybreak/` | Leave | |
| `seed-data.js`, `tools/build-seed.py` | Leave; real names, never commit here | |
| `firebase-config.js`, `firestore.rules`, workflows | Leave until retirement | |
| GM `composePost` and mention matching | Leave unless Anthony wants the post back | possible later `lib/morning-prayer/groupme.ts` |

LVZ files that will change: `components/morning-prayer/` (`MorningPrayerLive`, `HomeTab`, `ScheduleTab`, `MorningPrayerVolunteer`, `GatheringDetail`, `MeTab`, `ManageTab`, `MorningPrayerOperations`, `shared.ts`), `lib/morning-prayer/domain.ts`, `app/api/morning-prayer/join/route.ts`, new migrations, and the Morning Prayer tests. Never edit an applied migration.

## Data mapping

All target tables are in the private `mpg_private` schema. **New** means a later migration must add it.

| Firestore | Target | Notes |
|---|---|---|
| `mpg_schedule/{date}.date` | `occurrences.original_date`, `local_date` | One row per date already enforced |
| (fixed 7:00 AM) | `occurrences.starts_at`, `ends_at`, `timezone` | Use `lib/las-vegas-time.ts`. The old app has no end time |
| `.host` = a person | `occurrences.host_id`, also `source_host_id` | After name review |
| `.host` = a person not in LV Zion | `occurrences.host_label` **new** | Name only, never both with `host_id` |
| `.host` = `VOLUNTEER` | `kind = 'gathering'`, no host | Shows as Host needed |
| `.host` = `PRAY DAILY APP` | `kind = 'app_day'`, no host | |
| `.event` | `occurrences.event_label` **new** | Up to 60 characters |
| `.reading`, `.readingTitle` | `occurrences.reading_ref`, `reading_title` **new** | On the date itself, not 261 materials |
| `.readingUrl` | `occurrences.reading_url` **new** | Only `https` on `watv.org` or its subdomains |
| `mpg_overrides/{date}.host` | Merged into the host before import | The override wins. Afterwards it is ordinary history |
| `mpg_requests` | Not imported | Answer them all before the switch. Notes may be personal |
| `mpg_app/pwp.weeks[]` | `materials` (`pwp-YYYY-MM-week-N`) and `material_versions.body` | Theme to `title`, quote to `summary`, two weekly and one monthly activity to `items`. All 53 starter weeks fit the limits |
| `weeks[].startDate`, `endDate` | `materials.starts_on`, `ends_on` **new** | Lets Home open the current week |
| `mpg_members/{slug}.attended` | `attendance` **new**, `source = 'self'` | |
| `.attendedZoom` | `attendance` **new**, `source = 'zoom'` | Members cannot change these |
| `.name`, `.team`, `.role`, `.active` | Not imported | Used once for matching |
| `mpg_app/settings.zoomUrl` | Vault, through `series.default_vault_secret_id` **new** | Entered by Anthony in the app, never by a script |
| Sheet links | Not stored | |
| `mpg_pins`, `mpg_private`, `mpg_sessions`, `mpg_limits`, `mpg_tokens`, `mpg_sent` | Never export or import | |

Imported rows use the existing `occurrences.origin = 'reference'`.

**Matching names to accounts.** The old app has a name and a slug, no email or phone. LV Zion's own rule is that names alone never establish identity (`docs/ORGANIZATION-WORKFLOW.md`), so:

1. Clean the name (drop the one-letter title, spaces, case) and compare it with `public.members.display_name`.
2. One match is only a suggestion. None or several need a choice.
3. A manager confirms every distinct host once: this member, name only, or open. The starter data has 24 host names, 3 of them not on its own roster.
4. Save the choice in **new** `mpg_private.host_names` (series, cleaned name, member, confirmed by, when) so later imports reuse it.
5. Link attendance only to a confirmed member. Skip and count the rest. Never create a member from this import.

Watch for someone who was imported on 2026-10-24 and later signed up by themselves: they may have two member records. Settle that in Members first, or their dates will attach to the wrong one.

**History worth keeping.** Bring 2026 dates, hosts, event labels and readings (they give attendance its total), the 2026 PWP weeks, and each matched member's own attendance. Leave old requests, approval details and PINs in the backup. Past dates cannot go through `bulk_schedule`, which refuses them, so the import needs its own function.

**Private.** Attendance shows where a person was each morning: show it only to that member. Request reasons stay between the member and reviewers. Backups hold names, so they belong in Drive `Automation/Backups`, never Git.

## Outside services, jobs and secrets

Names only. No values belong in this repository.

| Service | Today | After the switch |
|---|---|---|
| Firebase project `lv-wm-prayer` | Hosting, Firestore, anonymous sign-in, 5 Functions | Retired after the waiting period |
| Google Sheets | Schedule, PWP and roster links, plus attendance, published as CSV | Optional import files. Unpublish when retired |
| Zoom | Public settings field, plus copies in code | Vault only |
| Zoom attendance | Zoom report, Drive CSV, attendance Sheet, then **Sync now** in Manage. Uses a LaunchAgent on the Mac named `com.anthony.zoom-reports` and an Apps Script | The Sheet chain can continue. A manager uploads the CSV to LV Zion |
| GroupMe | `GROUPME_BOT_ID`, `GROUPME_ACCESS_TOKEN` in Google Secret Manager. Job paused | Stays off; remove at retirement |
| Push | None | None. My Week covers hosts |
| wm.watv.org | Plain link | Same plain link |
| Deploy accounts | MPG secret `FIREBASE_SERVICE_ACCOUNT` and variables `GCP_RULES_WIF_PROVIDER`, `GCP_RULES_DEPLOY_SA`; GM secret `FIREBASE_SERVICE_ACCOUNT` | Remove at retirement |

LV Zion needs **no new secret and no new scheduled job** for the recommended plan.

### What the GroupMe project does, and what breaks

That repository owns all five Functions in the shared Firebase project. Its deploy guard (`.github/scripts/deploy-guard.sh`) requires `index.js` to export exactly those five.

| Function | What it does | At the switch |
|---|---|---|
| `wmScheduleSync` | Every 30 minutes, 7:00 AM to 10:30 PM. Reads the Sheets. Updates hosts, events and readings from 3 days back to 10 days ahead, deletes dates missing from the Sheet, clears matching overrides, refreshes all PWP weeks | Nothing in LV Zion breaks, because it never reads Firestore. But this job keeps changing the old app, and **closing the Firestore rules does not stop it**: it bypasses them. Pause its scheduler job separately. Do not re-point it |
| `wmGroupmePost` | 7:00 PM post with tomorrow's host, reading, PWP and Zoom details. **Paused** | If resumed after the switch it would post **old hosts**, because approvals made in LV Zion never reach Firestore. Keep it paused |
| `wmGroupmePostPreview` | Private preview of that post | Goes stale. Remove with the post |
| `mpgMember` | PINs and tap-to-mark | Only the old app may call it. Retire with it |
| `mpgAdmin` | Settings, PIN resets, roster and attendance sync | Same |

Two more things to know:

- Dates further than 10 days out are refreshed only when somebody opens the old app: each browser also syncs the whole Sheet into Firestore (`syncSchedule`). Pausing the job alone is therefore not a freeze. The rules must close too.
- If the evening post is wanted again, build it in LV Zion from LV Zion data. It would need both GroupMe secrets in Vercel and a sender. `vercel.json` has one daily job in UTC, so 7:00 PM Pacific moves by an hour when the clocks change. Changing the Zoom passcode also means changing the copies written in GM `functions/index.js`.

## Build order

Seven pull requests here, then retirement in the old repositories. Migration names take the next free timestamp. Read `docs/HOSTED-MIGRATION-LEDGER.json` before applying anything, and record each one there. Every pull request updates `docs/morning-prayer/README.md`. Standard checks: `node --experimental-strip-types --test tests/morning-prayer*.test.ts`, `npm run test:morning-prayer:browser`, `npm run typecheck`, `npm run build`. Use made-up people.

**PR 1. Let ordinary members in (worth releasing by itself)**
- Files: migration `morning_prayer_member_view` replacing `live_home` so the capability list comes from `mpg_private.allowed()` for all eight capabilities; `supabase/tests/open_access_group_placement.sql`; `AGENTS.md` (record the 2026-12-16 decision).
- Tests: a member with no grant gets exactly view, join and read; the owner gets all eight; a signed-out visitor gets nothing. Browser: the member sees Materials, and Join inside the window.
- Done when: the hosted function matches, and a real member who is not the owner sees both.

**PR 2. One recurring Zoom link**
- Files: migration `morning_prayer_series_meeting` (series link in Vault; `join_ready`, `live_join` and `live_home` use the date's own link, else the series link; allow a dot in `pwd`); `join/route.ts`; `meeting/route.ts`; `MeetingAccess` in `MorningPrayerOperations.tsx`.
- Tests: dotted link accepted; look-alike hosts, extra parameters and other paths refused; the link never appears in page data, errors, receipts or audit; unconfirmed, cancelled and Pray Daily dates never join; revoking works at once; `npm run test:morning-prayer:races`.
- Done when: the link is saved once and every confirmed date can be joined in its window.

**PR 3. Hosting that fits how the church works**
- Files: migration `morning_prayer_hosting_rules`; `domain.ts`; `MeTab.tsx`; `MorningPrayerVolunteer.tsx`; `ManageTab.tsx`.
- Rules: any active placed member with an account may ask; a manager can pause a person (`host_eligibility.enabled = false`); a manager may assign an active member who has no login yet, or a name only; the owner may host and may assign himself; self-approval stays refused; all signed-in members see host names. Open dates cover this month and next. Request a change gains an optional reason.
- Tests: each rule, plus an Unassigned member and a paused member refused. `tests/my-week.test.ts` still passes.
- Done when: a fictional member can ask, be approved, confirm and ask for a change, and the owner can be assigned.

**PR 4. Event, reading and PWP on the page**
- Files: migration `morning_prayer_date_details` (the new `occurrences` and `materials` columns and their checks); `HomeTab.tsx`, `GatheringDetail.tsx`, `ScheduleTab.tsx`, `ManageTab.tsx`, `shared.ts`.
- Tests: link allowlist, length limits, current week chosen across month and year ends, empty states, phone screenshots at 390px in light and dark.
- Done when: a member sees today's host, reading link and this week's PWP without leaving Home.

**PR 5. Import with a review step**
- Files: `lib/morning-prayer/import.ts`; `app/api/morning-prayer/import/route.ts`; new `components/morning-prayer/ImportPanel.tsx` in Manage; migration `morning_prayer_import` (`host_names`, plus an `import_schedule` function allowing past dates, at most 62 rows a call).
- Flow: choose a CSV file, see new, changed and unchanged dates, settle unknown hosts, then save. Keep the old safety stops (30 schedule rows, 10 PWP weeks). A date missing from the file is listed, never deleted. A date changed in LV Zion since the last import is a conflict to decide, never overwritten silently. PWP saves as checked drafts that a publisher publishes together.
- Permissions: `manage_schedule` for dates, `edit_materials` and `publish_materials` for PWP.
- Tests: importing twice changes nothing; override beats Sheet; duplicate names; malformed files; time change days; leap day; a member is refused.
- Done when: a fictional year of 261 dates and 53 weeks loads, and a second run reports zero changes.

**PR 6. Attendance**
- Files: migration `morning_prayer_attendance` (one row per member, date and source; member-only read and self-mark; manager upload); `app/api/morning-prayer/attendance/route.ts`; new `AttendanceCard.tsx`; `MeTab.tsx`.
- Rules: mark only past or present live gatherings; Zoom marks are locked; an upload replaces only Zoom marks, only for months in the file, and refuses fewer than 5 marks. No rankings and no list of who was absent.
- Tests: one member can never read another's; the count matches the old calendar for the same fictional month.
- Done when: a member sees their own month and can mark a day.

**PR 7. Rehearsal and instructions**
- Files: `docs/USER-MANUAL.md`, `docs/HANDOFF.md`, `docs/morning-prayer/README.md`, and a short runbook in this file. No real data in Git.
- Done when: a rehearsal import has been compared with the old app for two weeks of dates, and Anthony and one other host have each joined a real gathering on a phone.

**Later, in the old repositories, each with Anthony's separate yes:** the read-only rules and moved notice (MPG), then removal of the Functions (GM).

## Switch-over and way back

**Before.** Confirm every host for the next six weeks can sign in to lvz.app; this is the biggest practical risk. Invite those without a login. Tell members the date, the address and that their PIN will no longer be used.

**The switch** (a Friday afternoon, after that morning's gathering):

1. Answer all pending requests in the old app. Copy approved changes into the Sheet, or carry the overrides into the import.
2. Save a Firestore export of schedule, overrides, requests, PWP and members in Drive `Automation/Backups`. Leave out PIN and session collections.
3. Pause the `wmScheduleSync` scheduler job. Check that the GroupMe job is still paused.
4. Release rules that make every old collection read-only (the old app's separate "Firestore rules release" button). This also stops open phones from syncing.
5. Run the final import. Compare the number of dates, open dates, Pray Daily days and hosts for the next six weeks.
6. Confirm the dates. Enter the Zoom link in LV Zion.
7. Release a "We moved" page on the old address with a link to https://lvz.app/modules/work-mission-prayer, and raise `CACHE` in the old `sw.js`. Its service worker asks the network first, so online phones see it on their next open.
8. On Monday, watch the first gathering from a member's phone. Have the Zoom link ready to share by hand.

**Way back, for two weeks.** Roll back the old Hosting release, restore the previous rules from the Firebase history and resume the sync job. Any host changed in LV Zion must first be typed into the Sheet, or the sync will show the old host. In LV Zion, leave the data in place and go back to the last build that matches the schema. Never drop tables.

**Retire** after 30 quiet days: delete the five Functions by name (removing them from code does not delete them, and the release never uses `--force`), remove the GroupMe secrets and deploy accounts, unpublish the Sheets, archive both repositories. Keep the moved page as long as the address is in use. Delete the Firebase project last, after the backup has been opened and checked.

## Decisions for Anthony

1. **Which is the master after the switch: LV Zion or the Google Sheet?** Recommend LV Zion, with the import button for a new year. Keeping the Sheet as master means a permanent sync and two places to fix every change.
2. **May every placed member ask to host?** Recommend yes. Each request still needs approval, and one person can be paused. Today LV Zion needs two approvals per person first.
3. **May every signed-in member see host names?** Recommend yes. The old app shows them to anyone.
4. **Bring attendance?** Recommend yes: 2026 history and self-marking, visible only to the member. Upload the Zoom report monthly instead of daily.
5. **Bring back the evening GroupMe post?** Recommend no. It has been off since September and it sends the passcode to the group.
6. **Change the Zoom passcode at the switch?** Recommend yes. The current link was public and is in two Git histories.
7. **When does the gathering end, and how early may people join?** Recommend 30 minutes early. LV Zion's form suggests 7:30 AM, but Join disappears at the end time, so late arrivals need the real one.
8. **Switch date?** Recommend Monday, January 4, 2027, with the 2027 schedule, only if PRs 1 to 5 are released and hosts can sign in. Otherwise choose a later Monday. Attendance can follow.
9. **Close the old open writes before then?** Recommend waiting if the switch is in January. If it slips, first make the schedule and PWP card read-only and widen the sync past 10 days. Approvals are written by the browser, so closing overrides and requests needs new Functions.

## Facts not verified

- Anything live: Firestore contents, published rules, deployed Functions, scheduler state, Supabase contents or functions, and either website. "Live" statements come from the handoff documents.
- Whether ordinary members really lack Join and Materials on lvz.app. The repository says so, and the handoff says hosted functions match it, but no member session was checked.
- Whether the Zoom link now saved in settings also has a dot in `pwd`. Only the copies in code were tested against the pattern, without showing them.
- How many of the 75 imported LV Zion members and the 78 old-app members can sign in to lvz.app, and how many names match.
- Whether the live old schedule already has 2027 dates, and whether its links still point to the 2026 Sheets.
- Whether the Zoom attendance chain runs. The old guide says it stopped after July 31, 2026; a December runtime list shows the Mac job loaded and finishing on December 3. A note in the Mac automation folder says it is moving to a cloud script.
- The real end time of the gathering, and the number of pending requests.
- Whether the Morning Prayer tables in LV Zion are still empty. The last recorded check was October 18, 2026.
- No tests were run for this guide.
