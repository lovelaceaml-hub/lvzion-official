# LV Zion Official: handoff

Status as of December 29, 2026 UTC. [AGENTS.md](../AGENTS.md) holds the standing rules and Anthony's dated decisions. This page says what is live, what has never been checked and what is open. Hosting, release steps, settings and checks are in [PLATFORM.md](PLATFORM.md). Each app's detail is in its own [guide](README.md#apps).

## Waiting for release

- **Your own contact on a room booking** (ct-d02, #539). The app part is live and stays hidden until its database change is applied: `20261226040000_study_rooms_contact_link.sql`. On December 24 Supabase asked for a confirmation that nobody answered, so nothing was applied. It waits for Anthony to answer that question. The file was corrected after that try (#544), so apply the current one; its small booking sheet change is live. Undo: put the earlier app build back first, then `scripts/rollback/study-rooms-contact-link.sql`.

Held, not to be applied: `20261226020000_study_rooms_group_to_reserve.sql` (it would change Anthony's October 24 choice, so it waits for [his answer](study-rooms/README.md#who-can-do-what)) and `20261226050000_worship_switch_day.sql` (a separate review). The live build works without them. Study Rooms has not switched: both dates stay unset.

## Current release

**December 29, 2026 23:38 UTC.** Both production domains run [`63dba893`](https://github.com/lovelaceaml-hub/lvzion-official/commit/63dba893ebdca0779a08ec36cf38e3fb1b8e5d68) on `dpl_GPSvvYPgic5AzqNGny2xjfomFWSr`. The rollback build is `dpl_5VAAydTrUdWZU31LFSqu2MUVhBMU` (`1e43485c`).

- **Included ([#565](https://github.com/lovelaceaml-hub/lvzion-official/pull/565)).** [Media Department](media-team/README.md) native private production Guide publication, current and historical revisions, visual galleries, storyboard, project directions, references and before/after. Desktop compacts a sanitized snapshot to a mobile-size budget; source HTML never runs in the app. Migration `20261229233000_media_production_guide.sql` applied with owner approval at 23:36 UTC (hosted `20261229233646`), with readiness RPC, guide guard and unique digest index read back. Rollback `scripts/rollback/media-production-guide.sql` tested against disposable PGlite.
- **Checked.** Focused PR checks and private details scan passed; [staged build](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/52638337134) 36/36; exact candidate Ready, both aliases rechecked after promotion; production smoke 37/37; [Live check](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/52638609859) 76 PASS, zero FAIL. The existing authenticated owner session reached Media Department's setup screen on the released build. No runtime errors in affected routes during initial check.
- **Not checked / not populated.** No real project guide has been uploaded: the project roster and project records need owner-approved setup and audience verification. Do not infer that guide content is published from the deployed code. Actual authorized participant access, private storage upload/read, real phone playback and revision history with populated data remain unverified. No permissions or billing were changed in the release. Drive remains authoritative; snapshots require explicit republishing or a future authorized recurring integration.

## December 29 earlier release

**December 29, 2026 02:22 UTC.** Both production domains run [`1e43485c`](https://github.com/lovelaceaml-hub/lvzion-official/commit/1e43485cd265a66a64887dc29318e181683fb2fa) on `dpl_5VAAydTrUdWZU31LFSqu2MUVhBMU`. The rollback build is `dpl_9JBpVy6JYJ1TjoG1eQBuXG366Nad` (`62761ae0`).

- **Included ([#564](https://github.com/lovelaceaml-hub/lvzion-official/pull/564)).** [Media Department](media-team/README.md) DaVinci Resolve and Blackmagic Cloud project binding (server type, Cloud URL, library/project name, resolution, frame rate, proxy mode, `.drp` Drive archive, path-mapping notes, and home hub server links) plus editorial **Visuals & Assets** breakdown contact sheets, specs strip, and side-by-side Before/After comparison view. Migration `20261229021500_media_resolve_cloud.sql` applied via Supabase MCP at 02:18 UTC (hosted `20261229021809`); rollback `scripts/rollback/media-resolve-cloud.sql` tested in PGlite. On Vercel production, enabled `LVZ_MEDIA_AI_ENABLED=true` (active with existing `OPENAI_API_KEY`) and `LVZ_MEDIA_SLACK_ENABLED=true` (waits for `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, and `LVZ_MEDIA_SLACK_CHANNEL_IDS`).
- **Checked.** 16 focused unit/database/migration tests and production build locally, PR #564 `verify` and `scan` checks, [Staged release](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/52432199498), `/install` build ID confirmed as `dpl_5VAAydTrUdWZU31LFSqu2MUVhBMU`, production smoke passed, and [Live check](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/52432515697) passed signed-out and signed-in checks.
- **Not checked.** A real authorized media editor's signed-in workflow, live `@gpt` run, Slack sync (awaiting workspace token/secret/allowlist), real phone/Safari layout check, and full test suite.

## December 28 release

**December 28, 2026 23:35 UTC.** Ran [`62761ae0`](https://github.com/lovelaceaml-hub/lvzion-official/commit/62761ae07e6bfd183b575ca847b11c45dc601634) on `dpl_9JBpVy6JYJ1TjoG1eQBuXG366Nad` ([#563](https://github.com/lovelaceaml-hub/lvzion-official/pull/563), Media Department hub, migration `20261228123000_media_department_hub.sql` hosted `20261228232922`).

## December 24 release

**December 24, 2026 23:34 UTC.** Both production domains run [`7f0089f0`](https://github.com/lovelaceaml-hub/lvzion-official/commit/7f0089f040241b49d93aa79a8811e8859ae2d27b) on `dpl_3zdK2dKHx2eTqLTNDs8Yz1tE4Scb`. The rollback is `dpl_EZMmmA6TLi3a7UDhAEQE7opMmLn1` (`2683726c`). The coordinator released it for Anthony's request of that day. No database changes.

- **Included (#556).** Little's "Ask me" [bubble](design/redesign-2026-12/LVZ-APP.md), one service per page in the Worship Duty [Schedule](worship-duty/README.md), and the floating side bar on the [closed Duo](design/iphone-duo/README.md).
- **Checked.** The [staged build](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51686849490), the [Live check](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51687148422) as both test logins, and no runtime errors on Vercel in the first minutes. Browser checks with made-up data cover six screen sizes, both Duo screens included.
- **Not checked.** The new layouts on a real phone or in Safari, and the full suite.

## Earlier releases of December 23 and 24

One line each is in the [release history](#release-history). What still matters from them:

- **Undo scripts.** `scripts/rollback/` holds one per database change since December 24. The ones for December 23 (Talk reads, Work Mission names, and the Worship Duty, Talk and Preaching speed changes) are kept with the project files in `releases/`, named by date. Each was tested to restore the earlier functions exactly.
- **Test logins.** Two made-up members check the live site ([signed-in check](PLATFORM.md#signed-in-check)). A leader login is held, because a leader's role opens real members' details. Removing their records is a deletion and needs Anthony's yes.
- **Duty reminder wording** names the service and place since December 24, 16:30 UTC, by the coordinator's decision ([switch it back](notifications/README.md#duty-reminders-with-the-place)).
- **Speed** is watched three ways: the [read cost guard](PLATFORM.md#read-cost-guard) before merge, the [Live check](PLATFORM.md#signed-in-check) on the site, and the [speed watch](PLATFORM.md#speed-watch) on the database. Announcements, Study Rooms, Our Group, Preaching and Contacts still hold few records, so their speed under load is unknown.
- **Never checked on live:** a real mass email through the new five-minute job, search and room use opened by a real member or manager, Studio's workbench and member view opened by the owner, the slide end dates as a display manager, a leader using **Not signed in**, and saving as a placed member. The Work Mission rule for host names cannot be seen until dates are loaded.
- **Full suite.** The last approved run was on [December 22](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/50956636702).

## What is switched on

Everything below is on in production: Home and Manage v1, the Talk layout with Activity and Settings, Talk reports, prayer counts, leader rooms, phone notifications with the five-minute sender, private calendar links, invitation controls, separate Work Mission teams, and Little Assistant for every signed-in member. [PLATFORM.md](PLATFORM.md#settings) lists the setting behind each one.

Still off or waiting: both Study Rooms switch dates, the church TV reading LVZ room bookings, duty swaps (checked in the database on December 23), and duties attached to LVZ accounts. Duty reminders the evening before are on and name [the service and place](notifications/README.md#duty-reminders-with-the-place), but no member had a registered phone on December 24.

## Where each app stands

- **[LVZ Studio](https://lvz.app/studio)** is for the signed-in owner only: status counts, layout previews and the workbench. [Studio](PLATFORM.md#lvz-studio)
- **Work Mission.** Brothers and Sisters are live with separate schedules and managers. My Week, calendar links and Little use the member's team. Five leader appointments and one linked login were verified. Both teams have two published December PWP weeks, zero 2027 dates and no Zoom link yet. [Work Mission guide](morning-prayer/README.md)
- **Study Rooms.** Eligible current group leaders, unit leaders and pastoral staff have appointment-based management access. The owner still controls booking activation and cutoff dates. Both dates are unset, the legacy guards are installed and the lobby still uses the current legacy feed. [Study Rooms guide](study-rooms/README.md) The January 1 switch is [deferred](study-rooms/README.md#getting-ready-to-replace-the-old-booking-page). Both calendars and the date rehearsal passed, but too few members and leaders had signed in. A new date waits for the people who book rooms and the room managers to sign in.
- **Worship Duty.** LVZ holds 401 services and 2,919 protected source labels. As of December 23, 49 of 60 names are matched, one is left out, 10 are open, and no account duties have been assigned from the copy. Continue schedule edits in the existing duty app. [Reconciliation](worship-duty/README.md#production-reconciliation)
- **Mother's Love.** LVZ accepts recognitions and plays the native Church Display slide, all 11 screens. The original site is closed to submissions and redirects its campaign pages. [Switch receipt](mothers-love/SWITCH-PLAN.md)
- **Concert.** The elapsed-event registration cutoff is active. Existing registration receipts, tickets and surveys are preserved. [Concert guide](concert/README.md)

App rollback alone does not reverse a data transfer or reopen an old writer. Use the relevant module's switch or recovery steps.

## Live apps

Signed-in members can open approved apps, including members awaiting placement. Each app checks which records and tools the member can use. The owner manages every approved app. Manager grants and current appointments determine other management access. Check the [current release](#current-release) for the active booking and scheduling sources.

| App (Apps list name) | Route | Live since | Guide | Never yet checked |
|---|---|---|---|---|
| Study Rooms | [/modules/study-rooms](https://lvz.app/modules/study-rooms) | 2026-10-14 | [Study Rooms](study-rooms/README.md) | A real signed-in booking; a group leader using Who can book |
| Contacts | [/modules/contacts](https://lvz.app/modules/contacts) | 2026-10-14 (owner only), every member since 2026-10-24 | [Contacts](contacts/README.md) | A non-owner member's workspace on lvz.app |
| Work Mission · Morning Prayer | [/modules/work-mission-prayer](https://lvz.app/modules/work-mission-prayer) | 2026-10-14 | [Work Mission](morning-prayer/README.md) | A member joining a real meeting |
| Church Display | [/modules/continuous-display](https://lvz.app/modules/continuous-display), TV at [/display](https://lvz.app/display) | 2026-10-14; pictures, videos, rooms and Mother's Love since 2026-11-13; Announcements slides released 2026-12-18 | [Church Display](continuous-display/README.md) | A paired TV, and sound and a full day of running on the lobby TV |
| Worship Duty | [/modules/worship-duty](https://lvz.app/modules/worship-duty) | 2026-10-24 | [Worship Duty](worship-duty/README.md) | A member reading an assigned duty in LVZ |
| Event Invitation and Registration | [/modules/concert](https://lvz.app/modules/concert), public [/concert/rsvp](https://lvz.app/concert/rsvp) | 2026-11-12 | [Concert](concert/README.md) | How many people answered the survey (229 thank-you emails were accepted December 7 and 8) |
| Mother's Love | [Feed](https://lvz.app/mothers-love) and [app](https://lvz.app/modules/mothers-love) | Handover complete December 22 UTC | [Mother's Love](mothers-love/README.md) | A real recognition followed from sending to the TV |
| Media Department | [/modules/media-team](https://lvz.app/modules/media-team) | Updated 2026-12-28 | [Media Department](media-team/README.md) | A live task and review with different participants; authorized asset upload and external integrations |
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
- **Mass email limit.** Mass email may use 80 of the mail plan's 100 a day and 2,700 of its 3,000 a month ([how it works](concert/README.md#scheduled-guest-messages-and-the-experience-survey)). 220 people take about 3 days. Only the concert has mass email. A real refusal by the mail service has only been tested with a fake one.
- **Real devices.** The owner confirmed the iPhone Duo and the lobby TV on December 24, without details. Still not proven: a phone receiving a notification and a subscribed calendar (no phone was registered and no calendar link existed that day), and the signed-in checks in the last column above.
- **Approved one-time data moves** follow the dated exceptions in [AGENTS.md](../AGENTS.md). Every run on the hosted database needs Anthony's yes for that run.

## Release history

- 2026-12-29 23:38 UTC: Media Department native private production Guide (#565), `63dba893`, `dpl_GPSvvYPgic5AzqNGny2xjfomFWSr`. Hosted migration `media_production_guide` (20261229233646); no populated private guide published during release.
- 2026-12-29 02:22 UTC: Media Department DaVinci Resolve/Blackmagic Cloud and visual breakdowns (#564), `1e43485c`, `dpl_5VAAydTrUdWZU31LFSqu2MUVhBMU`. Migration `media_resolve_cloud` (hosted `20261229021809`); `LVZ_MEDIA_AI_ENABLED=true` and `LVZ_MEDIA_SLACK_ENABLED=true` set on Vercel production.
- 2026-12-28 23:35 UTC: Media Department hub (#563), `62761ae0`, `dpl_9JBpVy6JYJ1TjoG1eQBuXG366Nad`. Migration `media_department_hub` (hosted `20261228232922`); paid AI and Slack sync remain opt-in.

Newest first. Each app's guide has its own detail.

- 2026-12-24 23:34 UTC: Little's "Ask me" bubble, one service per page, floating bar on the closed Duo (#556), `7f0089f0`, `dpl_3zdK2dKHx2eTqLTNDs8Yz1tE4Scb`. No migrations.
- 2026-12-24 20:31 UTC: faster sign-in check and header (#546, #547), shared sign-in helper (#549), unused styles out (#545), `2683726c`, `dpl_EZMmmA6TLi3a7UDhAEQE7opMmLn1`. Migrations `sign_in_refuses_banned`, `worship_board_duty_once`, `worship_manage_grant_first` (#552).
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
- 2026-12-21 06:45 UTC: interface review and four database corrections, `f0124d4` on `dpl_8TsDQJe8QGohssKfeG14Dm6i11JC`.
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

Full receipts for these releases (checks, rollbacks and read-backs) are in this file's Git history before December 24, 2026.

## Working safely

- Read the ledger before any SQL; apply only pending, tested migrations and record them. Never replay applied migrations or run a blind `db push`.
- Never point fictional fixtures at production; the fixture seed refuses hosted Auth schemas.
- Roll back to a verified deployment that matches the current schema, or switch a module off with its flag. Never delete history, restore unapproved defaults or widen permissions as a shortcut.
- Report synthetic checks, real signed-in transactions and physical-device checks separately.
