# Preaching

[Open the app](https://lvz.app/modules/preaching)

## Current state

- Built in the one app plan (thread A4, December 18, 2026). Slice 1 is in the repository: migration `20261218220000_preaching_module` is **not applied** to the hosted database. Release is the coordinator's call (Anthony's rule of 2026-12-18).
- Production starts empty: no places, sessions or availability. The old Preaching Companion data was empty, so nothing moves.
- My Preaching left Groups & Gospel Planning on 2026-12-18 (plan choice pr-d01 a). Gospel Planning keeps My Group and Manage; its dock links here. Its old preaching tables (`gp_private.sessions` and the rest) stay in place, unused and empty; B1 rebuilds the group parts.

## Anthony's choices (One app plan page, 2026-12-17 and 2026-12-18)

- pr-d01 a: Preaching is its own module, lifted out of Gospel Planning.
- pr-d02 a, pr-d05 b: a member's own plan is official at once; the leaders of every member in it review it afterwards (Looks good, or Do not approve with a reason the partners see).
- pr-d03 a: load the 290 public places from the old app only after Anthony reviews the list (a named request to the coordinator, not done yet).
- pr-d04 c: partners may come from any group. The partner list shows names only.
- s02 yes: counts recorded with a result fill Our Group (slice 5). s01, s03, s04, s05 no.
- Not answered yet, recommended option in use: pr-d06 c (LV Mission stays out), pr-d07 a, pr-d08 a, pr-d09 a (counts fill that day's Our Group number and lock it for those members), pr-d10 a (either group's leader reviews a cross-group plan), pr-d11 a (one notice per new member plan).

## What it does

Dock (icons only): Preaching, Schedule, Places, More (Manage places for managers, and a link to My Group and Gospel Planning). From 640px wide the list stays on the left and the open session on the right (equal halves below 900px), following the iPhone Duo rule.

**My preaching**: Next, Waiting on you (answer, or record the result), My week, and My availability (weekly times or single days; only the member and their leaders see it).

**Plan a session**: day, from and to, a place, one or two partners from any group, or "Partner needed" to go alone and post it on the group schedule. A member's plan is published at once; partners confirm or say they can't. A leader can turn off "I am taking part" to plan for members they lead; that plan is a proposal until they publish it.

**Changes**: the creator or a leader changes anything; another partner can change only the place, with a reason. Everyone confirms the new version. Old answers stay in history.

**Result**: after the session, any partner who confirmed records one shared result (We went or Not held, with a note). Another partner can correct it with a reason; earlier versions are kept.

**Schedule**: the published sessions of your group by day (names, time and place only). Leaders see "To review" for plans by members they lead.

**Places**: every member sees the list by region with kind and "teams at once". Managers add, change and remove places. A full place only warns; it never blocks a plan.

Leaders can also enter availability for a member they lead, with how they heard (in person, phone, message, other) and a reason; the member gets a notice.

## Data and safety

- Tables `app_private.preach_*` with row security on and no member grants. Members use only `public.preaching_workspace(date)` and `public.preaching_command(text,jsonb,uuid)`.
- Access: `app_private.module_allowed` for use, `app_private.module_manager` for places. Commands are retry safe (receipts with a digest) and audited without text. No overlapping commitments for anyone in a session (shared lock with the member system).
- My Week items (`module_activities`, `preach:<session>:<member>`) and notices without text (`module_notices`).
- Little can read the workspace and save commands (area `preaching`), always after the member says Yes.

## Checks

- `tests/preaching-database.test.ts` (74 database assertions on PGlite, fictional members)
- `tests/preaching.test.ts` (contract)
- `tests/browser/preaching.spec.ts` (real page, real SQL in PGlite)
- `scripts/focused-checks.mjs` area `preaching`.

## Rollback

Before any session exists: `update app_private.app_modules set status='retired' where module_key='preaching'` hides it. The migration only adds objects; dropping `app_private.preach_*`, the two public functions and the module row removes it.

## Still to build

- Slice 2: favorite places and regions, member place requests approved by managers, the 290 place list for Anthony's review.
- Slice 3: Suggest teams and Cast lots (proposed sessions), publish a whole week.
- Slice 4: day of check (Coming or Cannot), joining a Partner needed session.
- Slice 5: counts in the result fill that day's Our Group number and lock it.
