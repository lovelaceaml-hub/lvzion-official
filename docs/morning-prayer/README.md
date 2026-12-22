# Work Mission · Morning Prayer

[Open the app](https://lvz.app/modules/work-mission-prayer)

Scheduling and hosting for the Las Vegas Work Mission morning prayer gatherings, inside LV Zion Official. It replaces the workflow of the retired `lovelaceaml-hub/morning-prayer-app` (lv-wm-prayer.web.app), which was read as a reference only and never changed or imported.

## Current state

- Live since 2026-10-14 (R3 to R6), restyled in Liquid Opal on 2026-10-24 (#73). One series, "Las Vegas Work Mission · Morning Prayer", in America/Los_Angeles.
- The schedule starts empty. Real dates, hosts, materials, meeting links and grants are entered by the owner; nothing is inferred from the old app. Empty schedules are valid and show a neutral empty state.
- December 21. The owner reviewed and published the two official PWP weeks covering December 20 to 31. The older calendar and shared Zoom meeting were left in place on the separate site.
- The 2027 schedules start fresh inside LVZ. Brothers and Sisters have separate schedules, leaders and recurring Zoom links. Do not copy the shared meeting or infer assignments. The split is in development. A real join and a physical phone check are still outstanding.
- **Getting ready for 2027 (December 2026).** The separate Morning Prayer Gathering app has no dates after 2026-12-31, so this module is being made ready to carry the schedule from Monday 2027-01-04. Plan and status: [Ready for 2027](#ready-for-2027) below.

## What members see

Since Anthony's 2026-10-24 open-access decision, every signed-in member can view the schedule, read published materials and join a verified gathering. Hosting, reviewing and management still need an explicit capability for the series; the owner holds every capability.

- **Dock:** Schedule (left), Me (right); More holds Overview, Materials (with read access) and Manage (with a management capability). From 900px wide the same sections show as tabs under the title, and a sideways swipe changes section (the calendar ignores swipes).
- **Overview:** this week's PWP card (dated weeks) and the next gathering in large figures with its date, host and whether the date is confirmed. **Join the gathering** appears only inside the joining window of a verified gathering. Upcoming dates and the month's PWP follow.
- **Schedule:** month calendar; a date opens its details (begins, ends, host, meeting, reading for this gathering) with **Request to host this date** for eligible hosts.
- **Materials:** published PWP weeks and daily readings, with their source labels.
- **Me:** your hosting dates over the next 62 days and your requests: **Confirm hosting**, **Request a change**, **Withdraw**. A pending change keeps the current host until it is approved.
- Times show in Las Vegas time. The page refreshes every 30 seconds and when it regains focus; a denied read clears the private workspace. Every signed-in member sees host names (step 3 below; before it, other groups saw "Assigned host").

## Managing

Manage has Schedule, Materials and People sections.

- **Dates:** add one date (Live gathering, Pray Daily app day or Cancelled), or preview weekdays between a first and last date (up to 62 dates, at most 180 days ahead, no background job). New dates are **Unverified** until **Confirm date**. Reschedule, app day, cancel and **Restore as unverified gathering** keep the same occurrence and its history; rescheduling clears meeting verification and host confirmation.
- **Hosts:** approve or decline hosting requests (no self-approval; approval rechecks eligibility and supersedes competing requests), or **Assign host** from eligible members.
- **Meeting link:** set the joining window (0 to 30 minutes before start), then save the **Recurring Zoom link** once. Every confirmed gathering uses it. Under **One date**, a date can get its own link (**Save link for this date**), be stopped (**Stop joining this date**) or go back to the recurring link (**Use the recurring link**); **Stop recurring link** turns it off for every date without its own link. Links are stored encrypted in Supabase Vault, never listed again, never in schedules, history or logs, and returned only by the join call to a permitted member inside the window. Only `https://` Zoom join links (`zoom.us` or a subdomain, path `/j/` plus 8 to 12 digits, optional `pwd` of letters, digits, `_`, `-` and `.`) are accepted.
- **Materials:** create a daily reading or PWP week (month and week) as a draft with title, summary and source; **Review draft** shows the full wording before **Publish**. Corrections ("Material to revise", "Create reviewable correction") make a new immutable version; publishing is a separate permission.
- **People:** pick a member and an access level; **Customize access** sets individual capabilities. Leadership titles grant nothing here.
- **Team leaders (December 22, 2026, pending release):** the owner opens **Brothers** or **Sisters**, then **Manage › People › Team leaders**. Choose an active member placed in a group and select **Appoint leader**. A member awaiting signup can be appointed. Schedule and Zoom, host-request review, and materials access take effect when an enabled, verified sign-in is linked to that same member record. Each leader enters their own team’s separate Zoom link. **Remove** ends the appointment for that team. Ordinary member grants have their own controls. The owner can record their own team appointment and retains owner access across both teams.
- After every change the page refreshes before saying **Saved.** If the server accepted a change but the refresh failed, it says "Change accepted. Refresh to confirm the result." instead of claiming success.

| Access level | Capabilities |
|---|---|
| Member | view schedule, join meetings, read materials |
| Host | Member plus volunteer to host. Since step 3 every placed member may ask without this grant; a coordinator can pause a person |
| Coordinator | Member plus review host requests and manage schedule |
| Reading editor | view schedule, read materials, edit materials |
| Publisher | view schedule, read materials, publish materials |

Not included, each needing its own approval: Google Sheet sync, GroupMe, Signal or email posting, Gmail ingestion, attendance or PWP completion tracking, prayer journals, rankings, AI-written lessons and recordings.

## Ready for 2027

Work in order, one pull request each (plan: PR 142 `docs/transfer/MORNING-PRAYER.md`; review of the old app: project file `integration-review/morning-prayer-app.md`). Each release and hosted migration waits for Anthony's yes.

| Step | What changes for members | State |
|---|---|---|
| 1. Members get Join and Materials | Every member with use access sees **Join the gathering** inside the window and the Materials tab, without a grant. Before, the page listed only grant rows, so ordinary members saw neither (confirmed on the hosted function 2026-12-18). Migration `20261218100000_morning_prayer_member_view` | Released 2026-12-18 |
| 2. One recurring Zoom link | A manager saves the gathering's Zoom link once (Manage, Meeting link, Recurring Zoom link); every confirmed gathering uses it inside its joining window. One date can still have its own link, be stopped, or go back to the recurring link. Passcodes with a dot are accepted. Migration `20261218110000_morning_prayer_series_meeting` | Released 2026-12-18 |
| 3. Hosting rules | Any active member placed in a group may ask to host (Unassigned members may not); each request still needs a coordinator's approval and nobody approves their own. A coordinator can pause or resume one person (Manage, Who can host), assign a member who cannot sign in yet, a name only for someone not in LV Zion, or make a date open again. The owner can host and be assigned. Every signed-in member sees host names. Open dates cover this month and next. **Request a change** takes an optional reason. Migration `20261218123100_morning_prayer_hosting_rules` | Released 2026-12-18 |
| 4. Reading, event and PWP on Home | Home opens on the PWP week whose days hold today (even when that week belongs to next month's card), with its two weekly activities, **About this month** (quote and monthly activity) and **Record your PWP card** (wm.watv.org). The next gathering, its detail page and the Schedule rows show the date's event label and reading, with a link only to https watv.org pages. Managers set them per date (Manage, Gatherings this month, Save event and reading) and set each PWP week's first and last day (Manage, Materials, PWP week dates). Migration `20261218133100_morning_prayer_date_details` | Released 2026-12-18 |
| 5. Import with a review step | A schedule manager loads the year's Schedule sheet saved as CSV (Manage, Import the year's schedule). Nothing is saved until the review: each date shows New, Changes, Already the same or Kept (changed in the app), host names are matched to members (a one-letter title, spacing and case ignored; two members with one name, or no match, become a name only), VOLUNTEER becomes an open date and PRAY DAILY APP an app day, and dates in the app that the file leaves out are listed and kept. After ticking that the file matches the official schedule, it saves in parts of 62 dates; imported dates are confirmed at 7:00 to 7:30 AM. Importing the same file again changes nothing. A part that would take the host off 30 dates stops. PWP weeks come from the PWP sheet (Manage, Materials, Import PWP weeks) as checked drafts with their days; **Publish all checked drafts** publishes them. Migration `20261218143100_morning_prayer_import` | Released 2026-12-18 |
| 7. Rehearsal and switch runbook | [SWITCH-RUNBOOK.md](SWITCH-RUNBOOK.md): release order, sign-ins (planned without invitations, Anthony 2026-12-18), the recurring Zoom link (passcode kept until most members can sign in), loading the 2027 schedule and PWP files, the member check, switch day and the old app. Rehearsed on fictional data (a whole 2027 year through the review; test "switch rehearsal" in `tests/morning-prayer/morning-prayer-2027-database.test.ts`). The real run waits for Anthony's yes. Member help: [USER-MANUAL.md](../USER-MANUAL.md) | Built, not released |

## How it is built

- Screens: `app/modules/work-mission-prayer/page.tsx`, `components/morning-prayer/` (`MorningPrayerLive.tsx` shell, one file per tab, `MorningPrayerOperations.tsx` panels, `shared.ts`).
- API: `app/api/morning-prayer/` (`route.ts` read, plus `command`, `batch`, `setup`, `meeting`, `join`, `access`). Signed out returns 401; responses are private and no-store.
- Rules: `lib/morning-prayer/domain.ts` (request-shape checks for commands; the database derives the actor and enforces every permission), `server.ts` (shared private responses) and `time.ts` (one Las Vegas conversion; skipped and repeated daylight-saving times are rejected).
- Database: schema `mpg_private`. Migrations `20261014224129_morning_prayer_live_core`, `20261014231657_morning_prayer_operations_r4`, `20261015004856_morning_prayer_completion_r5`, `20261015010421_morning_prayer_setup_lock_guard`, and the member defaults in `20261024170000_open_access_group_placement`. December 2026: `20261218100000_morning_prayer_member_view`, `20261218110000_morning_prayer_series_meeting`, `20261218123100_morning_prayer_hosting_rules`. Database checks for the 2027 work: `tests/morning-prayer/morning-prayer-2027-database.test.ts` with `supabase/tests/morning_prayer_2027.sql`. Hosted versions differ; see the [ledger](../HOSTED-MIGRATION-LEDGER.json). Writes use series locks, version checks and request IDs, and every change is audited.
- [schema-review.sql](schema-review.sql) is the October 14 R2 review schema, not the production schema. `tests/morning-prayer/morning-prayer-database.test.ts` still loads it.

## Checks

```sh
node --experimental-strip-types --test 'tests/morning-prayer/*.test.ts' tests/morning-prayer-home-details.test.ts   # includes the 2027 database checks
npm run test:morning-prayer:browser
npm run test:morning-prayer:races
npm run build
```

The races test starts a disposable local PostgreSQL 16 cluster with two real connections (`LVZ_POSTGRES_BIN` points at its binaries). On a Mac, PostgreSQL 16 needs `LC_ALL=en_US.UTF-8` set. Browser cases use fictional responses. The screenshot spec (`node scripts/test-morning-prayer-browser.mjs morning-prayer-screens.spec.ts`) writes to `LVZ_WM_SHOTS`; point it at a temporary folder.

## Release history

- 2026-10-14: R2 fictional model and review schema (its in-memory preview engine was removed in December 2026); R3 live core; R4 operations and the Vault meeting broker.
- 2026-10-15: R5 completion (draft corrections, read projections, revoke-while-waiting guard), PR #40, deployment `dpl_8Jj8U36EVYvWaFRtvd2xBQxi8xKs`.
- 2026-10-14 to 18: R6 simpler interface, PRs #42 and #43; R7 code split; R8 Day Sheet screens.
- 2026-10-24: open access for members and Liquid Opal screens.

Detailed receipts for each release are in Git history.

## Turning it off

Revoke meeting links and capabilities in Manage, or mark the module draft, and redeploy an earlier build if needed. Keep the private tables, versions and audit history; never drop them or replay foundation migrations as a rollback. Do not undo the installed private-function guards (`morning_prayer_setup_lock_guard` and the read guards from R5).
