# Groups & Gospel Planning (joined Our Group)

**Moved, December 18, 2026 (group merge, one app plan build thread B1).** The leaders' parts (Gospel Review, Gospel Plan,
Request for Overseer and the Publisher and Overseer roles) are now the **Gospel plan** and **Gospel roles** sections of
[Our Group](../group-goals/README.md#group-merge-one-app-plan-build-thread-b1-december-18-2026). Member Updates became
leaders-only follow-ups in Our Group's Care; preaching sessions, availability, places and the Scheduler role are the
[Preaching](../preaching/README.md) module. `/modules/gospel-planning` now redirects to `/modules/group-goals?section=plan`
(`?tab=manage` to the roles section), and the Gospel Planning tile is retired once migration `20261219020000_group_merge`
is applied. Nothing is deleted: the `gp_private` tables stay, and the unused session, availability, place and update tables are
refused with `GP_MOVED`. Everything below describes the module as it was and stays for history.

## Current state

- Live on lvz.app. Migration `20261024150000_gospel_planning_core` was applied on 2026-10-24, and the open-access migration `20261024170000` the same day approved the module and opened it to every signed-in member. The owner manages it with no grant row.
- Group-only members take part in their group; unit-scoped Member Updates do not apply to them. Leaders can open any group they lead by appointment (group switcher, optional `groupId` on group actions) even when placed elsewhere.
- No meeting places or Gospel roles were configured at the last check (2026-10-25). Still to do: first setup (below) and signed-in live checks.
- Draft PR #11 (`feature/gospel-planning-r1`, fictional preview and review SQL) was never merged; its useful parts were rebuilt in #68.

## My Preaching moved (December 18, 2026)

My Preaching is now its own module, [Preaching](../preaching/README.md) (plan choice pr-d01 a). This page keeps My Group and Manage; the dock's Preaching button opens the new module. The section below describes the old tab and stays for history. The `gp_private` preaching tables stay in place, unused; the Gospel Review week counts still read them (now always 0) until the group parts are rebuilt (thread B1), which should read the Preaching module instead.

## What it does

One app at `/modules/gospel-planning`. Dock: Preaching (left), the center Apps button, My Group (right); More holds Manage Gospel Planning for module managers. A sideways swipe also changes tab.

**My Preaching** (every member with access)
- Next: the next session and anything waiting on you (answer it, or record the result).
- Your availability: a few time ranges, optionally weekly for up to four weeks, with skipped weeks. Saving availability is not agreeing to a session.
- Plan a session: date, time, approved meeting place, one or two partners from your own group. It starts as **Proposed**.
- A leader in scope publishes it. Partners then answer: **Awaiting partner** until everyone accepts, then **Confirmed**.
- Changing the time, place or partners returns the session to Proposed; after it is published again everyone confirms the new version (**Please reconfirm**). Old answers stay in history. A missing answer never becomes a cancellation or a result.
- After the session, one partner records **one shared result** (completed or not held, with an optional note). The other partner sees it and can correct it with a reason; history is kept. Totals never double.
- Follow-up: **Open in Contacts** and **Create follow-up in Contacts** go to the separate Contacts app, which applies its own access checks. No session or contact data is passed.

**My Group** (four sections, in the Wayfinders order)
1. **Member Updates**: private to unit leaders (their unit) and group leaders. Optional "about" member, support needed, next action and "I will take the next action". Never shown to the member, the group, overseers or in the published plan.
2. **Gospel Review**: week counts for leaders (planned, proposed, awaiting partner, confirmed, results recorded, result needed) and the published review.
3. **Gospel Plan**: group leaders keep a private draft; a group leader with the Publisher role publishes the exact version to the group. The published version stays until a newer one is published.
4. **Request for Overseer**: a unit or group leader sends a request to an assigned overseer. Only those two see it. The overseer answers or asks a question; the leader replies or withdraws. Full history, and the screen says who acts next.

**Manage** (module managers only): approved meeting places, and Gospel roles (Publisher, Scheduler for a group or one unit, Overseer for a group). Managing gives no access to plans, updates, requests or sessions.

Not in this release (by design): rankings or scores, cross-group or cross-age matching, automatic suggestions, automated texting or notifications, room reservations.

## Permission model

The defaults the module was built and released with:

| Who | Can |
| --- | --- |
| Any member with access | Own availability, own sessions, own group's names, the group's published plan |
| Unit leader | Publish and change sessions whose partners are all in their unit; Member Updates for their unit; read the group draft; send overseer requests |
| Group leader | Everything for their group's sessions and Member Updates; edit the group draft; send overseer requests |
| Publisher (role) | Publish the group plan; requires a current group-leader appointment |
| Scheduler (role) | Publish and change sessions for a group or one unit |
| Overseer (role) | Read and answer only requests assigned to them for that group |
| Module manager | Places and roles only |
| Technical admin title | Nothing extra |

Leadership comes from the existing member appointments. Every request rechecks the signed-in member, current placement, appointment, role and module grant in the database, so ended roles, moves and revoked access take effect on the next action or refresh. A group move does not carry old sessions, plans or results to the new group; past results keep their original group.

## How it is built

- Database: `supabase/migrations/20261024150000_gospel_planning_core.sql`, private schema `gp_private`, every table with row level security and no direct browser access. One trusted command and one read function, both behind the member's own session. Version checks on every change, retry-safe request IDs, an audit log with no note text, and no overlapping commitments for one person (serialized with the member system's shared lock).
- Server: `app/api/gospel-planning` (read) and `app/api/gospel-planning/command` (write): signed-in members only, same-origin JSON, strict field checking in `lib/gospel-planning/contract.ts`, generic error messages, no caching.
- Screens: `app/modules/gospel-planning`, `components/gospel-planning/*`, shared app frame, shared `ui-` building blocks and tokens only.

### Design: Liquid Opal, sky palette

Since October 24, 2026 every app shares one design language, Liquid Opal (the Atlas Study Rooms screen), and only the palette changes per app. Gospel Planning wears the sky-blue palette (blue `#1863a3` actions with an indigo gradient partner) on the shared material: gradient-tinted ground, frosted glass cards, pill segmented controls, round date chips and the floating dock. It has no Atlas screens of its own, so My Preaching follows `main-week`, My Group follows `organization-members` and Manage follows `mission-manage`. The palette is registered in `lib/module-styles.ts` (key `gospel-planning`) with its light and dark token blocks in `styles/lvz-tokens.css`. Module CSS uses tokens only. Side-by-side captures: [Atlas build](../design/atlas-build/README.md) (`gospel-*.jpg`).

## Checks

```bash
node --experimental-strip-types --test tests/gospel-planning/gospel-planning.test.ts tests/gospel-planning/gospel-planning-database.test.ts
node scripts/gospel-planning/test-races.mjs
npm run build && npx playwright test tests/browser/gospel-planning.spec.ts
```

The database test runs every migration plus the fictional seed and `supabase/tests/gospel_planning.sql` in PGlite (116 assertions on 2026-10-24). The races script uses a local disposable PostgreSQL 16 cluster with two connections (9 cases: overlapping acceptances, answer vs change, stale publish, double report, revoked access, ended leadership, simultaneous first saves, lock-guarded commitments, private tables). The browser spec runs the real SQL in an in-process database (9 cases). No hosted database, real sign-in or physical phone has been used.

## First setup (owner, in the app)

1. In Organization, make sure group leaders (and unit leaders) are appointed.
2. In Manage, add the approved meeting places, assign Publisher to each group leader who should publish, Scheduler where needed, and an Overseer for each group.
3. Live checks: signed-out API returns 401; a real leader saves and publishes a draft; a real member saves availability; a session goes Proposed, Awaiting partner, Confirmed; one shared result; a member in another group sees none of it; one physical phone check.

Open policy questions from the review: confidential history of Member Updates and overseer requests after a leader changes, cross-group sessions, report fields beyond completed or not held, and how often to ask for reconfirmation.
