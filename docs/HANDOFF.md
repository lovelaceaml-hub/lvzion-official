# LV Zion Official: handoff

Status as of December 9, 2026. [AGENTS.md](../AGENTS.md) holds the standing rules and Anthony's dated decisions; this page says what is live, what has never been checked and where to start. Hosting, release steps, settings and checks are in [PLATFORM.md](PLATFORM.md).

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
| Lobby check-in stations (not an app tile) | [/qr](https://lvz.app/qr) | 2026-11-30 | [QR stations](qr/README.md) | |

No physical phone check has been recorded for any app.

## Production

- Targets: https://lvz.app, Vercel project `lvzion-official`, Supabase `otecqlkqirncotytbfns` (details in [PLATFORM.md](PLATFORM.md#targets)).
- Latest recorded production deployment: `dpl_FvUYmhYhHrEi9vB5om4czCjAHtUy`, from main `9b14db3` (Our Group, 2026-12-02).
- `main` has moved on to `9f0953b` (2026-12-05): concert PRs #113 to #120 on 2026-12-03, standardized agent instructions on 2026-12-04 and a simpler QR check-in on 2026-12-05. Their migrations are applied and in the ledger, but no deployment ID was recorded for them. Read the current production deployment and its source commit in Vercel before releasing or rolling back.
- Database: the [migration ledger](HOSTED-MIGRATION-LEDGER.json) maps all 59 hosted migrations to repository files; none is pending. Its top-level `verified_on` and `metadata_reconciliation` fields date from 2026-10-24 and need a hosted read to refresh.
- Organization (imported 2026-10-24 from the owner's sheet, not in Git): age categories Brothers/Sisters, Student Brothers, Student Sisters and Pastoral Staff; 18 groups, 3 units, 75 active members (72 placed in a group only), 17 group leaders, 2 unit leaders and 4 pastoral staff. The original placeholder groups were deactivated, not deleted. See [Organization workflow](ORGANIZATION-WORKFLOW.md).

## Open items

- Signed-in checks on lvz.app for every app (column above) and a physical phone pass; a paired TV for Church Display.
- Gospel Planning first setup: meeting places and Gospel roles ([steps](gospel-planning/README.md#first-setup-owner-in-the-app)).
- Worship Duty and Guidance Teachers: no services entered yet at the last readback.
- Recorded as remaining in the 2026-10-24 design audit and not rechecked since: Contacts, Church Display and Work Mission redirect signed-out visitors to sign-in while Study Rooms and Home show a message in place; an unknown address shows the member dock to a signed-out visitor.
- Record the deployment that serves `9f0953b` (or later) once someone reads it in Vercel.

## Release history

Newest first. Each module guide has its own detail.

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
