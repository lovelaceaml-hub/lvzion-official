# Worship Duty · Guidance Teachers

[Worship Duty](../worship-duty/README.md) › Guidance Teachers

Anthony placed Guidance Teachers inside Worship Duty on December 21, 2026. The October registry key stays internal for permissions, scheduling and history. The old address redirects to `/modules/worship-duty/guidance-teachers`. The [handoff](../HANDOFF.md) tracks publication.

## Current state

- Live since 2026-10-31: deployment `dpl_FYf8yWy8KubKWWUP629zveGWQREA` (commit `0f1405d`), migration `20261031155741_guidance_teachers` applied the same day (see the [ledger](../HOSTED-MIGRATION-LEDGER.json)). Do not replay it.
- Readback at release: module approved, owner can manage, four private tables with row level security and no direct API access, three public `SECURITY INVOKER` wrappers for `authenticated` only, zero services, slots, audit rows and new grants. The calendar starts empty.
- Never yet verified: a real signed-in assignment on lvz.app and a phone check. Start at Apps, Worship Duty, Guidance Teachers, Manage, Add service, then assign two teachers in each sanctuary.

## Approved design decisions

1. Schedule worship duties / volunteer shifts.
2. Coordinators assign; members cannot self-sign up.
3. Coordinators and assigned members use the schedule.
4. Show the full selected-date schedule with the current member's duties highlighted.
5. Stack one card per worship service.
6. Schedule Guidance Teachers only.
7. Simple icons and slim persistent bottom navigation with the center Apps launcher.
8. Use the shared Worship Duty palette and compact layout.
9. Tap a slot, search members, select and confirm the assignment.
10. A date selector at the top chooses the services to display.

Every service has exactly four slots: Main Sanctuary 1 and 2 and Small Sanctuary 1 and 2. Both locations appear inside the same service card. Service times and real assignments are not inferred from prototype examples. The live calendar starts empty.

## Use

Open Apps › Worship Duty › Guidance Teachers. Schedule is the default view (dock left). The dock's right button is Manage for managers and My duties for everyone else; More holds Refresh schedule (and My duties for managers). My duties filters the selected date; the full schedule is one tap away. Manage adds a named service with its date/start/end time; tapping a slot opens the member picker. Assigned slots can be replaced or cleared. Future service details can be edited or cancelled. Past services are read-only; cancellation retains history. Times are explicitly Las Vegas local time.

The schedule requires both Worship Duty and its teacher section to be open. Only Worship Duty appears in Apps. The member sees their own teaching activities on the Worship Duty calendar and in My Week. For the full schedule, only a module manager or a member assigned to at least one non-cancelled Guidance Teachers service receives the schedule. Other signed-in members see a neutral access notice, not names. Candidate search is manager-only and returns active members' names, IDs and availability only. It never returns contact details or organizational placement. Coordinators require a current explicit `manager` grant on this module; other-app management does not confer it. The existing bootstrap owner manages through the central owner-everywhere rule. No new coordinator grants are seeded.

## Integrity and privacy

Four fixed rows are created transactionally with each service. A member cannot occupy multiple slots in one service or overlapping Guidance Teachers services. A shared module-level transaction lock protects assignment and service-time changes against races. Every edit carries an expected service version; stale devices cannot silently overwrite. Request receipts make identical retries idempotent, and altered payloads cannot reuse a request ID. Every successful change has an audit row.

The API uses the existing verified-member session and bounded same-origin JSON body reader. It accepts no caller-selected actor or role. Public RPC wrappers use SECURITY INVOKER; private implementations explicitly check `auth.uid()`, member identity and module authority before accessing private RLS-enabled tables. Direct table permissions are revoked. Responses are private/no-store. There is no local-storage roster, polling loop, public demo route, sample schedule, email/push side effect or service-role browser key. The app updates only its own My Week activity rows.

## Verification and release

Focused commands, not the repository-wide suite:

```
node --experimental-strip-types --test 'tests/guidance-teachers/*.test.ts'
npm run build
```

The domain/HTTP checks cover Las Vegas dates/DST, strict contracts, four slots, unauthorized requests, origin failure, stale writes and fail-closed responses. The PGlite test applies the actual member foundation with fictional local identities and verifies permissions, duplicate/overlap checks, receipt replay, cancellation/history, activity sync and private-table access. It never contacts production.

The PGlite test loads `supabase/migrations/20261031155741_guidance_teachers.sql` directly. Synthetic tests do not prove a real signed-in hosted member transaction.

The Supabase advisor reports "RLS enabled, no policy" on the four private tables. That is intended deny-by-default storage reached only through the checked functions; do not add permissive policies to silence it.
