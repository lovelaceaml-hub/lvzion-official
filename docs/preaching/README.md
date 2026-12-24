# Preaching

[Open the app](https://lvz.app/modules/preaching)

## Current state

- Live since December 18, 2026, built in the one app plan (thread A4). Slice 1 is the core (PR #186, migration `20261218220000_preaching_module`). Slice 2 adds favorites and place suggestions (migration `20261219000000_preaching_places`). Slice 3 adds Suggest teams, Cast lots and Publish week (migration `20261219010000_preaching_week`). Slice 4 adds the day-of check and joining a Partner needed session (migration `20261219021000_preaching_day`). Slice 5 adds people counts on the result and fills Our Group (migration `20261219090500_preaching_counts`, after `20261219020000_group_merge`). All five Preaching migrations are **applied** to the hosted database (December 18, 2026: the first four with deployment `dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn`, `preaching_counts` with the follow-up release; see the ledger). The 290 public places were loaded on December 24, 2026, after Anthony's yes (9 regions, 134 areas).
- Production starts empty: no places, sessions or availability. The old Preaching Companion data was empty, so nothing moves.
- My Preaching left Groups & Gospel Planning on 2026-12-18 (plan choice pr-d01 a). The group parts of Gospel Planning are now inside Our Group (B1, PR #205); `/modules/gospel-planning` redirects there. The old preaching tables (`gp_private.sessions` and the rest) stay in place, unused and empty.

## Anthony's choices (One app plan page, 2026-12-17 and 2026-12-18)

- pr-d01 a: Preaching is its own module, lifted out of Gospel Planning.
- pr-d02 a, pr-d05 b: a member's own plan is official at once; the leaders of every member in it review it afterwards (Looks good, or Do not approve with a reason the partners see).
- pr-d03 a: load the 290 public places from the old app after Anthony reviews the list. Done December 24, 2026: he chose "Load all 290 now".
- pr-d04 c: partners may come from any group. The partner list shows names only.
- s02 yes: counts recorded with a result fill Our Group (slice 5). s01, s03, s04, s05 no.
- Not answered yet, recommended option in use: pr-d06 c (LV Mission stays out), pr-d07 a, pr-d08 a, pr-d09 a (counts fill that day's Our Group number and lock it for those members), pr-d10 a (either group's leader reviews a cross-group plan), pr-d11 a (one notice per new member plan).

## What it does

Dock (icons only): Preaching, Schedule, Places, More (Manage places for managers, and a link to Our Group's Gospel plan). From 640px wide the list stays on the left and the open session on the right (equal halves below 900px), following the iPhone Duo rule.

**My preaching**: Next, Waiting on you (answer, or record the result), My week, and My availability (weekly times or single days; only the member and their leaders see it).

**Plan a session**: day, from and to, a place, one or two partners from any group, or "Partner needed" to go alone and post it on the group schedule. A member's plan is published at once; partners confirm or say they can't. A leader can turn off "I am taking part" to plan for members they lead; that plan is a proposal until they publish it.

**Changes**: the creator or a leader changes anything; another partner can change only the place, with a reason. Everyone confirms the new version. Old answers stay in history.

**Day-of check**: on the session's day, each partner who confirmed the current version sees "Are you still going today?" and answers Coming or Cannot go. Partners see each other's answer. Cannot tells the other partners (asks them to act) and the member's leaders; it never cancels by itself. A change of time, place or people asks again. Every answer is kept.

**Join**: a published Partner needed session shows **Join** on the group schedule for placed members. Joining makes a new version with the joiner confirmed and the creator's confirmation carried over when they had confirmed the current details (if a leader changed the time or place and the creator has not answered yet, the creator is asked again; a session whose creator said they cannot go cannot be joined), tells the creator, and sends the joiner's leaders a review notice.

**Result**: after the session, any partner who confirmed records one shared result (We went or Not held, with a note). Another partner can correct it with a reason; earlier versions are kept.

**People preached to**: a We went result can carry how many people the team preached to, in the 20 categories of the old Preaching Companion (men and women by decade from 20s to 70s; office worker and university student, man or woman; high school and middle school, boy or girl). Each is 0 to 99 and the total at most 999 (what Our Group keeps a day); zeros are not stored. The total shows on the session.

**Our Group** (plan choices s02 yes and pr-d09 a): every saved result, first or corrected, fills that day's Our Group numbers for each partner who confirmed the current plan and did not answer Cannot go: 1 time, the session's minutes and the people preached to (each partner was there for all of them, so a group total counts a team's people once per partner). A Not held result removes them. Our Group shows these as From Preaching and locks them; they follow the member's group when first filled (`app_private.gg_fill_from_preaching`, B1's migration).

**Schedule**: the published sessions of your group by day (names, time and place only). Leaders see "To review" for plans by members they lead.

**Team suggestions** (leaders of two or more members): **Suggest teams** reads the availability of the members you lead for the rest of the week on screen and proposes teams with at least one shared continuous hour (up to two hours), everyone at most once, members with fewer sessions that week first, and a three only so that nobody is left out. **Cast lots** is the same rule with the order drawn at random. Suggestions are worked out on the leader's screen (`lib/preaching/suggest.ts`) and never stored; **Use** opens an ordinary plan for those members (choose a place), which starts as a proposal. **Publish week** in To review publishes every proposal of the week on screen in one step: all or none, each with the version the leader saw.

**Places**: every member sees the list by region with kind and "teams at once". A member stars places and regions (private to them); starred ones come first in the place picker. **Suggest a place** sends a place to the managers, who add it (after any edits) or decline with a reason; the member gets a notice either way and can withdraw an open suggestion. Managers add, change and remove places. A full place only warns; it never blocks a plan. Kinds follow the public list Anthony reviews: grocery, discount store, big store, home improvement, mall, shopping center, library, international market, plus campus, strip, community and other.

**Sheep**: Preaching signs up to the shared frame (`lib/preaching/frame.ts`, one line in `lib/frame/modules.ts`). The sheep shows Answer a preaching plan, Are you still going today?, Record a preaching result and, for leaders, Review a plan, worked out from the member's own workspace (`lib/preaching/alerts.ts`, nothing stored) with no names, notes or reasons. Each opens `/modules/preaching?session=<id>`. Little must never receive availability, decline and change reasons, day answers, review notes, result notes and counts, place suggestion notes, or favorites: these keys are on the `preaching` area's `neverRead` list in `lib/assistant/areas.ts` (PR #213, tested in `tests/assistant-redact.test.ts`); update that list when a private field is added or renamed.

Leaders can also enter availability for a member they lead, with how they heard (in person, phone, message, other) and a reason; the member gets a notice.

## Data and safety

- Favorites and place suggestions live in `app_private.preach_favorites` and `app_private.preach_place_requests`; managers see who suggested a place, other members do not.
- Tables `app_private.preach_*` with row security on and no member grants. Members use only `public.preaching_workspace(date)` and `public.preaching_command(text,jsonb,uuid)`.
- Access: `app_private.module_allowed` for use, `app_private.module_manager` for places. Commands are retry safe (receipts with a digest) and audited without text. No overlapping commitments for anyone in a session (shared lock with the member system).
- Notices for plans waiting on a leader's review carry kind `reviews` (the Review queues phone setting); other Preaching notices use the default (asks or changes).
- My Week items (`module_activities`, `preach:<session>:<member>`) and notices without text (`module_notices`).
- Little can read the workspace and save commands (area `preaching`), always after the member says Yes.

## Checks

- `tests/preaching-database.test.ts` (136 database assertions on PGlite, fictional members)
- `tests/preaching/preaching.test.ts` (contract), `tests/preaching/preaching-alerts.test.ts` (sheep items) and `tests/preaching/preaching-suggest.test.ts` (Suggest teams and Cast lots)
- `tests/browser/preaching.spec.ts` (real page, real SQL in PGlite)
- `scripts/focused-checks.mjs` area `preaching`.

**Speed (live since December 23, 2026, 23:57 UTC).** Every member page asks for the Preaching week, because the sheep button shows its reminders. `20261225042000_preaching_led_fast.sql` picks the members someone could lead with a plain lookup before asking the unchanged rule `app_private.preach_leads_member`. Same answer for every member (`tests/preaching/preaching-led-fast-database.test.ts`). Noted while testing: a leader's list leaves out members who have no login yet, because the rule needs the led member to have Preaching access.

## Rollback

Slice 5 alone: re-create `preach_act_report_save` from the slice 1 migration and drop `preach_group_fill`, `preach_counts` and `preach_count_keys` (stored counts stay; Our Group entries already filled stay until removed there). Slice 4 alone: delete the `day.check` and `session.join` action rows, drop their handlers and `preach_day_checks` with its history, and re-create `preach_session_json` and `preach_schedule_json` from the slice 1 migration. Slice 3 alone: delete the `week.publish` row from `app_private.preach_actions` and drop `preach_act_week_publish`. Slice 2 alone: drop `preach_favorites`, `preach_place_requests`, the request and favorite handlers and the new `preach_workspace`, rename `preach_workspace_core` back, and restore the slice 1 kind check (only while no place uses a new kind). Whole module, before any session exists: `update app_private.app_modules set status='retired' where module_key='preaching'` hides it. The migration only adds objects; dropping `app_private.preach_*`, the two public functions and the module row removes it.

## My Week place labels

Migration `20261220151500_preaching_place_activity_labels` was applied on December 18. Both function bodies and the enabled trigger were checked before reconciling its journal entry. A manager's place rename updates the generated label on each upcoming, scheduled activity for that place, including partners from other groups. Past, cancelled and custom labels stay as saved. The change runs on rename and does not backfill earlier renames.

To roll it back, remove the rename trigger and its function and restore `preach_sync_activities` from `20261218220000` in one transaction. Keep the labels already refreshed to match the catalog.

## Still to build

- Nothing from the plan. The 290 places were loaded on December 24, 2026, through the owner's `preach_act_place_add` in one transaction per half, skipping any label already active, with an audit row for each. Managers edit or retire places in the app from here on.
