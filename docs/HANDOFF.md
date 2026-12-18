# LV Zion Official: handoff

Status as of December 11, 2026. [AGENTS.md](../AGENTS.md) holds the standing rules and Anthony's dated decisions; this page says what is live, what has never been checked and where to start. Hosting, release steps, settings and checks are in [PLATFORM.md](PLATFORM.md).

## Pull request checks (December 18, 2026)

Pull requests run focused checks only: the build plus the tests of the areas a change touches (`scripts/focused-checks.mjs`). The full suite runs only from the manual **Full suite (approved run)** workflow with `full_suite_approved` ticked, after Anthony approves that run. Details: [PLATFORM.md](PLATFORM.md#checks). Still to do from the same plan item (ss-p02): one test folder per module and a ledger check.

## Live apps

Every approved app is open to every signed-in member, including Unassigned members; managing needs an explicit `manager` grant, and the owner manages everything (Anthony, 2026-10-24). Schedules and content start empty and are entered by the owner or managers.

| App (Apps list name) | Route | Live since | Guide | Never yet checked |
|---|---|---|---|---|
| Study Rooms | [/modules/study-rooms](https://lvz.app/modules/study-rooms) | 2026-10-14 | [Study Rooms](study-rooms/README.md) | A real signed-in booking; a group leader using Who can book |
| Contacts | [/modules/contacts](https://lvz.app/modules/contacts) | 2026-10-14 (owner only), every member since 2026-10-24 | [Contacts](contacts/README.md) | A non-owner member's workspace on lvz.app |
| Work Mission · Morning Prayer | [/modules/work-mission-prayer](https://lvz.app/modules/work-mission-prayer) | 2026-10-14 | [Work Mission](morning-prayer/README.md) | A real owner save; a member joining a real meeting |
| Church Display | [/modules/continuous-display](https://lvz.app/modules/continuous-display), TV at [/display](https://lvz.app/display) | 2026-10-14; pictures, videos, rooms and Mother's Love since 2026-11-13 | [Church Display](continuous-display/README.md) | A paired physical TV |
| Worship Duty | [/modules/worship-duty](https://lvz.app/modules/worship-duty) | 2026-10-24 | [Worship Duty](worship-duty/README.md) | Owner setup of real services; a member reading a real duty |
| Groups & Gospel Planning | [/modules/gospel-planning](https://lvz.app/modules/gospel-planning) | 2026-10-24 | [Gospel Planning](gospel-planning/README.md) | First setup (meeting places, Gospel roles); any signed-in use |
| Guidance Teachers | [/modules/guidance-teachers](https://lvz.app/modules/guidance-teachers) | 2026-10-31 | [Guidance Teachers](guidance-teachers/README.md) | A real assignment |
| Event Invitation and Registration | [/modules/concert](https://lvz.app/modules/concert), public [/concert/rsvp](https://lvz.app/concert/rsvp) | 2026-11-12 | [Concert](concert/README.md) | Whether the thank-you and survey went out after the December 6 concert |
| Our Group | [/modules/group-goals](https://lvz.app/modules/group-goals) | 2026-12-02 | [Our Group](group-goals/README.md) | A real group using it |
| Announcements | [/modules/announcements](https://lvz.app/modules/announcements), public feed [/api/announcements/feed](https://lvz.app/api/announcements/feed) | 2026-12-15 | [Announcements](announcements/README.md) | A first real post, and signed-in screens |
| Lobby check-in stations (not an app tile) | [/qr](https://lvz.app/qr) | 2026-11-30 | [QR stations](qr/README.md) | |

No physical phone check has been recorded for any app.

## December 2026 redesign and sheep assistant · December 11, 2026 (released)

Anthony's December 10 Worship Duty redesign, widened on December 11 to the whole app except the Concert pages ("Yes whole app same pr EXCEPT concert"), with "completely new design rules" after the Claude mobile app sample. Branch `claude/lvz-redesign-sheep`, PR #125 (combined with the server below). What changed for every app: one near-colorless palette in light and dark (per-app palettes removed; Concert keeps its own), round glass header buttons with search and Apps, a left drawer (Home, Apps, recent Little Assistant chats, settings, search, new chat) that slides the page right, an icon-only 4-tab bottom bar with one grey pill (no center Apps button), small grey section labels, rows without dividers, grey empty-state boxes, a popover picker, a black primary action pinned above the bar on list pages, and the sheep button with Little Assistant on every member page. Notes and the sheep mapping: [design/redesign-2026-12/LVZ-APP.md](design/redesign-2026-12/LVZ-APP.md). Tests: `tests/worship-assistant.test.ts`, `tests/worship-assistant-wiring.test.ts`, `tests/browser/worship-redesign.spec.ts` (fictional `/worship-duty-preview` route; production redirects to sign-in), plus existing frame and module tests updated for the new frame. The assistant is now Little Assistant and covers every app area on the server side (Study Rooms included). Released December 11, 2026 at Anthony's request ("push pull save merge commit deploy"): [PR #125](https://github.com/lovelaceaml-hub/lvzion-official/pull/125) merged as main `9ca7eac` and deployed to production as `dpl_6h8gPVfE8AWDi2EzMJPDQTTD4u8b` (aliases lvz.app, www.lvz.app, lvzion-official.vercel.app). After release: sign-in and sign-up 200, protected pages redirect to sign-in, member APIs 401 when signed out, `/api/assistant/chats` 503 "not turned on yet", no runtime errors. Rollback candidate: `dpl_4DcyvkCN7xgPG3mvProXyqhQ1V7R`. Checks before release: `npm test` 590/590, `npm run test:db` 199 assertions, typecheck, production build, full browser suite 218 passed, 0 failed, 22 skipped (cloud) and the affected specs again on the Mac. Little Assistant is switched off in production until its migration and key are in place (see below). No signed-in hosted transaction or phone check yet.

## Little Assistant server · December 11, 2026 (code released, switched off)

The server half of **Little Assistant** ("Always here to lend a little help."; called Little for short; formerly Duty Assistant, the sheep helper), ported from worship-duty-app PR #73 onto lvz.app's own Supabase data and roles. Branch `claude/lvz-assistant-server`; the interface is built in a separate session and ships in one combined PR. Contract: [docs/assistant-api.md](assistant-api.md). Per Anthony's later direction it covers the whole app: it reads every area the member can use (Worship Duty, Members, Study Rooms, Our Group, Gospel Planning, Guidance Teachers, Work Mission Prayer, Contacts, and read-only Apps, Concert and Display) through each module's own database functions as the member, and proposes that module's own commands, which run with the member's session only after they tap Yes. It accepts an optional `page` so answers can use the current screen, allows 30 questions per member per Los Angeles day, and keeps the last 3 days of chats as recent with older ones archived. The code shipped with PR #125, but migration `20261211120000_duty_assistant` is not applied: the coordinator's attempt on December 11 was stopped by the agent permission check, so it needs Anthony (Supabase SQL editor, or allow the agent's migration tool). With `LVZ_ASSISTANT_ENABLED` unset every assistant route answers "not turned on yet" before touching the database, so the release is safe without it. To turn it on: apply the migration, set `ANTHROPIC_API_KEY` and `LVZ_ASSISTANT_ENABLED=true` in Vercel (optional `LVZ_ASSISTANT_MODEL`, default `claude-haiku-5-5`). Focused checks only (assistant unit tests including Study Rooms permission and Yes/No, PGlite tests, Worship tests, `npm run test:db`, typecheck, build); no real model call and no hosted transaction yet. Release steps for Anthony: [docs/assistant-release.md](assistant-release.md). Status for the coordinator: [docs/design/redesign-2026-12/status/server.md](design/redesign-2026-12/status/server.md).

## Announcements and phone widget feed · December 15, 2026 (Pacific), released

Anthony asked for iPhone Home Screen widgets for his next worship duty, today's study room bookings and lvz.app announcements. lvz.app had no announcements, so this adds the Announcements app (managers post, every member reads) and a public read-only feed at `/api/announcements/feed` for the widget, with only announcements marked **Show on phone widgets**. Released with Anthony's yes in chat ("Apply, merge and deploy"): migration `20261216140000_announcements` applied to the hosted database (ledger updated), PR #135 merged, and production deployment `dpl_FgNFtkAuf7bKzsfy2oBb5YAG93j9` built from branch commit `92e0931` (main `a08030a` plus PR #135 only). Checked after release: lvz.app and www.lvz.app moved; the feed answers 200 with `{"version":1,"items":[]}`; `/modules/announcements` and `/` send signed-out visitors to sign-in; `/api/announcements` 401 signed out. Not checked: signed-in screens or a real post. Rollback: `dpl_61zTeSwtLf4TfM2ASBQtZgjDN3Wp` (the new tables and functions are unused by it). The Church Announcements iPhone widget reads the feed and shows nothing until a manager posts with **Show on phone widgets** on. Guide: [announcements/README.md](announcements/README.md). The duty and rooms widgets need nothing from lvz.app (they read the duty app's calendar feed and the lvrooms lobby feed).

## My Week · December 16, 2026 (released)

The accepted My Week design in the Home **Week** view and the **My Week** tab of the member workspace (no tab added). Duties, rooms and morning prayer turns for a week, "I can't make it", open duties for trained members, own follow-ups and a calendar file. Details: [worship-duty/README.md](worship-duty/README.md#asking-off-and-covering-my-week). Released with Anthony's yes in chat; migration `20261216213000_my_week_cover` is applied. Never yet checked: a signed-in hosted member, adding the calendar file on a real phone.

## Morning Prayer ready for 2027 · December 18, 2026 (in progress, not released)

The separate Morning Prayer Gathering app (lv-wm-prayer) has no dates after 2026-12-31, and lvz.app's Work Mission Morning Prayer is empty (1 series, 7 grant rows for one member, 0 dates, 0 materials; read 2026-12-18). This work makes lvz.app carry the gatherings from Monday 2027-01-04, one pull request per step; status table in [morning-prayer/README.md](morning-prayer/README.md#ready-for-2027). Built and tested on fictional data, not released: step 1 (members get Join and Materials, migration `20261218100000_morning_prayer_member_view`, PR #152) and step 2 (one recurring Zoom link, `20261218110000_morning_prayer_series_meeting`). Each release, hosted migration and loading of real dates waits for Anthony's yes. Biggest practical risk: only 4 of 75 active members have a working sign-in (2026-12-18), so hosts need invitations before the switch.

## Nightly backup · December 18, 2026

Phase 0 of the one app plan, Anthony's choice ov-d05 on December 17: every night at 2:23 AM Pacific a GitHub Actions job copies the whole database (sign-in records included), the migration history and every stored file into his Google Drive, encrypted, then downloads that copy and restores it into a throwaway database on the runner to prove it is complete. $0 a month. Guide: [BACKUP.md](BACKUP.md). Rehearsed end to end with fictional data on December 18 (166 tables and 2 files matched; a tampered copy failed as intended). Its secrets and a read-only database login `lvz_backup` were set up on December 18 at Anthony's request ("You just do it"). The first hosted run and its restore check are the real rehearsal and get recorded here.

## iPhone Duo layouts · December 18, 2026 (merged in PR 153, not released)
The shared frame fits both iPhone Duo screens: a side rail for the tabs on short or sideways touch screens, the bottom bar on the inner screen upright, fold-safe main action and sheets, even tile columns. Notes and checks: docs/design/iphone-duo/README.md. Needs a check on Anthony's phone after release.

## Production

- Targets: https://lvz.app, Vercel project `lvzion-official`, Supabase `otecqlkqirncotytbfns` (details in [PLATFORM.md](PLATFORM.md#targets)).
- PR #146 went live December 16, 2026 (Las Vegas evening) with Anthony's yes in chat: main `0be0c6d` as deployment `dpl_EcUEUtN9FHfdpYrmHuY2aWzVRe6h`, after migration `study_rooms_first_day` was applied. It holds #141 (Study Rooms first day to book here, off until the owner sets a day), #143 (desktop timetable), #144 (Announcements and Contacts layout), #145 (sign-in returns members to the app they were opening) and the plan in #133 (`docs/plans/ONE-CHURCH-APP.md`). Checks before release: GitHub `verify` on the exact head passed (611 unit tests, 199 database assertions, browser suite 262 passed and 42 skipped, frame, Morning Prayer and race tests). Checked after release: lvz.app and www.lvz.app moved, signed-out visitors to Announcements and Contacts are sent to sign-in with the app kept for the return, member APIs 401 signed out, the announcements feed answers, the first-day setting is empty and the booking check is in place, no runtime errors. Not checked: signed-in screens. Rollback: `dpl_3JZvHEyqRKguuXakj9btt3shvhCp` (main `50aa030`; it ignores the new column and function).
- Before it, main `50aa030` (PR #140, My Week follow-ups) ran as deployment `dpl_3JZvHEyqRKguuXakj9btt3shvhCp`.
- My Week and Study Rooms (PR #139, which holds #137 and #138) went live December 16, 2026 with Anthony's yes in chat: main `d263fd4` as deployment `dpl_BjarfZhj3rYzqbwDQeL4gKER8CUC`, then migrations `study_rooms_ready` and `my_week_cover`. The pull request that records this also fixes My Week follow-ups for the same person and is released after it; the newest production deployment in Vercel is the live one. Checked after release: lvz.app and www.lvz.app moved, public pages answer, signed-out visitors are sent to sign-in or refused (401), hosted functions match this repository, no runtime errors. Not checked: signed-in screens. Rollback: `dpl_2u8nF6HSgsdPvKkD3yzERfyQSCN2` (it ignores both migrations).
- The release before it was main `a600611` as deployment `dpl_2u8nF6HSgsdPvKkD3yzERfyQSCN2`, December 15, 2026 (Pacific), with Anthony's yes in chat. It added PR #132 (the proxy refreshes an expiring member session) and PR #134 (icons, concert link previews, after-concert thank-you with wording A) to the Announcements release below it. Checked after release: every fixed page address answers as intended, a broken session cookie does not break a page, the thank-you page on screen, security headers unchanged, no runtime errors. Both Little Assistant migrations are still pending and the assistant is still off. Rollback: `dpl_FgNFtkAuf7bKzsfy2oBb5YAG93j9` (`92e0931`, Announcements, same schema), then `dpl_61zTeSwtLf4TfM2ASBQtZgjDN3Wp` (`a08030a`).
- Known small glitch: in Church Display, if a save is refused at the same moment access is removed, the save message can replace the access message. The content is still cleared.
- Database: the [migration ledger](HOSTED-MIGRATION-LEDGER.json) maps hosted migrations to repository files and records the pending Little Assistant migration. Its top-level `verified_on` and `metadata_reconciliation` fields date from 2026-10-24 and need a hosted read to refresh.
- Organization (imported 2026-10-24 from the owner's sheet, not in Git): age categories Brothers/Sisters, Student Brothers, Student Sisters and Pastoral Staff; 18 groups, 3 units, 75 active members (72 placed in a group only), 17 group leaders, 2 unit leaders and 4 pastoral staff. The original placeholder groups were deactivated, not deleted. See [Organization workflow](ORGANIZATION-WORKFLOW.md).

## Open items

- Nightly backup: record the first hosted run and restore check above ([BACKUP.md](BACKUP.md)). No data from the other church apps moves in before that passes.
- Our Group privacy fix waiting for Anthony's yes: migration `20261218010000_our_group_receipt_digest` (not applied) stops keeping members' typed text in the Our Group retry log and removes the stored copies, keeping only a fingerprint. Steps after applying: [Our Group guide](group-goals/README.md#typed-text-in-the-retry-log-december-18-2026).
- One app plan (merging the separate apps into lvz.app): Anthony's dated exceptions for one-time data moves and the Worship Duty look are in [AGENTS.md](../AGENTS.md) ("One app plan: dated exceptions"). Every move run on the hosted database still needs his yes for that run.
- Study Rooms is being made ready to replace the old booking page: [what is left before the switch](study-rooms/README.md#getting-ready-to-replace-the-old-booking-page). Its migration is applied. The **first day to book here** setting (migration `20261217010000_study_rooms_first_day`, off until the owner sets a day) is live (December 16, 2026, PR #146) and still empty. Set the day only once the switch date is agreed and lvrooms' matching last day is live. The Church Display still reads the old page's feed until `LVZ_ROOMS_TV_SOURCE=lvz`.
- Signed-in checks on lvz.app for every app (column above) and a physical phone pass; a paired TV for Church Display.
- Gospel Planning first setup: meeting places and Gospel roles ([steps](gospel-planning/README.md#first-setup-owner-in-the-app)).
- Worship Duty and Guidance Teachers: no services entered yet at the last readback.
- Recorded as remaining in the 2026-10-24 design audit and not rechecked since: Contacts, Church Display and Work Mission redirect signed-out visitors to sign-in while Study Rooms and Home show a message in place; an unknown address shows the member dock to a signed-out visitor.

## Release history

Newest first. Each module guide has its own detail.

- 2026-12-16: Study Rooms first day (off), sign-in return, desktop timetable, Announcements and Contacts layout, one church app plan (#146), deployment `dpl_EcUEUtN9FHfdpYrmHuY2aWzVRe6h`.
- 2026-12-11: whole-app redesign and Little Assistant code (#125); assistant remains switched off pending its migration and key.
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

Older release records (test counts, screenshots, step-by-step receipts) were removed from the tree in December 2026; Git history keeps them.

## Working safely

- Read the ledger before any SQL; apply only pending, tested migrations and record them. Never replay applied migrations or run a blind `db push`.
- Never point fictional fixtures at production; the fixture seed refuses hosted Auth schemas.
- Roll back to a verified deployment that matches the current schema, or switch a module off with its flag. Never delete history, restore unapproved defaults or widen permissions as a shortcut.
- Report synthetic checks, real signed-in transactions and physical-device checks separately.
