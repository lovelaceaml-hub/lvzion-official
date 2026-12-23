# One church app: folding Study Rooms, Worship Duty, Morning Prayer and Contacts into lvz.app

Historical plan, written 2026-12-15, kept because migrations refer to it. Most of it has since been built. Study Rooms, Worship Duty, Morning Prayer and Contacts all run in lvz.app, and the Study Rooms and Worship Duty switches are still open. For current status see the [handoff](../HANDOFF.md).

## In short

- Members book study rooms today at **lvrooms.web.app** (a separate Firebase app). lvz.app already has a working Study Rooms module at [lvz.app/modules/study-rooms](https://lvz.app/modules/study-rooms), switched on for every member, but it is a separate calendar that nothing feeds.
- Bookings only reach 4 days ahead (today plus 3). So the move does not need a big data import: lvrooms stops taking bookings for the switch date and later, lvz.app takes bookings only for those days, so no day is ever open in both, and after 4 days nothing in lvrooms is in the future. Importing upcoming bookings is possible too (mapping below), but it needs Anthony's yes as an exception to lvz.app's "no import from other apps" rule (AGENTS.md).
- Before the switch, lvz.app needs a few things members rely on in lvrooms (list below). The biggest change for members is signing in: lvrooms needs no account; lvz.app does.
- lvrooms stays in place, read only, for 30 days, so we can go back.

## Which study rooms app members use today

Checked in the three code bases and their handoff notes on 2026-12-15:

| App | Address | What it is today | Evidence |
|---|---|---|---|
| lvrooms (repo `study-room-scheduler`, Firebase project `lvz-rooms`) | [lvrooms.web.app](https://lvrooms.web.app), lobby TV [tv.html](https://lvrooms.web.app/tv.html), [Admin](https://lvrooms.web.app/admin/) | **The live booking app.** Releases as late as 2026-11-13 (20-minute grace, red time line). No accounts: each browser signs in anonymously; Admin uses a shared PIN. | `study-room-scheduler/README.md`, `docs/HANDOFF.md`; lvz.app's own Church Display reads its lobby feed (`lib/continuous-display/rooms.ts`, `ROOMS_FEED_URL`) |
| lvz.app Study Rooms (this repo) | [lvz.app/modules/study-rooms](https://lvz.app/modules/study-rooms) | Built and open: booking switched on 2026-10-16, open to every signed-in member since 2026-10-24. Its own calendar; "the separate lvrooms.web.app reads nothing from it". Hosted readback on 2026-10-16 showed 0 reservations; current use is unknown (check counts read only before the switch). | `docs/study-rooms/README.md`, `docs/HOSTED-MIGRATION-LEDGER.json` |
| preaching app (repo `preaching`) | [lvzion.vercel.app/rooms](https://lvzion.vercel.app/rooms) | A public, read-only day board. Booking screens were never turned on. Its `rooms_reservations` table had 0 bookings at the 2026-08-01 readback; the Firebase import was only dry-run (18 upcoming bookings, 4 matched to accounts, no writes). | `preaching/docs/STUDY-ROOMS-RELEASE-RUNBOOK.md`, `preaching/docs/CURRENT-CONTRACT.md` |

**Corrections to the background report** (`church-deep.md`, "Migration plan"):

1. It treated preaching's `rooms_*` tables as the main source, with lvrooms "where still live". It is the other way round: lvrooms (Firestore) holds the real bookings; preaching's tables hold no member bookings that we know of.
2. It placed the lvz.app screen at "lvz.app/members, Rooms tab". The real address is `lvz.app/modules/study-rooms`.
3. It listed "`rooms_schedule_blocks`, closures" as two sources. preaching has no closures table; closures are rows of `rooms_schedule_blocks` with `block_type = 'closure'`. lvrooms keeps its service times in code (`functions/lib/config.js`, `WEEKLY_DAYS` and `SPECIAL_DAYS`), not in a table.
4. It mapped `rooms_private_notes` (encrypted) to lvz.app. The live notes are in lvrooms' Firestore `privateBookingNotes` collection, plain text, server only.
5. It mapped `rooms_coordinator_appointments` and `rooms_access_requests` to `app_private.module_access_grants`. lvrooms has no accounts or coordinators at all, only a shared Admin PIN, and lvz.app Study Rooms is already open to every member. Only managers need grants.

## What to build first

In lvz.app (each its own pull request, with tests):

| # | What | Why members would miss it | Where |
|---|---|---|---|
| 1 | A simple way for every member who books rooms to get an lvz.app account (leader invite link, or help at church) | lvrooms needs no sign-in | existing `app/api/members/invitations` |
| 2 | Church Display rooms slide reads lvz.app's own bookings (room and time only) | Today the lobby TV slide reads lvrooms; after the switch it would show an empty or stale list | `lib/continuous-display/rooms.ts`, `lib/server/rooms-feed.ts` |
| 3 | Priority takeover and Force override, if Anthony keeps them (decision 2) | In lvrooms a Contact booking can take a unit from New Member or Other, and anyone can Force override a reservation left in place. lvz.app has neither: purposes are only `contact`, `new-member`, `other`, `hold` | `app_private.study_room_command` (new migration) |
| 4 | 20-minute grace, if kept (decision 3) | lvrooms lets you book the 10:00 slot until 10:20; lvz.app refuses any start already past | same command, plus `lib/study-rooms/domain.ts` |
| 5 | Whiteboard notes (Large, Vertical) | lvrooms shows them; `app_private.study_resources` has no note column | simplest: put it in the name, for example "Board 4 (Vertical)" |
| 6 | Manager grants for the people who use lvrooms Admin today | lvrooms Admin is one shared PIN; lvz.app needs a named `manager` grant per person | `app_private.module_access_grants` (`permission = 'manager'`) through the existing Who can book and admin screens |
| 7 | A "first bookable day" setting, checked by the server | lvz.app takes bookings from today through today plus 3, and its double-booking check sees only its own calendar. Without this, a day before the switch could be booked in both apps for the same room | a nullable date next to `bookings_open` in `app_private.study_booking_activation`, enforced in `app_private.study_room_command` for new bookings, reschedules and manager holds (new migration); the screen shows earlier days as "Book at lvrooms until (date)" |

Already the same in both, no work needed: 4-day booking window, 10:00 AM to 11:00 PM on half-hour steps, Rooms 1 to 4, Boards 1 to 5, TVs 1 to 3, the weekly service times (Tuesday 7:30 to 8:30 PM; Saturday 10 to 11 AM, 2:30 to 3:30 PM, 7:30 to 8:30 PM), purposes Contact, New Member, Other and Admin holds, End early, cancel, one booking covering a room plus board plus TV. Little Assistant already covers Study Rooms.

In lvrooms (repo `study-room-scheduler`, one small pull request):

- A "last bookable day" setting in `functions/lib/config.js` so members cannot book on or after the switch date, while Admin still can (the way back needs it), plus a banner "From (date), book study rooms at lvz.app" with a link. Today it has no pause or read-only switch.
- At the switch: the member page shows a "We moved" page with the link. Admin and the existing data stay.

In the preaching app: nothing to build. At the switch, turn its `/rooms` board and `/rooms/tv` off (`STUDY_ROOMS_ENABLED`) or point them at lvz.app (decision 7).

## Data mapping, table by table

### Recommended: settings only, no booking import

Because bookings reach only 4 days ahead, the hand-over below moves no bookings. Only settings are carried, and most already match:

| lvrooms (code, `functions/lib/config.js`) | lvz.app table | State |
|---|---|---|
| `RESOURCES` units `room-1..4`, `wb-1..5`, `tv-1..3` (with `note`) | `app_private.study_resources` (`name`, `kind`, `sort_order`, `active`) | Same names seeded (Room n, Board n, TV n). Notes need item 5 above |
| `WEEKLY_DAYS` service times | `app_private.study_service_blocks` (`weekday`, `start_min`, `end_min`, `label`) | Same four times, entered 2026-10-16 (`supabase/owner-data/20261016_study_rooms_service_times.sql`) |
| `SPECIAL_DAYS` | `app_private.study_special_days` (`book_day`, `blocks`, `reason`) | Empty in lvrooms code today; re-enter any that appear before the switch |
| `BOOKING_WINDOW_DAYS = 4` | built into `app_private.study_room_command` | Same |
| Admin PIN (`adminSessions`, `adminRateLimits`) | `app_private.module_access_grants` (`member_id`, `module_id`, `permission`, `reason`) | Not carried. Named manager grants instead (decision 4) |

### Only if Anthony chooses to import upcoming bookings

Firestore collection `bookings` (fields documented in `functions/lib/bookings.js`), today and later, `status = 'approved'` only:

| Firestore `bookings` field | lvz.app column | Rule |
|---|---|---|
| document id | `app_private.study_change_history.previous` (kept as the old id) | One history row per imported booking, so the import can be checked and undone |
| `date` ('YYYY-MM-DD') | `study_bookings.book_day` | Same date, Las Vegas time |
| `start`, `end` ('HH:MM') | `study_bookings.start_min`, `end_min` | Minutes after midnight (10:00 = 600). `end` is already the shortened end after End early |
| `name` (free text) | `study_bookings.member_id` | Must match one `public.members.display_name`. No match or two matches: do not import; send that list to managers to re-book by hand. `member_id` cannot be empty |
| `purpose` `contact`, `new-member`, `other` | `study_bookings.purpose` | Same value. Older retired purposes become `other` (lvrooms does the same) |
| `purpose` `blocked` (Admin hold) | `study_bookings.purpose = 'hold'`, `member_id` = the manager doing the import | |
| `reservedFor` | `study_bookings.private_detail` | Up to 120 characters for Contact and New Member, 240 otherwise |
| `assignments` `{room, whiteboard, tv}` | `app_private.study_booking_resources` (`booking_id`, `resource_id`, `kind`), first unit also in `study_bookings.resource_id` | Unit id to `study_resources` row by kind and number |
| (none) | `app_private.study_slots` | Never copied: the booking function builds them, which also runs the double-booking check |
| `status` `approved` | `study_bookings.state = 'confirmed'` | `cancelled`, `overridden`, `pending`, `declined`: not imported |
| `ownerUid`, `updatedBy`, `cancelledBy`, `takeover`, `priorityNotice`, `endedEarlyFrom`, `needs` | none | Device ids and lvrooms-only bookkeeping; not carried |

Other Firestore collections:

| Firestore collection | lvz.app | Rule |
|---|---|---|
| `privateBookingNotes` (`bookingId`, `note`, `updatedAt`, `updatedBy`) | no matching column | Not imported; kept in the backup export |
| `adminSessions`, `adminRateLimits` | none | Not carried (PIN sessions) |

Each import must be a re-runnable server script, run once by the owner, writing through the same checks as a member booking. It is not run in CI and never on a live database without Anthony's yes.

### preaching `rooms_*` tables (repo `preaching`, `migrations/partner/026`, `039` to `041`)

Nothing to move, but confirm with a read-only row count before the switch.

| preaching table | lvz.app | Rule |
|---|---|---|
| `rooms_resource_units`, `rooms_resource_feature_tags` | `app_private.study_resources` | Already present in lvz.app (feature tags are the Large/Vertical/podium notes, item 5) |
| `rooms_reservations`, `rooms_reservation_allocations` | `study_bookings`, `study_booking_resources` | 0 member bookings at last readback; if rows appear, treat like the Firestore import above (`legacy_firestore_id` marks copies of lvrooms bookings: skip those) |
| `rooms_schedule_blocks` (`block_type` closure, service, maintenance) | `app_private.study_closures` or `study_service_blocks` | Only if rows exist |
| `rooms_coordinator_appointments`, `rooms_access_requests` | `app_private.module_access_grants` | Not carried; managers are granted fresh (decision 4); every member already has access |
| `rooms_private_notes`, `rooms_audit_events` | none | Stay in preaching |
| `rooms_override_*`, `rooms_restoration_holds`, `rooms_notifications`, `rooms_notification_deliveries`, `rooms_priority_reclassifications`, `rooms_reservation_check_ins`, `rooms_reservation_extensions`, `rooms_reservation_reminders`, `rooms_reservation_transfers`, `rooms_calendar_exports`, `rooms_resource_issue_reports` | none | Features never turned on; nothing to move |

## Cut-over steps

Pick a switch day (T) that is not a Tuesday or Saturday and not a feast week. A Monday works.

| When | Step |
|---|---|
| T minus 21 days | Anthony decides the list below. Build items 1 to 7 merged and deployed to lvz.app; lvrooms "last bookable day" change merged but not active. **Set lvz.app's first bookable day to T** before anyone is sent there, and check that the server refuses T minus 1 |
| T minus 14 | Announce at church and in GroupMe. Members create lvz.app accounts; leaders help those without email. Managers get their grants and practise in the fictional-data preview; real bookings start with day T |
| T minus 7 | Clear the overlap: list any lvz.app bookings dated before T (made before the first bookable day was set). A manager checks each with the member, re-enters it in lvrooms if the room is free there, then cancels it in lvz.app. None may be left by T minus 4. Read-only checks: lvz.app Study Rooms booking count, preaching `rooms_reservations` count, lvrooms upcoming bookings. Export lvrooms Firestore (`bookings`, `privateBookingNotes`) to the church backup |
| T minus 4 | Turn on lvrooms' last bookable day = T minus 1. From now, days before T can only be booked in lvrooms, and days T and later only in lvz.app (day T opens there on T minus 3). Banner on lvrooms points there |
| From T minus 4 on | Managers do not use the old lvrooms Admin for day T or later. It can still book those days, and lvz.app cannot see them, so the same room could be taken twice. The only exception is going back (below) |
| T | lvrooms member page becomes "We moved" with the lvz.app link; its Admin stays for managers. Church Display rooms slide reads lvz.app. preaching `/rooms` off or linked. Check a real booking, a hold, a cancel and the TV slide |
| T plus 30 | If all is well: keep lvrooms hosting as a redirect, keep the Firestore export in the backup. Deleting the Firebase data is a separate later yes from Anthony |

If Anthony chooses the import instead: keep lvz.app's first bookable day at T until the import is checked, freeze lvrooms on T minus 1 (banner, no new bookings), export, import, compare counts per day and per room, managers spot-check, then do step T.

## What members will notice

- **Sign-in.** They book with their lvz.app account instead of just opening a page. Their bookings follow them to any phone, not one browser.
- **New address.** lvz.app, Apps, Study Rooms (`/modules/study-rooms`). The old address shows a link.
- **More private schedule.** Other people's bookings show as "Reserved", without names or purpose, except to members of the same group and managers. In lvrooms everyone saw a short name ("B John") and the contact or purpose.
- **Same times, rooms, boards and TVs**, same 4-day window and service times.
- **Priority and Force override, and the 20-minute grace,** stay only if Anthony keeps them (decisions 2 and 3).
- **Lobby TV** shows room and time only, from lvz.app.
- **Admins** use their own account instead of the shared PIN.

## Way back (30 days)

lvrooms is never deleted or changed beyond the "last bookable day" setting and the "We moved" page, so going back is quick:

1. Pause booking in lvz.app (Managing, booking pause: `app_private.study_booking_activation.bookings_open = false`) before lvrooms opens again, so both never take bookings at once. Cancel and End early keep working there.
2. While the lvrooms member page still says "We moved", a manager re-enters in lvrooms Admin the lvz.app bookings for the next 4 days (the manager list in lvz.app shows them; expect only a few) and checks that the two lists match. Admin must be able to book past the last bookable day for this.
3. Only then re-release the previous lvrooms hosting and remove the last bookable day (its release workflow, the same way it ships today), so no member can take a time that is already booked.
4. Point the Church Display rooms slide back at the lvrooms feed (keep that code path behind a setting until T plus 30).
5. Tell members in GroupMe.

After 30 days the way back is still possible but slower (the Firebase data stays in the backup).

## After Study Rooms

Same pattern each time: build what members would miss, switch on a quiet day, keep the old app read only for 30 days. Order from the background report, still to be checked against the code before each step:

1. Morning Prayer: fix the open Firestore writes now (it has the weakest security today), then move it into lvz.app's existing Work Mission module and point the GroupMe bot at lvz.app.
2. Worship Duty: first sign-in without email, reminders (lvz.app has no push yet), swaps and cover asks, and a calendar feed. Then move duties and schedules.
3. Contacts: last, as it is the most private. Each owner checks their imported list before the old tracker is turned off.

Each gets its own plan section like the one above before any building starts.

## Decisions for Anthony

1. **Move bookings or start fresh?** Recommended: no import; lvrooms stops taking bookings 4 days before the switch and members book those days in lvz.app. The other option imports upcoming bookings (needs your yes to an exception to lvz.app's no-import rule).
2. **Priority and Force override:** rebuild them in lvz.app (Contact can bump New Member or Other; anyone can clear a forgotten booking), or drop them?
3. **20-minute grace** for a slot that has just started: keep it or drop it?
4. **Who manages study rooms** in lvz.app (replacing the shared Admin PIN)? Names please.
5. **Names on the schedule:** OK that others' bookings show as "Reserved" instead of a short name?
6. **Switch date** and how members without lvz.app accounts get one (leader invite link or help at church).
7. **Old apps after the switch:** lvrooms becomes a "We moved" page and its data is kept in the backup (deleting later only with your yes); the preaching `/rooms` board is turned off. Agree?

## Sources checked (read only, 2026-12-15)

- lvzion-official `main` at `83ac6da`: `supabase/migrations/20261014221015_study_rooms_core_live.sql` to `20261016200000_study_rooms_leader_access.sql`, `20261024170000_open_access_group_placement.sql`, `20261014074214_module_runtime_foundation.sql`, `docs/study-rooms/README.md`, `docs/HOSTED-MIGRATION-LEDGER.json`, `docs/continuous-display/README.md`, `AGENTS.md`, `lib/continuous-display/rooms.ts`.
- study-room-scheduler `main`: `README.md`, `docs/HANDOFF.md`, `firestore.rules`, `firebase.json`, `.firebaserc`, `functions/lib/config.js`, `functions/lib/bookings.js`, `functions/lib/actions.js`, `functions/lib/guard.js`.
- preaching `main`: `migrations/partner/026_study_rooms.sql`, `039` to `041`, `docs/STUDY-ROOMS-RELEASE-RUNBOOK.md`, `docs/CURRENT-CONTRACT.md`, `docs/PLAN-ROOMS-UNIFICATION.md`, `docs/HANDOFF.md`, `scripts/import-study-rooms-firebase.mjs`.
- No database, Firebase or production call was made for this plan.
