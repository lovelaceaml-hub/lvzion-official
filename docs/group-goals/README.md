# Our Group (route: Group Goals)

Requested by Anthony on December 2, 2026. Status: **live on https://lvz.app since December 2, 2026** (Apps, Our Group). Never yet verified: a real signed-in group using it, and a physical phone.
Released from main `9b14db3` (PR #111): migrations `20261202180000_group_goals` and `20261202190000_group_hub` applied and read back on December 2, 2026; production deployment `dpl_FvUYmhYhHrEi9vB5om4czCjAHtUy`.

## Phone and Duo check, December 24, 2026

Every section and the Add and Log sheets were checked on the real page in a simulated browser (Chromium, fictional data) as a group
leader, a unit leader and a member: iPhone (390 by 844) upright and sideways, a 320 wide phone, and both iPhone Duo screens (466 by
678 and 669 by 951) upright and sideways, with the leader also in dark. No sideways scrolling, nothing hidden behind the
bottom bar at the end of a page, and every sheet opened, reached its Save button and closed. Fixed: the assign picker sat out of line
in Care, Log activity had no space between rows, the last section was cut off on the open Duo, one student count looked selected, and
the pin checkbox was too small to tap easily. At 320 wide one long picker label ends in dots. Not checked: a physical phone or Duo,
the on-screen keyboard and a real signed-in group.

## Group merge (one app plan, build thread B1, December 18, 2026)

Our Group and the group parts of Groups & Gospel Planning are now one module and one tile, **Our Group**
(Anthony's choice ov-d06 in the One app plan; og-* and gp-* decisions unanswered, so the recommended options stand).
Nothing was deleted, and the old address `/modules/gospel-planning` redirects into Our Group.

- **Gospel plan** section (leaders' parts that came from Gospel Planning): the week switch, **Gospel review** counts of the
  group's Preaching sessions that week (sessions, proposed, awaiting a partner, confirmed, results in, result needed; counts only,
  no names, read from the Preaching module's records), the published **Gospel plan** with the leader draft and Publish, and
  **Request for overseer** (shared only between the requesting leader and the assigned overseer). Members see only the published
  review and plan.
- **Gospel roles** section, for Our Group managers only: Publisher and Overseer grants. Scheduler and meeting places moved to
  Preaching. Managing opens no plan, follow-up or request.
- **Member Updates became follow-ups in Care** (og-d02 b, stricter privacy): a leaders-only follow-up is seen by the leaders over
  that member (and the person who raised it), and may be assigned only to such a leader. Changing a group item to leaders-only
  drops an assignee who is not a leader over it. Old Gospel Planning updates were never used in production (0 rows on 2026-12-18),
  so nothing moves.
- **Preaching fills the day's numbers** (pr-d09 a, Preaching's s02): when a Preaching session's results are saved, Preaching calls
  `app_private.gg_fill_from_preaching(session, day, counts)`. Each member in the counts gets one Progress entry for that day,
  marked **From Preaching**, filed under their current group and unit. A later call replaces the whole set (members left out or
  all zero lose their entry). Only Preaching changes these entries; members cannot edit or remove them, and can still log their
  own separate entry for the same day. Only the database itself may call the function (no browser or service key).
- **Gospel Planning tile retired** (`app_modules.status='retired'`, audited); `gp_private.module_id()` now points at Our Group,
  so Gospel roles follow Our Group's manager grants. Gospel commands other than plan, request and role actions are refused
  with "This moved" (`GP_MOVED`).
- December 2026 look: sections are a visible row of buttons under the title (since December 23, replacing the Section picker), and the main action is pinned above the bottom bar; small grey labels, soft grey
  empty boxes, popover pickers and the app's confirmation sheet; the page refreshes when the member comes back to it (no 30 second
  timer); both halves (goals and the hub) load side by side, and if the hub or the Gospel plan fails, the rest still shows.
- Little: the Gospel plan area now opens on Our Group, and its guide names follow-ups in Care.

Database: `supabase/migrations/20261219020000_group_merge.sql` (depends on `20261218220000_preaching_module`; independent of
`20261218010000_our_group_receipt_digest`). Applied and released December 18. To roll back, redeploy the previous build and follow the reverse steps in the migration.

Checks (fictional data only): `tests/group-merge-database.test.ts` (30), `tests/group/group-goals-database.test.ts`,
`tests/group/group-hub-database.test.ts`, `tests/gospel-planning/gospel-planning-database.test.ts` (leader parts, 58), `tests/gospel-planning/gospel-planning.test.ts`,
`npm run build`, and the browser specs `group-goals`, `group-hub`, `gospel-planning` (now Our Group's Gospel plan) and `preaching`.

Slice 3 (migration `20261219044000_group_contacts_former`, applied December 18, 2026 (released with dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn), after `20261219020000`): a student links only to
the teacher's own open Contacts record through a real foreign key (cleared if a record were ever removed; Contacts archives
instead), and the lookups are plain SQL on `contacts_private.records` (og-p04). A shared record is never offered. Gospel
history keeps a member who has left (status inactive) under the neutral label "Former member": overseer requests and their
history, the published plan's responsible person and the roles list (gp-d03 a). Members who have left are not offered as the
responsible person. Checks: `tests/group/group-contacts-link-database.test.ts` (runs the real Contacts migrations) and the Gospel
database test (60).

Slice 4 (migration `20261219054000_group_services_calendar`, applied December 18, 2026 (released with dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn), after `20261219044000`): a group leader can
open attendance for a service on the shared church services list (`app_private.church_services`, kept by Worship Duty);
its date and name come from the list and follow it if it moves, a cancelled church service cancels the session, and the
leader still opens each session by hand (og-d04 a, og-p07). Group gatherings
are still typed in. The pick list shows scheduled services two weeks either side of today that the group has not opened yet.
An event a member answers Going to appears in their private calendar link (og-s01) with its title, place and time only
(no details, nobody else), and only while the member can still see the event: answering otherwise, cancelling the event
or moving to another group or unit removes it (a placement or leadership change re-checks the member's events). One with
no end shows as one hour; one with no start time is an all-day item (slice 5, migration `20261219073000_group_all_day_events`, after
`20261219061500_all_day_activities`): Home and My Week say All day and the calendar link writes it as a date. Checks: `tests/group/group-services-calendar-database.test.ts`, the contract test and the
`group-hub` browser spec.

Little: the assistant's redact hook (frame thread) never reads care titles and details, student notes, log notes or
overseer request text from Our Group.

## What it does

One app at `/modules/group-goals` (Apps, Our Group) for a group and its units to set goals, log progress,
encourage each other and talk. It starts empty: no goals, entries or messages are seeded.

**Overview** (opens first, laid out like Contacts)
- Log activity, this week's studies and students studying, posts pinned on the board.
- **Your next steps** for the coming week: your students' next steps, care items assigned to you, events you haven't answered.
- **Our group at a glance**: counts that open the matching section, and the next events and goals.

**Students** (Bible study)
- Each member adds the people they study with: name, stage (Met, Studying, Preparing for baptism, Baptized, New member care, Paused),
  lessons so far, next step and date, and an optional note. **Everyone in the group sees the names** (Anthony's choice, 2026-12-02).
- Status filters with counts, search by student or teacher, and "Only my students".
- Optional link to one of the teacher's **own Contacts** records. Phone numbers and notes stay in Contacts; only the teacher sees that a
  link exists and gets "Open in Contacts". A leader editing the student keeps the link.
- The teacher and leaders over that unit edit or remove a student (history is kept).

**Care and follow-ups**
- **Prayer requests** for the whole group with a Praying button; mark Answered.
- **Follow-ups** (visit, call, help), optionally about a member, shown to everyone or **leaders only** (plus the person who raised it and the leader assigned).
  Leaders assign who follows up (a leaders-only follow-up only to a leader over that member); that person marks it done. The member a leaders-only follow-up is about does not see it.
- Leaders see **Missed the last two services** for the people they lead, with a one-tap "Add follow-up".

**Calendar**
- Events for the whole group or one unit: preaching, meeting, fellowship, Bible study or other, with date, optional times, place and details.
  Anyone in the group can add one; the creator and leaders edit or cancel. Everyone answers Going, Maybe or No and sees who is going.
- **Attendance**: the group leader adds services (nothing is scheduled automatically). Leaders mark Here, Absent or Excused for the people they lead;
  members can check themselves in on the day. Members see counts and their own mark only.

**Progress**
- **Log activity**: each member logs their own day: times preaching, hours preaching, people preached to,
  Bible studies and fruits, plus an optional short note. Today or the last 60 days. Members can edit or remove their own entries.
- Goals in progress with progress bars.
- Totals for the whole group and each unit, for this week (Sunday to Saturday) or this month.
- **Everyone**: every member of the group with their own numbers, listed by name (never ranked).
- **Recent activity**: the group's entries from the last 30 days, with Heart and Amen buttons.

**Goals**
- Three levels: **group** (set by the group leader), **unit** (set by that unit's leader or the group leader),
  **personal** (each member sets their own).
- Each goal counts one thing (times, hours, people, studies or fruits) and repeats **every week**, **every month**,
  or covers **custom dates** (up to a year). Leaders can edit or end the goals they own.
- When a goal is reached, a celebration note appears on the group board once for that week, month or date range.

**Talk** (since December 18, 2026 the board and unit chats run on [Talk](../talk/README.md), which also opens from the header's Talk button)
- **Group board**: everyone in the group reads and posts.
- **Unit chat**: one per unit, visible only to that unit's members, its unit leader and the group leader.
- Group leaders pin announcements on the board; unit leaders and the group leader pin in a unit chat. Pinned messages stay at the top, and the Overview lists them.
- Authors edit or remove their own messages; the same leaders can remove any message in their space.
- Any emoji as a reaction, pictures and files, unread marks and live updates. Messages are kept 90 days. Heart and Amen stay on activity entries.

## Who sees what

| Who | Can |
| --- | --- |
| Unassigned member (no group yet) | Open the app and see "Not in a group yet"; nothing else until a leader places them |
| Member placed in the group | See the group's goals, totals, every member's numbers, recent activity and the board; post and react; log their own activity; set personal goals; read and post in their own unit's chat |
| Group-only member (no unit) | Everything above except a unit chat |
| Unit leader (by appointment) | Above, plus unit goals and pinning/removing in their unit's chat |
| Unit leader of a unit in another group | Only that unit: its members' numbers and entries, unit goals, students, unit care items and unit chat. Never the group board or the rest of the group |
| Group leader (by appointment) | Above, plus group goals, both units' chats, pinning and removing anywhere in the group |
| Another group | Nothing from this group |

Leadership comes from the member appointments (as in Gospel Planning): a leader of a group they are not placed in can open it
from the Group switcher. Every request rechecks the signed-in member, placement and appointment in the database, so a move or an
ended appointment takes effect on the next refresh. Entries keep the group and unit they were logged in.

## How it is built

- Database: `supabase/migrations/20261202180000_group_goals.sql` (goals, progress, talk) and `20261202190000_group_hub.sql` (students, care, attendance, calendar; renames the app to Our Group). Private `app_private.gg_*` tables with row level security
  and no direct browser access; one read function and one command function behind the member's session; retry-safe request IDs;
  version checks on entries and goals; a history table that records who did what, never message or note text.
- Server: `app/api/group-goals` (read) and `app/api/group-goals/command` (write): signed-in members only, same-origin JSON,
  strict field checks in `lib/group-goals/contract.ts`, plain error messages, no caching.
- Screens: `app/modules/group-goals/page.tsx` and `components/group-goals/*` (own pieces in `components/group-goals/kit.tsx`, styles in
  `group-goals.css`, December 2026 look). The Gospel plan and roles sections are `gospel-plan.tsx` and `gospel-roles.tsx`, reading
  `app/api/gospel-planning` (the leader parts in `gp_private`).

## Typed text in the retry log (December 18, 2026)

Before December 21 every command was also kept in full in `app_private.gg_receipts` (activity notes, board posts, care titles and details,
student notes), with no end date, only so a retried request returns the same answer. Migration
`supabase/migrations/20261218010000_our_group_receipt_digest.sql` keeps a SHA-256 fingerprint instead (like Gospel Planning's
receipts), rewrites the two command functions to compare and store it, and drops the stored copies (one app plan, decision og-d01,
recommended option assumed: purge now, fingerprint from then on). Retries of earlier requests still match. Results never held text.
Nothing else changes.

Applied on December 21 UTC under a lock that required an empty table. The table had zero receipts before and after the rewrite. The separate full vacuum completed. Readback confirmed the command text column is absent, the digest functions are installed and row security remains active. See the [migration ledger](../HOSTED-MIGRATION-LEDGER.json).

## Checks (December 2, 2026, fictional data only)

| Check | Result |
| --- | --- |
| `npm run typecheck` and `npm run build` | Passed |
| `tests/group/group-goals.test.ts` (contract, limits, messages, display helpers) | 7 passed |
| `tests/group/group-goals-database.test.ts` (PGlite, all migrations, fictional seed) | 100 assertions passed |
| `tests/group/group-hub-database.test.ts` (students, Contacts link with a stand-in table, care privacy, attendance, calendar) | 74 assertions passed |
| `tests/browser/group-goals.spec.ts` and `group-hub.spec.ts` (phone size, real page, real SQL in memory) | 2 passed |
| Related: `tests/appearance.test.ts`, `tests/fresh-start.test.ts`, `tests/open-access-group-placement-database.test.ts`, `tests/gospel-planning/gospel-planning-database.test.ts` | Passed |

Not run: the full repository suite (needs Anthony's explicit approval). No hosted database, real sign-in or physical phone was used.

Run again:

```bash
node --experimental-strip-types --test tests/group/group-goals.test.ts tests/group/group-goals-database.test.ts tests/group/group-hub-database.test.ts tests/group-receipt-digest-database.test.ts
npm run build && npx playwright test tests/browser/group-goals.spec.ts tests/browser/group-hub.spec.ts --trace off
```

## Release

Done on 2026-12-02: PR #111 merged, both migrations applied and read back (module `group-goals` approved and named Our Group, twelve `gg_` tables with row level security, public wrappers executable by `authenticated` only), recorded in the [ledger](../HOSTED-MIGRATION-LEDGER.json), and deployed. Group and unit leaders come from the appointments in Members, so keep those current.
