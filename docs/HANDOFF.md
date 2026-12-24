# LV Zion Official: handoff

Status as of December 24, 2026 UTC. [AGENTS.md](../AGENTS.md) holds the standing rules and Anthony's dated decisions. This page says what is live, what has never been checked and what is open. Hosting, release steps, settings and checks are in [PLATFORM.md](PLATFORM.md). Each app's detail is in its own [guide](README.md#apps).

## Waiting for release

- **Your own contact on a room booking** (ct-d02, #539). The app part is live and stays hidden until its database change is applied: `20261226040000_study_rooms_contact_link.sql`. On December 24 Supabase asked for a confirmation that nobody answered, so nothing was applied. It waits for Anthony to answer that question. The file was corrected after that try (#544), so apply the current one; its small booking sheet change goes out with the next build. Undo: put the earlier app build back first, then `scripts/rollback/study-rooms-contact-link.sql`.

Held, not to be applied: `20261226020000_study_rooms_group_to_reserve.sql` (Anthony's answer) and `20261226050000_worship_switch_day.sql` (a separate review). The live build works without them. Study Rooms has not switched: both dates stay unset.

## Current release

**December 24, 2026 17:10 UTC.** Both production domains run [`563e5b1a`](https://github.com/lovelaceaml-hub/lvzion-official/commit/563e5b1a21b9dc3e4e6a557c8253d692ec7c1558) on `dpl_DsYoZ9DBn8v8DLWgcHniW9KhDHAp`. The rollback is `dpl_CQQCHFDkDDeUJ5QX5HFBzkqtNqD8` (`cbc843ab`), which works with the new database changes in place. The project coordinator decided this release.

- **Included.** Concert emails keep going every 5 minutes until the list is finished, inside the mail plan's limit, and **Guest list › Emails** shows what was not sent (#540, [guide](concert/README.md#scheduled-guest-messages-and-the-experience-survey)). The header searches the whole app (tk-d19, #534). Room managers see room use (sr-s05, #539). Our Group phone fixes, and three things marked no taken out (#537).
- **Database.** `mass_email_finishes`, `app_search` and `study_rooms_use`, hosted versions `20261224170656`, `20261224170752` and `20261224170754` (173 hosted changes). Undo: the files with those names in `scripts/rollback/`.
- **Checked.** A separate privacy review of the search and the contact link found nothing a person cannot already open. All 23 new or changed functions match the tested files. The 100 leftover reminders of December 6 are closed with their records kept, no email went out, and the new job's first run succeeded. Signed out, the new routes answer 401. The staged build, the smoke checks and the [Live check](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51631544278) passed, and the failure log was empty.
- **Not checked.** A real mass email through the new job, search and room use opened by a real member or manager, a real phone, and the full suite.

### Who has not signed in yet, December 24, 07:20 UTC

**December 24, 2026 07:20 UTC.** Both production domains ran [`cbc843ab`](https://github.com/lovelaceaml-hub/lvzion-official/commit/cbc843abbb92f0425f63657591bce1f1b7e7ef1c) on `dpl_CQQCHFDkDDeUJ5QX5HFBzkqtNqD8`. The rollback is `dpl_DKSz8bx3t76PjL7FhPiYjb42vT5E` (`51178f0d`), which works with both newer database changes in place. The project coordinator decided this release.

- **Included.** **Manage › Members** shows leaders which of the members they manage have not signed in yet, with one sign-in link to share (#530, [guide](accounts/README.md#who-has-not-signed-in-yet-manage--members)). The app sends nothing.
- **Database.** `20261225080000_members_not_signed_in.sql`, hosted version `20261224071914` (170 hosted changes): one new read. Undo: `scripts/rollback/members-not-signed-in.sql`.
- **Checked.** An independent review before applying found no way to see anyone extra. Read back: the function matches the tested file and only signed-in sessions may call it. For all 17 group and unit leaders, the members it would show were compared with their own group or unit: nobody else and nobody missing, at most 7 names each. A signed-in member without a role was refused; a signed-out visitor gets 401. 80 people have not signed in, 72 of them active members. The staged build, the smoke checks and the [Live check](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51534969551) passed; the failure log held only refusals of the test logins.
- **Not checked.** The screen on live as a signed-in leader (no leader has signed in yet), the share sheet on a real phone, and the full suite.

### Test member release, December 24, 03:37 UTC

Both production domains ran [`51178f0d`](https://github.com/lovelaceaml-hub/lvzion-official/commit/51178f0d99793b6fdb523300694db74418b001ae) on `dpl_DKSz8bx3t76PjL7FhPiYjb42vT5E`. The rollback is `dpl_AMSV1YMBamZduQq3QyTGJvZE6MGi` (`a7610eb4`), which works with the database change in place. The project coordinator decided this release. Anthony said yes to the test login on December 24 ("Do it. Complete it").

- **Included.** Notification settings say why before the phone asks, and how to undo a block (#525). Studio can show pages as a member, and its signed-out view is really signed out (#526): since 01:34 UTC that view had shown the owner's own page, to the owner only.
- **Database.** `20261225060000_test_member.sql`, hosted version `20261224033350` (168 hosted changes), then `scripts/test-member.sql` once. It made one [made-up member](PLATFORM.md#signed-in-check) in one hidden group. Undo: `scripts/rollback/test-member-data.sql` ends its sign-in at once; removing the records is a deletion and needs Anthony's yes.
- **Checked on live.** The text of all 13 functions matches the tested file. 74 reads as the owner and a signed-in member, every member's placement, Talk spaces and duty choices gave the same answers before and after; the one difference is the owner's own activity line. Counts stayed at 75 active members, 57 logins ready, 3 signed in and 0 of 21 leaders. The smoke checks and the [Live check](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51502054470) passed, now as two logins. The failure log held only refusals of the test logins.
- **Held.** A leader test login. A group leader's role opens every Mother's Love recognition with its sender (ml-d09) and any leader's role opens all Study Rooms bookings (sr-d10). Both are Anthony's choices, so nothing was changed.
- **Not checked.** Studio's member view opened by the signed-in owner on live, the new notification wording on a real phone, and the full suite.

### Duty reminder wording, database only, December 24, 07:11 UTC

`20261225070000_worship_duty_reminder_text.sql` was applied as hosted version `20261224071104` (169 hosted changes), with no new app build. The project coordinator decided it. It lets the evening-before phone reminder name the service and place of a duty. **The switch was turned on at 16:30 UTC the same day**, by the coordinator's decision: wording only, with no change to who gets reminders or when ([how, and how to switch back](notifications/README.md#duty-reminders-with-the-place)).

- **Checked.** An independent review before applying found nothing blocking. Read back: both functions match the tested file, the switch was off, nothing was queued or sent, and no phone was registered. The [Live check](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51533423312) passed. The first sender run afterwards (07:15 UTC) answered 200 with nothing claimed or delivered.
- **Undo.** `scripts/rollback/worship-duty-reminder-text.sql`, tested to restore the earlier functions exactly.
- **After switching on.** Before: 0 phones, 0 queued messages, 0 duties linked to a member. The wording was worked out read-only for every duty at every upcoming service: none lacks a place and the longest is 77 characters. The [Live check](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51625328102) passed, and the 16:35 UTC sender run answered 200 with nothing claimed or delivered.
- **Not checked.** A real phone receiving any reminder, and the full suite.

### Slide end date release, December 24, 01:44 UTC

Both production domains ran [`a7610eb4`](https://github.com/lovelaceaml-hub/lvzion-official/commit/a7610eb4d325c5a644ab6698d95f4670fbbacda3) on `dpl_AMSV1YMBamZduQq3QyTGJvZE6MGi`. The rollback is `dpl_BKSAyHkipyhyLogcPyer31ArDSUe` (`fe8224f6`). The project coordinator decided this release.

- **Included.** On Church Display, the slide lists under Content and Playlist say when each slide ends: "until", "ended", or "no end date" for a video, picture or event (#523). No database change.
- **Checked.** 35 display browser tests before merge. On live: the smoke checks, the [Live check](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51485018344), and the new wording is in the code lvz.app serves. The failure log held only refusals of the test login on tools it may not use (403, `42501`), which the check causes on purpose.
- **Not checked.** The list itself on live, signed in as a display manager. The test login may not open it.

### Studio workbench release, December 24, 01:34 UTC

Both production domains ran [`fe8224f6`](https://github.com/lovelaceaml-hub/lvzion-official/commit/fe8224f69a8e450446593622e80e84ebc5623b1f) on `dpl_BKSAyHkipyhyLogcPyer31ArDSUe`. The rollback is `dpl_6uNQF2Lt5uxFMTB1xkMVfwetMRK4` (`fbe30c48`), which works with the new database change in place. The project coordinator decided this release under Anthony's December 24 words that the coordinator decides releases.

- **Included.** The [Studio workbench](PLATFORM.md#lvz-studio) at `/studio/workbench`, for the owner only (#521). No member page changed. Core pages and sign-in may now be framed by lvz.app itself; every other page still refuses all framing.
- **Database.** `20261225050000_studio_workbench.sql`, hosted version `20261224013351` (167 hosted changes). One new empty table and its functions. The hosted text matches the tested file. Undo: `scripts/rollback/studio-workbench.sql`.
- **Live.** The production smoke checks and the [Live check](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51483594907) passed. A signed-out visitor gets 401 from Studio's data, and the test login was refused by the database. The framing headers were read on core, Studio, Concert and Mother's Love pages. The failure log held only refusals of the test login on tools it may not use.
- **Not checked.** The workbench as the signed-in owner on the live site, Safari, a real assistant answer, and the full suite.

### Engineering review release, December 23, 22:40 UTC

Both production domains ran [`fbe30c48`](https://github.com/lovelaceaml-hub/lvzion-official/commit/fbe30c487f3fc86919ade300fa6bd0ef51738b35) on `dpl_6uNQF2Lt5uxFMTB1xkMVfwetMRK4`. The rollback is `dpl_DWBUQvC1iE5HGjgEjKSytRLGcKZb` ([`8fd136f6`](https://github.com/lovelaceaml-hub/lvzion-official/commit/8fd136f62811f41673c66393cba9a4e46f9fcee7)), which works with both new database changes in place. Anthony approved this release and its two database changes on one card.

- **Included.** Engineering review, part 1 (#512): server failures are recorded ([failure log](PLATFORM.md#failure-log)) and a crashed page offers Try again; Home reads are faster; in Work Mission, host names and Join are for members with a group, a role, a grant or a hosting date while the schedule stays open ([guide](morning-prayer/README.md)). Single lists keep a readable width on computers (#510). A made-up name in one test (#511).
- **Database.** `20261225020000_talk_home_reads_fast.sql` (speed only) and `20261225021000_work_mission_names_for_placed.sql` were applied first, as hosted versions `20261223221143` and `20261223221213`. All hosted changes are in the [ledger](HOSTED-MIGRATION-LEDGER.json). Read back: the list of Talk spaces each member record may read was identical before and after, and all 75 active members keep names and Join on both Work Mission teams. To undo the database side, the tested undo script is kept with the project files (`releases/2026-12-24-undo.sql`); it restores the earlier functions exactly and deletes nothing.
- **Measured before release.** Database time on a disposable local copy with 75 fictional members ([crowd check](PLATFORM.md#crowd-check)): one Home open 502 ms to 192 ms; all 75 at once 22.5 s to 6.2 s for everyone. Not measured on the live site.
- **Checks before release.** The build and 129 focused tests passed on the exact commit, with no full suite. The staged build was made on GitHub ([run](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51454973471)) and its staged checks passed.
- **Live.** 37 production smoke checks passed on both domains and the [Live check](PLATFORM.md#signed-in-check) passed twice ([run](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51455490343)).
- **Found by the new failure log.** In both Live check runs the Worship Duty read (`worship_workspace_v2`) hit the database's 8 second limit for the test login, several times in a row, while the check still passed. The release did not touch that read. Traced on December 23: every member except the owner gets the slow read (placed member, group leader and unplaced sign-up alike), on Home's My Week and on Worship Duty, because permissions were worked out again for every assignment. On a local copy shaped like the hosted schedule one read took 2.7 to 4.3 s alone and 5.5 to 7.2 s with four at once; the fix, `20261225030000_worship_workspace_fast.sql`, brings that to 0.2 s and 0.35 s with identical answers. Anthony approved it in the project chat at 23:00 UTC and it was applied at 23:02 UTC as hosted version `20261223230216` (161 hosted changes), with no new build. The undo script was checked against the live function text. The Live check now fails on any data read the site answers with an error, so this cannot pass unnoticed again.
- **Speed sweep, December 23 (live since 23:23 UTC).** Every read a member can open was timed on a local copy as an unplaced sign-up, a placed member, a group leader and the owner (48 reads). Two more were slow for a real cause. Anthony approved both in the project chat at 23:22 UTC and they were applied as hosted versions `20261223232320` and `20261223232322` (163 hosted changes), with no new build: the Worship Duty board, `20261225040000_worship_board_fast.sql` (6 to 11 s for members, which hits the 8 second limit live, down to about 0.4 s), and the list of a member's Talk spaces, `20261225041000_talk_my_spaces_fast.sql` (Talk list, Talk settings and Little's Talk search 0.2 to 0.5 s down to 0.01 to 0.04 s). Each has a test that requires identical answers for every kind of member, and one undo script covers both. Left alone with its number: Home for a group leader, about 0.27 s (one attempt made no difference and was dropped); cover asks 0.15 s; the schedule read 0.12 s; everything else under 0.05 s. Announcements, Study Rooms, Our Group, Preaching and Contacts hold almost no records yet, so their reads are fast now and could not be judged under load. The [Live check](PLATFORM.md#signed-in-check) now has a speed limit of 4 seconds and asks for the board. Read back live: the Talk space list of all 87 member records was identical before and after. Undo: one tested script restores both functions.
- **Three more speed changes (live since December 23, 23:58 UTC; hosted versions `20261223235745`, `20261223235758`, `20261223235813`; 166 hosted changes).** `20261225042000_preaching_led_fast.sql`, `20261225043000_worship_cover_asks_fast.sql` and `20261225044000_worship_manage_once.sql`. The database's own statistics showed the Preaching week read, which every member page asks for the sheep button, averaging about 0.6 seconds live; the new read-cost guard then found cover asks putting about 22,000 permission questions per read, and the schedule read, the board and the leader's cover list each working out "which duties may this member manage" for members who can manage nothing. On a local copy: Preaching 0.15 s to 0.01 to 0.05 s, cover asks 0.10 to 0.15 s to under 0.01 s, the schedule read 0.18 to 0.28 s to 0.02 to 0.03 s, the board 0.3 s to 0.2 s. Each has a test that requires identical answers for every kind of member. The hosted function text was checked read only: every patch applies. Function only, no new build. The project coordinator decided the release under Anthony's words "make everything have speedfix". Read back: the live text of all five functions is identical to the tested text. One tested undo script restores all five functions exactly (`releases/2026-12-25-speed-undo.sql` in the project files).
- **Speed is now watched three ways.** Before merge: the [read-cost guard](PLATFORM.md#read-cost-guard) runs on every database change. On live: the Live check runs four times a day through January 10, 2027, then daily, and the [speed watch](PLATFORM.md#speed-watch) reads the database's own timing statistics and the failure log with no names.
- **Open.** Saving, Our Group and Talk as a placed member at phone width on the live site, physical phones, the lobby TV and the full suite were not checked on this release. The Work Mission rule could not be seen on the live site because no dates are loaded.
- **Full suite.** The last approved run was the [December 22 rerun](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/50956636702), before this release.

## Cloud release build and private details check

Since December 23 the [private details check](PLATFORM.md#private-details-check) runs on every pull request, and the [cloud release build](PLATFORM.md#cloud-release-build) builds and checks a release on GitHub instead of the Mac. Its first build, `dpl_6uNQF2Lt5uxFMTB1xkMVfwetMRK4` (`fbe30c48`), passed its checks and went live on December 23 at 22:40 UTC.

## What is switched on

Everything below is on in production: Home and Manage v1, the Talk layout with Activity and Settings, Talk reports, prayer counts, leader rooms, phone notifications with the five-minute sender, private calendar links, invitation controls, separate Work Mission teams, and Little Assistant for every signed-in member. [PLATFORM.md](PLATFORM.md#settings) lists the setting behind each one.

**Held, do not apply:** `20261226020000_study_rooms_group_to_reserve.sql`. It would require a group before reserving a Study Rooms time, which changes Anthony's October 24 choice, so it waits for [his answer](study-rooms/README.md#who-can-do-what). The app build is safe to release without it.

Still off or waiting: both Study Rooms switch dates, the church TV reading LVZ room bookings, duty swaps (checked in the database on December 23), and duties attached to LVZ accounts. Duty reminders the evening before are on and name [the service and place](notifications/README.md#duty-reminders-with-the-place), but no member had a registered phone on December 24.

## Where each app stands

- **[LVZ Studio](https://lvz.app/studio).** The site verifies the signed-in owner before showing any operational counts or activating a temporary layout preview. Both APIs reject signed-out reads. App permissions, stored preferences and campaign designs are unchanged. See [Studio](PLATFORM.md#lvz-studio).
- **Display verification.** The native 11-screen rotation returned to the first screen with 166 successful feed checks, no stale frames, no playback failures and no browser errors in desktop Chrome. The final app build serves the same corrected featured screen and private song, with the old fallback removed. Physical lobby TV verification remains open.
- **Work Mission.** Brothers and Sisters are live with separate schedules and managers. My Week, calendar links and Little use the member's team. Five leader appointments and one linked login were verified. Both teams have two published December PWP weeks, zero 2027 dates and no Zoom link yet. [Work Mission guide](morning-prayer/README.md)
- **Study Rooms.** Eligible current group leaders, unit leaders and pastoral staff have appointment-based management access. The owner still controls booking activation and cutoff dates. Both dates are unset, the legacy guards are installed and the lobby still uses the current legacy feed. [Study Rooms guide](study-rooms/README.md) The January 1 switch is [deferred](study-rooms/README.md#getting-ready-to-replace-the-old-booking-page). Both calendars and the date rehearsal passed, but too few members and leaders had signed in. A new date waits for the people who book rooms and the room managers to sign in.
- **Worship Duty.** LVZ holds 401 services and 2,919 protected source labels. As of December 23, 49 of 60 names are matched, one is left out, 10 are open, and no account duties have been assigned from the copy. Continue schedule edits in the existing duty app. [Reconciliation](worship-duty/README.md#production-reconciliation)
- **Mother's Love.** The approved switch is complete. LVZ accepts recognitions and plays the native Church Display slide. The original site is closed to submissions and redirects campaign entry pages. The 00:45 UTC final comparison found no differences. A physical TV and phone check remain outstanding. [Switch receipt](mothers-love/SWITCH-PLAN.md)
- **Concert.** The elapsed-event registration cutoff is active. Existing registration receipts, tickets and surveys are preserved. [Concert guide](concert/README.md)

App rollback alone does not reverse a data transfer or reopen an old writer. Use the relevant module's switch or recovery steps.

## December 23 quality review

Live since December 23: #489 (readable gray text, matching labels, both Duo halves in Preaching) and #491 (Media Team on the shared controls). No new pages, APIs, jobs or database changes.

- **Screens.** About 60 core app screens were checked with fictional data at 320px, 390px dark, both open Duo positions and 200% text. After the fixes the audit found no contrast failures, sideways scrolling or console errors. No physical phone or Duo was used. Study Rooms, Worship Duty, Work Mission, Mother's Love and Studio are reviewed separately.
- **Access.** Every database function that signed-in members can call directly with elevated rights checks the member, or calls one that does. Signed-out requests to the live site returned 401 for every private list. The answers open to everyone are the TV playlist, published recognitions, the room feed and the widget announcements, all recorded decisions.
- **Speed and errors.** The heaviest page loads 108 KB of page script (compressed, before the shared framework). Vercel logged no runtime errors in the seven days checked, and the slowest database job averages 14 ms.

## Live apps

Signed-in members can open approved apps, including members awaiting placement. Each app checks which records and tools the member can use. The owner manages every approved app. Manager grants and current appointments determine other management access. Check the [current release](#current-release) for the active booking and scheduling sources.

| App (Apps list name) | Route | Live since | Guide | Never yet checked |
|---|---|---|---|---|
| Study Rooms | [/modules/study-rooms](https://lvz.app/modules/study-rooms) | 2026-10-14 | [Study Rooms](study-rooms/README.md) | A real signed-in booking; a group leader using Who can book |
| Contacts | [/modules/contacts](https://lvz.app/modules/contacts) | 2026-10-14 (owner only), every member since 2026-10-24 | [Contacts](contacts/README.md) | A non-owner member's workspace on lvz.app |
| Work Mission · Morning Prayer | [/modules/work-mission-prayer](https://lvz.app/modules/work-mission-prayer) | 2026-10-14 | [Work Mission](morning-prayer/README.md) | A member joining a real meeting |
| Church Display | [/modules/continuous-display](https://lvz.app/modules/continuous-display), TV at [/display](https://lvz.app/display) | 2026-10-14; pictures, videos, rooms and Mother's Love since 2026-11-13; Announcements slides released 2026-12-18 | [Church Display](continuous-display/README.md) | A paired physical TV |
| Worship Duty | [/modules/worship-duty](https://lvz.app/modules/worship-duty) | 2026-10-24 | [Worship Duty](worship-duty/README.md) | A member reading an assigned duty in LVZ |
| Event Invitation and Registration | [/modules/concert](https://lvz.app/modules/concert), public [/concert/rsvp](https://lvz.app/concert/rsvp) | 2026-11-12 | [Concert](concert/README.md) | How many people answered the survey (229 thank-you emails were accepted December 7 and 8) |
| Mother's Love | [Feed](https://lvz.app/mothers-love) and [app](https://lvz.app/modules/mothers-love) | Handover complete December 22 UTC | [Mother's Love](mothers-love/README.md) | A real recognition submitted after the switch and a physical TV |
| Media Team | [/modules/media-team](https://lvz.app/modules/media-team) | Restored 2026-12-18 | [Media Team](media-team/README.md) | A live task and review with different participants |
| Our Group | [/modules/group-goals](https://lvz.app/modules/group-goals) | 2026-12-02 | [Our Group](group-goals/README.md) | A real group using it |
| Preaching | [/modules/preaching](https://lvz.app/modules/preaching) | 2026-12-18 | [Preaching](preaching/README.md) | Signed-in plan, leader review and group results |
| Announcements | [/modules/announcements](https://lvz.app/modules/announcements), public feed [/api/announcements/feed](https://lvz.app/api/announcements/feed) | 2026-12-15 | [Announcements](announcements/README.md) | A real post and acknowledgment across audience changes |
| Talk (header button, not an app tile) | [/talk](https://lvz.app/talk) | Released December 18, 2026 (`dpl_BnBCdoYVb8aorpcGFUVUaahVuK6Y`) | [Talk](talk/README.md) | Two signed-in members on separate devices |
| Lobby check-in stations (not an app tile) | [/qr](https://lvz.app/qr) | 2026-11-30 | [QR stations](qr/README.md) | |

Groups & Gospel Planning became part of Our Group and Preaching on December 18. Its old address sends members to Our Group.

## Open items

- **Member sign-ins.** On December 24, 57 of 75 active members have a login ready and 3 have ever signed in. No leader has ([status](accounts/README.md#status)). Nine records are Unassigned. **Manage › Members › Not signed in** shows each leader who to ask. Match list and Duplicates are in Manage ([accounts guide](accounts/README.md)). Sending invitations to real people needs Anthony's yes.
- **Study Rooms.** The January 1 switch is deferred and no new date is set. Leave both dates unset. When a date is chosen, use the [switch checklist](study-rooms/README.md#getting-ready-to-replace-the-old-booking-page).
- **Worship Duty switch.** January 31, 2027 is proposed, not decided. The tools, conditions, steps and undo are in the [switch runbook](worship-duty/SWITCH-RUNBOOK.md). Edits stay in the existing duty app until then. Sign-ins, department leaders and the last 10 names are what is missing. `20261226050000_worship_switch_day` is not applied.
- **Work Mission.** Each team's leaders enter their first 2027 dates and Zoom link. [Setup runbook](morning-prayer/SWITCH-RUNBOOK.md)
- **Preaching.** All 290 public places are loaded on the hosted database (December 24, 2026, after Anthony's yes): 9 regions, 134 areas, one `place.add` audit row each, added as the owner. [Preaching guide](preaching/README.md)
- **Mass email limit.** Mass email may use 80 of the mail plan's 100 a day and 2,700 of its 3,000 a month ([how it works](concert/README.md#scheduled-guest-messages-and-the-experience-survey)). 220 people take about 3 days. Only the concert has mass email. A real refusal by the mail service has only been tested with a fake one.
- **Real devices.** Signed-in checks for every app (last column above), a phone receiving a notification, a subscribed calendar, a physical Duo and the lobby TV.
- **Approved one-time data moves** follow the dated exceptions in [AGENTS.md](../AGENTS.md). Every run on the hosted database needs Anthony's yes for that run.

## Release history

Newest first. Each app's guide has its own detail, and the [December 22 delivery](DELIVERY-2026-12-22.md) links each change to its review.

- 2026-12-24 17:10 UTC: concert emails finish their list (#540), app search (#534), room use (#539), Our Group fixes (#537), `563e5b1a`, `dpl_DsYoZ9DBn8v8DLWgcHniW9KhDHAp`. Migrations `mass_email_finishes`, `app_search`, `study_rooms_use`.
- 2026-12-24 07:20 UTC: who has not signed in yet (#530), `cbc843ab`, `dpl_CQQCHFDkDDeUJ5QX5HFBzkqtNqD8`. Migration `members_not_signed_in`. Database only, 07:11 UTC: `worship_duty_reminder_text` (#528).
- 2026-12-24 03:37 UTC: test member and notification wording (#525, #526), `51178f0d`, `dpl_DKSz8bx3t76PjL7FhPiYjb42vT5E`. Migration `test_member`.
- 2026-12-24 01:44 UTC: slide end dates (#523), `a7610eb4`, `dpl_AMSV1YMBamZduQq3QyTGJvZE6MGi`. No migrations.
- 2026-12-24 01:34 UTC: Studio workbench (#521), `fe8224f6`, `dpl_BKSAyHkipyhyLogcPyer31ArDSUe`. Migration `studio_workbench`.
- 2026-12-23 22:40 UTC: engineering review part 1 (#510, #511, #512), `fbe30c48`, `dpl_6uNQF2Lt5uxFMTB1xkMVfwetMRK4`. Migrations `talk_home_reads_fast`, `work_mission_names_for_placed`.
- 2026-12-23 21:41 UTC: first sign-in (#508, #504, #506), `8fd136f6`, `dpl_DWBUQvC1iE5HGjgEjKSytRLGcKZb`. Migration `first_sign_in`.
- 2026-12-23 20:01 UTC: design critique rounds 1 and 2 (#501, #502), `2625d3e1`, `dpl_CN7rY6Q8xpzeYkjWVKXypTU5CCMC`. No migrations.
- 2026-12-23 08:48 UTC: clean-up (#496, #497), `4ea80582`, `dpl_5N4ULWWPzr7i9Ldhs2yqtok8q41Y`. No migrations.
- 2026-12-23 07:03 UTC: quality review and Duo fixes (#484, #487, #489, #490, #491), `f17d558a`, `dpl_Br51u1t49hhGrSAQWoT2HwPf53kJ`. No migrations.
- 2026-12-22: 28 app changes (#449 to #478) in three steps, `809774a0` on `dpl_FqsiCSkv45SRdrYwCLsSs9KtgmUo`, `4e741c7f` on `dpl_4RnuEoAVvMTPWBN1VeGJqtaBkbKc` and `bf831dbd` on `dpl_3vafe8tBaSMzds7GG6uMLP2gN485`. Mother's Love moved to LVZ.
- 2026-12-22 (earlier): `7bc4a6ad` on `dpl_7cPhkCE1aHfVWT615qtgSTZCQrq6`.
- 2026-12-21 Pacific: Home and Manage v1, calendar links, invitation controls, notifications, leader rooms and separate Work Mission teams switched on, `88686ce` on `dpl_4yaH7n6GFCJrzWC3D3mKMJBdjXJk`. Song history, the duty Match list and the first Mother's Love copy were transferred after a [tested backup](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/50926095470).
- 2026-12-21 23:17 UTC: compact core apps (#382), Talk v2 and the retired Guidance Teachers app, `7b3b2cc` on `dpl_DcS5acTfVsyWDvcyPBm1GVhLejk3`. Checked in the native iPhone Duo simulator.
- 2026-12-21 06:45 UTC: [interface review](design/2026-12-20-ui-review.md) and four database corrections, `f0124d4` on `dpl_8TsDQJe8QGohssKfeG14Dm6i11JC`.
- 2026-12-19: Little as a phone sheet (#342, #344) and shorter Presider labels (#345), last deployment `dpl_HmnvVUKbtk5bQFma2FxPuEkE65EP`.
- 2026-12-18: Little Assistant on GPT-6 Luna (#334, #336), its owner pilot with attachments (#338, three migrations), then open to every member on `dpl_AMCtXM1yakEW9AreSbP3YDaYj6Lq`.
- 2026-12-18 22:07 UTC: prayer tracking, Talk reports, Media Team and member fixes, `e737865` on `dpl_2t7FKTJsve3jgqNw6G2d2BAkqyjL`. 19 migrations.
- 2026-12-18 17:30 UTC: Home cards (#234), `aa20ea4` on `dpl_HCLoDH8LgUUQDztuYd34umejn7EZ`.
- 2026-12-18 08:13 and 08:23 UTC: one app batch, `e3a7da4` on `dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn` then `448da5b` on `dpl_DNNgbdEghym8SiVy4ha6EPgNC1Yt`. 37 migrations: Worship Duty rebuild, Contacts Bible study, Talk replies through scheduled posts, notifications, Announcements audiences, Preaching, the group merge and Church Display.
- 2026-12-18 (early): iPhone Duo layouts, accounts and Match list (#151), Morning Prayer steps 1 to 5, Study Rooms switch work (#156), Talk (#166) and Duplicates (#170), last deployment `dpl_4724qNcpQS1rkVX8tGow5djz57Yp`. The nightly [backup](BACKUP.md) began the same day.
- 2026-12-16: Study Rooms first day (off), sign-in return, desktop timetable, Announcements and Contacts layout, one church app plan (#146), deployment `dpl_EcUEUtN9FHfdpYrmHuY2aWzVRe6h`.
- 2026-12-16: My Week and Study Rooms readiness (#139, #140), deployments `dpl_BjarfZhj3rYzqbwDQeL4gKER8CUC` and `dpl_3JZvHEyqRKguuXakj9btt3shvhCp`.
- 2026-12-15: Announcements and the phone widget feed (#135), `dpl_FgNFtkAuf7bKzsfy2oBb5YAG93j9`; session refresh and concert follow-ups (#132, #134), `dpl_2u8nF6HSgsdPvKkD3yzERfyQSCN2`.
- 2026-12-11: whole-app redesign and the Little Assistant code (#125), `dpl_6h8gPVfE8AWDi2EzMJPDQTTD4u8b`. Little was switched on December 18.
- 2026-12-03 to 05: concert second nudge, assisted member registration, easier invitation sharing, original host email restored (#113 to #120); simpler QR check-in. Deployment not recorded.
- 2026-12-02: Our Group (#111), deployment `dpl_FvUYmhYhHrEi9vB5om4czCjAHtUy`.
- 2026-11-29 to 12-01: concert attendance sheet sync, outreach emails and survey, lobby check-in stations, group leader on invitations, remember-me on registration (#97 to #110).
- 2026-11-20 to 21: concert registration redesign, keyboard fixes and the original leaf sweep (#90 to #96, last deployment `dpl_6arQi3d6peBLRu5DsohLbthD5PAS`).
- 2026-11-13: Church Display pictures, videos, study rooms board and Mother's Love slide (#83, `dpl_82tboxaBzGMdaCX2WSXfiDQad2iZ`); playlist v3 published.
- 2026-11-12: Healing Concert tickets (`dpl_4kDkqdkxAN5sxMc29eg4HYMu7b4V`), then the program (`dpl_3JbMGy63YUKfwSsK3zKBwEqcgFtB`).
- 2026-10-31: Guidance Teachers (`dpl_FYf8yWy8KubKWWUP629zveGWQREA`).
- 2026-10-24: security patch for Next.js and nodemailer (#69); one shared design base (#67) followed by Liquid Opal for every app (#73, `a366893`, `dpl_9wXhdto85MgFf13vJjMZeHn2icCJ`); Worship Duty (#48); Groups & Gospel Planning (#68); open apps, owner everywhere and group-only placement (#71, `d6a5a2c`); organization import.
- 2026-10-18 to 19: shared app frame with the center Apps button (#60), Study Rooms layout rounds (#57, #58, #59, #61, #63, #64), device appearance (#65, later replaced by Light, Dark and System).
- 2026-10-16: fresh-start correction (Study Rooms defaults removed, [record](study-rooms/README.md#fresh-start-correction-october-16-2026)); Study Rooms leader access and service times (#53, `dpl_99bVq58phv1XR6dKcpvkruaXsQ21`).
- 2026-10-14: first release: sign-in, signup, members and organization (#24), Study Rooms, Contacts (owner only), Church Display and Work Mission.

Full receipts for these releases (checks, rollbacks and read-backs) are in this file's Git history before December 23, 2026.

## Working safely

- Read the ledger before any SQL; apply only pending, tested migrations and record them. Never replay applied migrations or run a blind `db push`.
- Never point fictional fixtures at production; the fixture seed refuses hosted Auth schemas.
- Roll back to a verified deployment that matches the current schema, or switch a module off with its flag. Never delete history, restore unapproved defaults or widen permissions as a shortcut.
- Report synthetic checks, real signed-in transactions and physical-device checks separately.
