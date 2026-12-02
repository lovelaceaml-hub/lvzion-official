# Group Goals

Requested by Anthony on December 2, 2026. Status: **built on branch `claude/stoic-babbage-y3r2ae`, not live.**
The database migration is not applied to the hosted database and nothing is deployed. Both wait for Anthony's approval.

## What it does

One app at `/modules/group-goals` (Apps, Group Goals) for a group and its units to set goals, log progress,
encourage each other and talk. It starts empty: no goals, entries or messages are seeded.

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

**Talk**
- **Group board**: everyone in the group reads and posts.
- **Unit chat**: one per unit, visible only to that unit's members, its unit leader and the group leader.
- Group leaders pin announcements on the board; unit leaders and the group leader pin in a unit chat. Pinned messages stay at the top.
- Authors edit or remove their own messages; the same leaders can remove any message in their space.
- Heart and Amen on any message. The page refreshes every 30 seconds while open.

## Who sees what

| Who | Can |
| --- | --- |
| Unassigned member (no group yet) | Open the app and see "Not in a group yet"; nothing else until a leader places them |
| Member placed in the group | See the group's goals, totals, every member's numbers, recent activity and the board; post and react; log their own activity; set personal goals; read and post in their own unit's chat |
| Group-only member (no unit) | Everything above except a unit chat |
| Unit leader (by appointment) | Above, plus unit goals and pinning/removing in their unit's chat |
| Group leader (by appointment) | Above, plus group goals, both units' chats, pinning and removing anywhere in the group |
| Another group | Nothing from this group |

Leadership comes from the member appointments (as in Gospel Planning): a leader of a group they are not placed in can open it
from the Group switcher. Every request rechecks the signed-in member, placement and appointment in the database, so a move or an
ended appointment takes effect on the next refresh. Entries keep the group and unit they were logged in.

## How it is built

- Database: `supabase/migrations/20261202180000_group_goals.sql`. Private `app_private.gg_*` tables with row level security
  and no direct browser access; one read function and one command function behind the member's session; retry-safe request IDs;
  version checks on entries and goals; a history table that records who did what, never message or note text.
- Server: `app/api/group-goals` (read) and `app/api/group-goals/command` (write): signed-in members only, same-origin JSON,
  strict field checks in `lib/group-goals/contract.ts`, plain error messages, no caching.
- Screens: `app/modules/group-goals/page.tsx` and `components/group-goals/*`, reusing the Gospel Planning sheet and card pieces.
  Meadow-green palette in `styles/lvz-tokens.css` (key `group-goals` in `lib/module-styles.ts`).

## Checks (December 2, 2026, fictional data only)

| Check | Result |
| --- | --- |
| `npm run typecheck` and `npm run build` | Passed |
| `tests/group-goals.test.ts` (contract, limits, messages, display helpers) | 6 passed |
| `tests/group-goals-database.test.ts` (PGlite, all migrations, fictional seed) | 85 assertions passed |
| `tests/browser/group-goals.spec.ts` (phone size, real page, real SQL in memory) | 1 passed |
| Related: `tests/appearance.test.ts`, `tests/fresh-start.test.ts`, `tests/open-access-group-placement-database.test.ts`, `tests/gospel-planning-database.test.ts` | Passed |

Not run: the full repository suite (needs Anthony's explicit approval). No hosted database, real sign-in or physical phone was used.

Run again:

```bash
node --experimental-strip-types --test tests/group-goals.test.ts tests/group-goals-database.test.ts
npm run build && npx playwright test tests/browser/group-goals.spec.ts --trace off
```

## Release (needs Anthony's approval)

1. Merge the pull request.
2. Apply `20261202180000_group_goals.sql` to Supabase project `otecqlkqirncotytbfns`, then read back: module `group-goals`
   approved, six `gg_` tables with row level security, zero rows, public wrappers executable by `authenticated` only.
   Record it in `docs/HOSTED-MIGRATION-LEDGER.json`.
3. Deploy lvz.app deliberately (automatic Git deployments stay off) and check the signed-out API returns 401.
4. Anthony opens Apps, Group Goals on his phone and confirms his group and both units appear.

Group and unit leaders come from the existing appointments in Members; make sure Anthony's group leader and unit leader
appointments are current before step 4.

Screenshots (fictional data): [member progress](screenshots/group-goals-progress-member.png), [leader talk](screenshots/group-goals-talk-leader.png), [leader goals](screenshots/group-goals-goals-leader.png).
