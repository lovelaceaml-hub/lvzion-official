# Worship Duty

[Open the app](https://lvz.app/modules/worship-duty)

Service duty scheduling inside LV Zion Official: who serves which duty at each service, change requests, availability and the Presider's song plan. Services, people, qualifications and songs start empty and are created in this app; nothing is imported from any other application. An empty schedule is a valid state.

## Current state

- Live on lvz.app since 2026-10-24 (PR #48), with `LVZ_WORSHIP_DUTY_ENABLED=true` in Vercel Production. The page and API also need the normal production settings (`lib/worship-duty/activation.ts`).
- The five Worship migrations were applied on 2026-10-15 (hosted versions `20261015020427` to `20261015020511`) and renamed in the repository to `20261024160000` to `20261024160400` on 2026-10-24 so they sort after the Study Rooms migrations. The stored SQL matches the source byte for byte apart from comments and the tile accent. **Do not reapply them**; the mapping is in the [ledger](../HOSTED-MIGRATION-LEDGER.json).
- Hosted readback on 2026-10-24: module approved, the owner holds the manager grant and the song-editor appointment, all 8 Worship departments mapped, no services yet.
- Never yet verified: a real owner setup on lvz.app, a member reading a real duty, and a physical phone.

## Who can do what

Since Anthony's 2026-10-24 open-access decision every signed-in member can open Worship Duty and see their own duties. Everything else stays role-gated:

| Section | Who |
|---|---|
| Schedule, My Duties | every signed-in member (own duties, own requests, own availability) |
| Presider | the member assigned as Presider for that service, or a song editor |
| Manage | a manager of the duty's department who also holds the Worship participation (`manager`) grant |
| Setup | the owner |

Technical, group, unit and department titles are not interchangeable and grant nothing here on their own. The server takes identity from the verified session and checks role, service, department and grant in PostgreSQL; it never trusts an actor or role sent by the browser. Ordinary members do not see other groups' names; department managers see only the names their duty administration needs.

## What it does

- **Dock:** My Duties on the left; on the right Manage, Presider or Schedule (the member's main working view); More holds the other sections, Setup (owner) and Reload. The palette is Liquid Opal sapphire, in light and dark.
- **My Duties:** summary counts and duty cards; request a change or withdraw the request (asking does not release the duty: the member stays assigned until a manager decides); the full schedule of a chosen service; day availability.
- **Presider:** the song plan for one exact service (preparation songs in order, Glory, and Thanks and Choir where they apply); save and confirm. "Copy song plan" only fills a local preview and the clipboard; nothing is sent.
- **Manage:** monthly planner (list or month calendar) that stages up to 40 changes and saves them as one reviewed, all-or-nothing batch; single-service editing; change requests waiting for a decision.
- **Setup (owner):** Services (create as draft, edit, publish, cancel), People (department participation, Worship participation grant, qualifications, scheduling and song-editor grants, per-service availability, manual-only preference) and Songs (approved catalog). Publishing a service adds personal activities to members' week; rescheduling updates them and reopens that service's song plan.
- Limits shown in the app: 80 services over 90 days, 120 setup services over a year, 200 active people, 500 songs.

Not built, each needing its own approval: automatic fill, recurring service generation, song history analytics, push, email or calendar delivery, and configurable extra duty pairs.

## Asking off and covering (My Week)

Built December 2026, waiting for release. Migration `20261216213000_my_week_cover` is **not applied**; until it is, My Week hides the cover section and "I can't make it" sends the ordinary change request.

- **I can't make it** (My Week) runs the existing `request` command and, in the same step, records an optional reason and opens the duty for cover. The member stays assigned until the leader answers. The plain **Request change** here is unchanged and is not offered to anyone.
- **Open duties that need cover** lists empty duties and duties opened for cover, only for members who are qualified, in the department, available and not already on a duty that cannot be paired (`app_private.worship_can_cover`, the one place to change that rule). The list never says who asked off or why (a member of the same group can still see the assigned name in the service schedule, as before).
- **I can cover** is an offer, not an assignment. The duty's leader sees it in Manage with **Choose (name)**, which uses the existing `resolve` or `assign` command and all its checks.
- Leaders get the generic "Update available" line in Home, Updates. Nothing sends email, text or push.
- Code: `components/my-week.tsx`, `lib/my-week/`, `lib/worship-duty/cover-contract.ts`, `cover-handler.ts`, `app/api/worship-duty/cover/route.ts`. Tests: `tests/my-week.test.ts`, `tests/my-week-database.test.ts`, `tests/browser/my-week.spec.ts`.

## Duty rules

Eight departments, 27 duties, with stable keys (`lib/worship-duty/domain.ts`):

- Worship: Presider, Opening Prayer, Thanks Prayer, Closing Prayer
- Usher Sisters: Door, Front, Back
- Usher Brothers: #1, #2, Lobby Security
- Lobby: Desk #1 and #2
- Translation: #1 and #2
- Media: Booth #1 and #2
- Parking Lot: #1 to #5
- Offering: #1 to #6

Scheduling rules:

1. Normally one duty per person per service (not per day).
2. The one built-in exception: exactly two duties when they are Thanks Prayer or Closing Prayer plus one usher duty (Door, Front, Back, #1 or #2). Lobby Security is not an usher for this rule. Opening Prayer never pairs. Three duties are always rejected. Any other pair needs separate recorded approval; none are seeded.
3. Eligibility needs active membership, active department membership, the duty qualification, Worship access and availability. A new Unassigned account is not a qualified worker.
4. Unset weekly availability counts as available. A day off blocks that local date; a per-service exception is narrower. Evening availability covers Saturday, Tuesday and feast evenings. Manual-only members may be assigned by hand but are left out of suggestions.
5. Changing availability, asking for a change or withdrawing a request never silently releases a duty. Stale saves fail instead of overwriting another manager. Started or cancelled services and sung song plans are protected history.
6. Each service's start time is authoritative, in America/Los_Angeles regardless of the device; skipped and repeated daylight-saving times are rejected.

Service applicability: every service has a Glory song. Sabbath Day and Third Day have Choir and Closing Prayer. Thanks Prayer applies to the morning service on Sabbath Day or a feast, not Third Day, Prayer Week or Preaching Week. Other worship labels count as feasts; a missing type counts as Sabbath Day. Which services exist is decided only by services created in this app.

## How it is built

- Screens: `app/modules/worship-duty/page.tsx` and `setup/page.tsx`; `components/worship-duty/` (`connected-workspace.tsx`, `monthly-planner.tsx`, `setup-workspace.tsx`).
- API: `app/api/worship-duty/route.ts` and `setup/route.ts`, through `lib/worship-duty/http-handler.ts` and `setup-handler.ts` with whitelisted commands. Signed out returns 401; a stale write (database code 40001) returns 409.
- Database: private `app_private.worship_*` tables and public wrappers `worship_workspace`, `worship_command`, `worship_workspace_v2`, `worship_lookup`, `worship_setup_workspace`, `worship_setup_command` and `worship_batch`, from migrations `20261024160000` (review), `160100` (queries), `160200` (registration: owner-only grant, adds any missing Worship departments), `160300` (setup) and `160400` (operations), plus the access changes in `20261024170000`.
- Data: 19 `app_private.worship_*` tables with row level security and no direct browser access (17 from the first migration, then service-editor grants and setup versions), among them departments (mapped onto the foundation departments), the 27-duty catalog, services (UTC start and end, type, period, lifecycle, version), qualifications, roster preferences, weekly and per-service availability and days off, approved extra pairs (a CHECK forbids Opening Prayer), assignments (one versioned cell per service and duty), requests (tied to the assignment version), song-editor grants, songs and programs, and an audit table. Nothing is cascade-deleted.
- Integrity: writes take the foundation's advisory lock (`741085`) and lock the service row; a database trigger enforces applicability, membership, qualification, availability, the pairing exception and the two-duty maximum, so none of it relies on the browser.

## Checks

```sh
node --experimental-strip-types --test tests/worship-duty*.test.ts
npm run build
```

Real local stack (local Auth, PostgREST and PostgreSQL 16; fictional data; mail only to example.invalid). Build first with `npx next build`, use a new directory for every run and never point it at a hosted backend:

```sh
LVZ_SIGNUP_INTEGRATION=true LVZ_WORSHIP_INTEGRATION=true node tests/integration/start-worship-stack.mjs
LVZ_WORSHIP_INTEGRATION=true node scripts/test-worship-integration.mjs
LVZ_WORSHIP_INTEGRATION=true node scripts/test-worship-browser.mjs
node tests/integration/stop-worship-stack.mjs
```

On a Mac set `LC_ALL=en_US.UTF-8` or PostgreSQL refuses to start. `LVZ_CHROMIUM_PATH` reuses an installed Chromium; `LVZ_WORSHIP_SCREENSHOT_DIR` saves screenshots. Last recorded run (2026-10-24): 9 of 9 integration checks and 47 of 47 browser checks.

## Turning it off

Set `LVZ_WORSHIP_DUTY_ENABLED=false` in Vercel Production and redeploy, or restore the previous deployment. Keep the Worship tables and audit history; never drop them or roll back another module's migration. Any future schema change needs a new migration that sorts after the latest hosted version, a read-only check first, and a ledger entry.
