# Our Group (route: Group Goals)

Requested by Anthony on December 2, 2026. Status: **live on https://lvz.app since December 2, 2026** (Apps, Our Group). Never yet verified: a real signed-in group using it, and a physical phone.
Released from main `9b14db3` (PR #111): migrations `20261202180000_group_goals` and `20261202190000_group_hub` applied and read back on December 2, 2026; production deployment `dpl_FvUYmhYhHrEi9vB5om4czCjAHtUy`.

## What it does

One app at `/modules/group-goals` (Apps, Our Group) for a group and its units to set goals, log progress,
encourage each other and talk. It starts empty: no goals, entries or messages are seeded.

**Overview** (opens first, laid out like Contacts)
- Log activity, this week's studies and students studying, pinned announcements.
- **Your next steps** for the coming week: your students' next steps, care items assigned to you, events you haven't answered.
- **Our group at a glance**: counts that open the matching section, and the next events and goals.

**Students** (Bible study)
- Each member adds the people they study with: name, stage (Met, Studying, Preparing for baptism, Baptized, New member care, Paused),
  lessons so far, next step and date, and an optional note. **Everyone in the group sees the names** (Anthony's choice, 2026-12-02).
- Status filters with counts, search by student or teacher, and "Only my students".
- Optional link to one of the teacher's **own Contacts** records. Phone numbers and notes stay in Contacts; only the teacher sees that a
  link exists and gets "Open in Contacts". A leader editing the student keeps the link.
- The teacher and leaders over that unit edit or remove a student (history is kept).

**Care**
- **Prayer requests** for the whole group with a Praying button; mark Answered.
- **Care needs** (visit, call, help), optionally about a member, shown to everyone or **leaders only** (plus the person who raised it and anyone assigned).
  Leaders assign who follows up; that person marks it done. The member a leaders-only need is about does not see it.
- Leaders see **Missed the last two services** for the people they lead, with a one-tap "Add care need".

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
- Screens: `app/modules/group-goals/page.tsx` and `components/group-goals/*`, reusing the Gospel Planning sheet and card pieces.
  Meadow-green palette in `styles/lvz-tokens.css` (key `group-goals` in `lib/module-styles.ts`).

## Typed text in the retry log (December 18, 2026)

Until now every command was also kept in full in `app_private.gg_receipts` (activity notes, board posts, care titles and details,
student notes), with no end date, only so a retried request returns the same answer. Migration
`supabase/migrations/20261218010000_our_group_receipt_digest.sql` keeps a SHA-256 fingerprint instead (like Gospel Planning's
receipts), rewrites the two command functions to compare and store it, and drops the stored copies (one app plan, decision og-d01,
recommended option assumed: purge now, fingerprint from then on). Retries of earlier requests still match. Results never held text.
Nothing else changes.

Status: written and tested on fictional data only (`tests/group-receipt-digest-database.test.ts`). **Not applied to the hosted
database.** It is a production data correction and waits for Anthony's yes. After applying: run
`vacuum (full) app_private.gg_receipts;` on its own so the removed text is not left in dead rows, read back that the `command`
column is gone and every row has a fingerprint, then record the date, row count and result here and in the migration ledger.
Copies inside Supabase's own backups age out on Supabase's schedule.

## Checks (December 2, 2026, fictional data only)

| Check | Result |
| --- | --- |
| `npm run typecheck` and `npm run build` | Passed |
| `tests/group-goals.test.ts` (contract, limits, messages, display helpers) | 7 passed |
| `tests/group-goals-database.test.ts` (PGlite, all migrations, fictional seed) | 100 assertions passed |
| `tests/group-hub-database.test.ts` (students, Contacts link with a stand-in table, care privacy, attendance, calendar) | 74 assertions passed |
| `tests/browser/group-goals.spec.ts` and `group-hub.spec.ts` (phone size, real page, real SQL in memory) | 2 passed |
| Related: `tests/appearance.test.ts`, `tests/fresh-start.test.ts`, `tests/open-access-group-placement-database.test.ts`, `tests/gospel-planning-database.test.ts` | Passed |

Not run: the full repository suite (needs Anthony's explicit approval). No hosted database, real sign-in or physical phone was used.

Run again:

```bash
node --experimental-strip-types --test tests/group-goals.test.ts tests/group-goals-database.test.ts tests/group-hub-database.test.ts tests/group-receipt-digest-database.test.ts
npm run build && npx playwright test tests/browser/group-goals.spec.ts tests/browser/group-hub.spec.ts --trace off
```

## Release

Done on 2026-12-02: PR #111 merged, both migrations applied and read back (module `group-goals` approved and named Our Group, twelve `gg_` tables with row level security, public wrappers executable by `authenticated` only), recorded in the [ledger](../HOSTED-MIGRATION-LEDGER.json), and deployed. Group and unit leaders come from the appointments in Members, so keep those current.

Screenshots (fictional data): [leader overview](screenshots/our-group-overview-leader.png), [leader calendar](screenshots/our-group-calendar-leader.png), [leader care](screenshots/our-group-care-leader.png), [member progress](screenshots/group-goals-progress-member.png), [leader talk](screenshots/group-goals-talk-leader.png), [leader goals](screenshots/group-goals-goals-leader.png).
