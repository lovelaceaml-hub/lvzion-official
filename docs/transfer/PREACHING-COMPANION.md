# Moving Preaching Companion into LV Zion Official

Written 2026-12-16 from the code of both repositories, read only. Nothing was run, deployed or queried.

- **Source:** `~/Projects/preaching`, commit `f5fb32a`, live at lvzion.vercel.app. Paths marked `S:` are in it.
- **Target:** this repository, at `50aa030`, live at lvz.app. Paths marked `T:` are in it.
- **Authority:** Anthony decided on 2026-12-16 that Preaching Companion joins LV Zion Official. That replaces the "no other app" rule in `T:AGENTS.md` for bringing these features in. The finished work must still stand alone: no link, import, sync or call to the old app.

## In short

1. Preaching Companion (also called Partner) is finished but switched off in the old app. It plans who preaches with whom, when and where, then records the result and follow-up.
2. LV Zion Official already has the core of it: **My Preaching** inside Gospel Planning. Add the missing parts there. Do not build a second preaching app.
3. Worth bringing: suggested teams, casting lots, a places directory with favorites and requests, the group schedule, a day-of check, people-preached-to counts, and notices.
4. Leave behind its sign-in, member, invitation and admin system, its text messages and its contacts. LVZ has its own sign-in, members, Contacts and Our Group.
5. The work is seven small pull requests. No member records need to move as far as the repositories show, but a count-only check of the old database must confirm that first.

## What it does today

**State.** Off in production: every `/partner` member page answers 404 because `PREACHING_COMPANION_ENABLED` is not exactly `true` (`S:src/lib/partner/companion-access.ts`, `S:src/proxy.ts`), and Home shows "Coming soon" (`S:src/lib/lv-zion-member-home.ts`). It was open to one pilot age group from about July 30, 2026 and to every age group from July 31, until demo mode covered it on August 1 (`S:docs/archive/HANDOFF-archive.md`).

### Screens and features

| Screen | What a person can do | Main source files |
|---|---|---|
| Today `/partner` | See upcoming assignments, confirm, say plans changed, change the place, cancel an own plan, open Record results, see overdue follow-ups, upcoming studies and unread scheduling notices, and today's age-group schedule with a group filter | `S:src/components/partner/schedule/today-dashboard.tsx`, `S:src/components/partner/ministry/CompanionTodayRail.tsx` |
| Availability `/partner/availability` | Set a window for each of seven days, 6 AM to 10 PM in half hours; repeat until changed; optional weekly confirmation; leaders may record it for someone, with method and reason | `S:src/components/partner/schedule/availability-editor.tsx`, `S:src/lib/partner/service-modules/availability.ts`, `S:src/lib/partner/schedule-policy.ts` |
| Schedule `/partner/schedule` | Members: see published pairs for the age group and "Plan my preaching" alone, with a partner, or with an exact username from another age group. Leaders: counts of what is missing, Pair manually, Suggest teams, Cast lots, approve, reject with a reason, lock, apply, review the week and publish it | `S:src/components/partner/schedule/planning-workspace.tsx`, `S:src/lib/partner/service-modules/{planning,assignments,calendar}.ts` |
| Suggestion engine | Pairs people by shared availability, at least one continuous hour, same group first, threes only to avoid leaving someone out, less-used people first, preferred places as a tie-break. Pure code with no database | `S:src/lib/partner/solver.ts` (1,396 lines), `solver.test.ts` |
| Cast lots | Same engine and safety rules, with member ids shuffled by a random seed | `S:src/lib/partner/service-modules/planning.ts` (`generateSuggestions`) |
| Places `/partner/places` | Favorite regions and places, browse by region and by campus, Strip or community, request a new place, leader review queue | `S:src/app/partner/places/page.tsx`, `S:src/lib/partner/service-modules/locations.ts` |
| Change of place | Either partner changes the place with a reason; both confirm again; a warning when a place is expected to be full (one to four teams) with an override reason | `S:src/components/partner/schedule/assignment-location-editor.tsx`, `changeAssignmentLocation` in `locations.ts` |
| Two confirmations | Once after publishing, again on the day | `confirmAssignment` in `S:src/lib/partner/service-modules/assignments.ts` |
| Record results `/partner/assignments/[id]/report` | One shared report per assignment: count of people preached to in 20 sex, age and student categories, add people met, log activity for a known contact, or "no new contact", then complete | `S:src/components/partner/ministry/AssignmentReportCompanion.tsx`, `S:src/lib/partner/ministry-service.ts` |
| Contacts `/partner/contacts` and `/[id]` | Private contact list, call and text links, notes, rating 1 to 5, status, do not contact, follow-up date, Bible study progress by subject, named partners, a Bible teacher, group or private visibility | `S:src/components/partner/ministry/{ContactsCompanion,ContactDetail}.tsx`, `S:src/lib/partner/{ministry-service,ministry-crypto,curricula,dnc}.ts` |
| Calendar | Download once, or a private subscription address that keeps updating and sends cancellations | `S:src/lib/partner/calendar-feed.ts`, `S:src/app/api/partner/{calendar-export,calendar-feed}` |
| Notices and reminders | In-app scheduling notices; email or text for availability (Friday 6 PM), publication, change and day-of, with quiet hours | `S:src/lib/partner/{texting,reminder-gate,email-delivery}.ts` |
| Message support | Small support form and an admin inbox | `S:src/components/partner/SupportButton.tsx`, `S:src/lib/partner/support.ts` |

Shared platform, not Companion itself: sign-in, signup, invitations, join links, recovery, accounts, support mode and audit (`S:src/components/partner/manage/*`, `S:src/lib/partner/{enrollment,recovery,admin-*,account-*}.ts`). The old Worship Duty and Study Rooms apps use it too.

### Roles

| Role | What it adds |
|---|---|
| Member | Own availability, own plans, confirmations, results, contacts |
| Unit leader | Enter availability for others, prepare and review suggestions; cannot publish |
| Group leader | The above, review member plans, approve places, publish |
| Overseer, assistant overseer | Plan and publish across the age group |
| App administrator | Organization and identity only, no scheduling right by itself |

### Where the old documents are out of date

- The manual says members save home, work and work-hours details, and calendar and text settings, under Me. Commit `3ad229b` removed those two screens (`PreachingProfileSettings.tsx`, `TextingSettings.tsx`). The services remain, with no screen calling them.
- `S:docs/PARTNER-SCHEDULING-PLAN.md` says "Monday to Thursday" and passkeys. The code uses seven days (migration `019`) and password sign-in.
- `S:docs/CURRENT-CONTRACT.md` says it is out of date itself.

### The private "Companion pilot"

It was a copy of the old app running on Anthony's Mac at port 3012, opened without sign-in as a fictional administrator, with sample data in its own SQLite file (`S:scripts/start-private-pilot.mjs`, `S:src/lib/partner/private-pilot.ts`, `S:setup/com.anthony.preaching-companion.plist.template`). Expected folder: `~/Projects/.runtime/preaching-companion-pilot`.

On 2026-12-16 that folder does not exist, its background job is not loaded or installed, and nothing listens on port 3012. The projects index records it as retired on November 3, 2026 (`~/Projects/docs/archive/AUTOMATIONS-through-2026-12-15.md`). It is not a source of data, and nothing here depends on it.

## What LVZ already has

Gospel Planning has been live since 2026-10-24 and opened to everyone the same day. Its database rules start in `T:supabase/migrations/20261024150000_gospel_planning_core.sql` and were **partly replaced** by `T:supabase/migrations/20261024170000_open_access_group_placement.sql` (`authorize`, `command`, `workspace` and the leader checks). Always start from the later file.

| Companion feature | In LVZ | Where, and the gap |
|---|---|---|
| Sign-in, members, groups, units, leaders | Already there | `T:app/members`, member foundation migrations. Nothing to bring |
| Own availability | Already there | `availability.save`, up to 14 ranges, weekly for up to 4 weeks. Gap: no "until I change it" |
| Availability entered by a leader for someone | Missing | Only the member can save |
| Plan a session with one or two partners | Already there | `session.create`, `T:components/gospel-planning/preaching.tsx`. Own group only |
| Plan alone, "partner needed" | Missing | The database requires two or three people |
| Partner from another group or age category | Missing on purpose | `T:docs/gospel-planning/README.md`, "Not in this release" |
| Leader publishes | Partly | One session at a time (`session.publish`); no whole-week review |
| Member plan active before a leader acts | Different rule | LVZ starts as Proposed; Companion starts as Published and the leader reviews after |
| Partner confirms, reconfirms after a change | Already there | `session.respond`, with history and no double bookings |
| Second check on the day | Missing | |
| Either partner changes the place | Partly | Only the creator or a leader can revise, and it returns to Proposed |
| Suggest teams, cast lots | Missing on purpose | "Automatic suggestions" is listed as not in the release |
| Places | Partly | `gp_private.locations` is a name only, added by a manager. No address, region, favorites, requests or crowding |
| Group schedule everyone can see | Missing | `readable_session` returns only own sessions, or ones you lead. The published Gospel Plan is free text |
| Shared result | Partly | `report.save`: completed or not held, a note, corrections with a reason. No counts |
| People-preached-to counts | Partly | Our Group has one number per person per day (`app_private.gg_logs.people_preached`), no categories and no link to a session |
| Private contacts, follow-ups, do not contact | Mostly there | Contacts: owner only (`contacts_private.*`). No sharing, rating or study subjects |
| Bible study progress | Partly | Our Group students: stage and lesson count (`app_private.gg_students`). No subject list |
| Follow-ups on the first screen | Already there | My Week lists own Contacts follow-ups (`contacts_week_r1`) |
| Preaching sessions on Home or My Week | Missing | `T:lib/my-week/week.ts` covers duties, rooms and prayer |
| Calendar | Partly | My Week downloads a calendar file (`calendarFile`), without preaching. No subscription |
| Notices | Partly | `app_private.module_notices` and Home updates exist. Gospel Planning writes none |
| Email or text reminders | Missing | Mail sending exists in `T:lib/server/mail.ts`, not used here |
| Weekly counts for leaders | Already there | Gospel Review in My Group (`weekSummary`) |
| Message support | Missing | A whole-app question, not a preaching one |

**One thing to fix on the way.** If a session ends and one partner never answered, the LVZ screen does not offer Record the shared result (`nextAction` in `T:lib/gospel-planning/contract.ts` needs everyone to have accepted), although the database would accept it from a partner who did accept. Companion lets any assigned partner record. Fix this in PR 5.

## Recommended fit

**Extend Gospel Planning at `/modules/gospel-planning`. Do not add a new module.**

- The two apps share the same center: availability, partner, place, confirmation, result. Two modules would mean two schedules that can disagree, and double bookings neither one sees.
- LVZ's database is the stronger base: one locked write path (lock 741085), no overlapping commitments, retry-safe requests and an audit log.
- Every member already has access, so there is no new grant, tile or sign-in step.
- Little Assistant already reads and proposes Gospel Planning commands (`T:lib/assistant/areas.ts`), so new commands can be added in one place.

**Tabs, inside the four-tab bar (icons only, More is last).** Use the frame's `home` slot for the first tab, as Worship Duty does. The drawer and the title still go Home.

| Tab | Contents |
|---|---|
| 1. Preaching | Next session and anything waiting on you, the week, Plan a session (black pill above the bar), your availability, record a result |
| 2. Schedule | The group's published sessions by day. Leaders also see what is missing, Suggest teams, Cast lots, Publish week |
| 3. My Group | Unchanged: Member Updates, Gospel Review, Gospel Plan, Request for Overseer |
| 4. More | Places (favorites, browse, request), and Manage for managers |

Swipe moves between tabs 1 to 3 (`T:lib/use-swipe-tabs.ts`). The group switcher stays for leaders of several groups.

**Look.** The December 2026 redesign applies: near-colorless, grey section labels, rows without dividers, the popover picker, sheets and `ui-` pieces only. Bring no Companion colors, fonts, step bar or icons. The dock described in `T:docs/gospel-planning/README.md` is the older one with a center Apps button, so update that guide.

**Contacts stay in Contacts.** After a result, "Add someone you met" opens a new private contact through the existing Contacts command. Course progress, study planning and the activity log belong to the Bible Study Contact Tracker transfer (`T:docs/transfer/BIBLE-STUDY-CONTACTS.md`), whose app has the same three courses. That guide recommends keeping contacts private to their owner, so Companion's shared contacts and Bible teachers would not come across unless Anthony decides otherwise there. Building any of this here too would create two versions.

## What to copy, rewrite or leave

| Source | Action | Into |
|---|---|---|
| `S:src/lib/partner/solver.ts` | Copy, then trim: drop bridge handoffs, keep one group | `T:lib/gospel-planning/suggest.ts` |
| `S:src/lib/partner/solver.test.ts` | Copy the cases that still apply (22 exist; drop the bridge, cross-group and unsure ones) | `T:tests/gospel-suggest.test.ts` |
| `generateSuggestions` in `service-modules/planning.ts` | Rewrite: LVZ ranges to half hours, rounded inward; keep the shuffled ids for lots | `T:lib/gospel-planning/suggest-input.ts` |
| `reviewSuggestion` and the suggestion run and item tables | Leave. "Use" on a suggestion creates an ordinary proposed session | |
| `service-modules/assignments.ts` | Rewrite only the day-of check, the partner's change of place and the week publish | New Gospel Planning migration |
| `service-modules/availability.ts` | Rewrite the delegated entry rule (method and reason) | New migration |
| `service-modules/locations.ts`, `places/page.tsx` | Rewrite | New migration, `T:components/gospel-planning/places.tsx` |
| `S:src/data/locations-seed.json` | Copy as a reviewed starting list, if Anthony agrees: 134 area clusters, 290 places, 9 regions | One-time owner import, never a fallback in code |
| `AssignmentReportCompanion.tsx`, count rules in `018_preaching_counts.sql` | Rewrite as a count section in the existing result sheet | `T:components/gospel-planning/result-counts.tsx` |
| `planning-workspace.tsx`, `today-dashboard.tsx`, `availability-editor.tsx` | Rewrite. Use for wording and states only | `T:components/gospel-planning/{schedule,preaching}.tsx` |
| `calendar-feed.ts` | Rewrite later, optional | PR 7 |
| `texting.ts`, `S:src/app/api/partner/{phone,twilio}` | Leave | |
| `ministry-*.ts`, `dnc.ts`, `curricula.ts`, contact screens | Leave here; hand to the contact tracker transfer | |
| `member-preaching-service.ts` (home and work addresses, work hours) | Leave. No screen uses it, and it is the most private data in the app | |
| Sign-in, enrollment, invitations, join links, accounts, support mode, `manage/*`, outbox | Leave | LVZ has its own |
| `private-pilot*`, `preview/*`, `companion-directions`, SQLite paths | Leave | |
| `S:tests/e2e/partner-{companion,places-support}.spec.ts`, `ministry.integration.test.ts`, `postgres-contention.integration.test.ts` | Use as a checklist of cases | LVZ tests below |

## Data mapping

### The LVZ pattern to follow

- Tables live in the private schema `gp_private` with row level security on, no policies, and all rights revoked from `public`, `anon`, `authenticated` and `service_role`. Browsers never touch a table.
- `public.gospel_planning_workspace` (read) and `public.gospel_planning_command` (write) are thin `security invoker` wrappers over `security definer` functions with `set search_path=''`.
- Identity comes from `app_private.current_member_id()`, access from `app_private.module_allowed`, managing from `app_private.module_manager`, and leadership from `app_private.actor_has` with the scope of the appointment.
- Every write takes lock 741085, checks versions, stores a retry receipt and writes an audit row without note text. Keep all of that.
- Set row level security and revoke rights **explicitly** on each new table. The loop in the core migration covered only the tables that existed then. Revoke default execute rights on new functions too.
- Never edit an applied migration. Each change is a new file with `create or replace`, recorded in `T:docs/HOSTED-MIGRATION-LEDGER.json`.

### Tables

| Source table | Target | Notes |
|---|---|---|
| `partner_profiles`, `partner_age_groups`, `partner_groups`, `partner_units`, `partner_roster_placements`, role appointments | `public.members`, `age_categories`, `church_groups`, `church_units`, `member_placements`, `app_private.role_assignments` | Exists. Never match people by typed name |
| `partner_availability`, templates, preferences | `gp_private.availability` | Exists. Add `recorded_by`, `recorded_method`, `recorded_reason` (null for own entries) and allow longer repeats |
| `partner_assignments`, members, versions | `gp_private.sessions`, `session_revisions`, `participants` | Exists |
| `partner_assignment_member_confirmations`, `publication` stage | `gp_private.responses`, `response_history` | Exists |
| Same table, `day_of` stage | New `gp_private.day_checks` (`session_id`, `session_version`, `member_id`, `status` coming or cannot, `recorded_at`) | Foreign key to `participants`, so a changed session needs a fresh check |
| `clusters`, `locations` | `gp_private.locations` plus `region`, `area`, `address`, `category` (campus, strip, community), `team_limit` (1 to 4) | All new columns optional, so existing rows stay valid |
| `partner_member_location_favorites`, `partner_member_region_favorites` | New `gp_private.location_favorites` (`member_id`, `location_id` or `region`) | Own rows only. A favorite never reserves a place |
| `partner_location_requests` | New `gp_private.location_requests` (`requested_by`, `group_id`, `label`, `address`, `reason`, `status`, `reviewed_by`, `review_reason`, `location_id`) | Managers approve, because places are shared by every group |
| `partner_assignment_location_changes` | `gp_private.session_revisions`, add `change_reason` | One history instead of two |
| `partner_location_capacity_warning_overrides` | None | Show the warning, do not store overrides |
| `partner_suggestion_*` | None | Suggestions are computed and shown, not stored |
| `partner_planning_weeks` | None | Publish week sends the list of session ids and versions |
| `partner_assignment_reports`, report members | `gp_private.reports` | Exists |
| `partner_preaching_count_events` | New `gp_private.report_counts` (`session_id`, `report_version`, `category`, `segment`, `people` from 0 to 999) | Saved with the report version and immutable, so corrections keep history. Same 20 categories |
| `partner_notifications` | `app_private.module_notices` | Generic notices: no names, place or time |
| `partner_calendar_feeds` | New `gp_private.calendar_feeds`, token hash only | Only if PR 7 is built |
| `partner_ministry_*`, `partner_assignment_report_contacts`, `partner_contact_retention_jobs`, do-not-contact blocks | Not here | Contact tracker transfer |
| `partner_phone_*`, `partner_contact_preferences`, `partner_reminder_*`, Twilio events, `partner_member_preaching_profiles` | Not carried | |
| Legacy `signups` (typed names) | Never | |

### Real data, as far as the repositories say

- On July 30, 2026 the old production database had **zero contacts and zero result reports** (`S:docs/SETUP-GUIDE.md`, July 30 record). On July 31 its age groups held four active members in all.
- Companion was open for only a day or two around then. A few rows could exist, so a count-only check comes before switch-over.
- The default is **move nothing** and start empty, which also matches LVZ's fresh-start rule. The one useful reference set is the places list.

### Private and encrypted

- Contact names, phones, notes, and home and work details are encrypted with AES-256-GCM in the application. Only the old app's key opens them, so a plain database copy is unreadable without it.
- Do-not-contact blocks are keyed one-way hashes and cannot be turned back into phone numbers. If any exist, stop and ask Anthony: losing one could lead to someone being contacted who asked not to be.
- LVZ Contacts protects names, phones and notes with database access rules, not extra encryption. That matters for any later contact move, not for this plan.
- Availability is private in LVZ. Companion showed confirmed availability to the whole age group. Keep the LVZ rule.

## Outside services, jobs and secrets

| Old app | Purpose | In LVZ |
|---|---|---|
| Twilio: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_MESSAGING_SERVICE_SID`, `TWILIO_VERIFY_SERVICE_SID` | Text reminders | Not brought |
| `RESEND_API_KEY`, `BREVO_API_KEY`, `PARTNER_EMAIL_FROM`, `PARTNER_EMAIL_FROM_NAME` | Email | Not brought. If email is wanted later, use the existing `LVZ_SMTP_*` settings |
| `PARTNER_REMINDERS_ENABLED`, `LV_ZION_PUBLIC_DEMO` | Reminder switches. The first was recorded as not set, which keeps reminders off | Not brought |
| `PARTNER_MINISTRY_ENCRYPTION_KEY_V1`, `PARTNER_CONTACT_RETENTION_HMAC_KEY`, `PARTNER_PHONE_ENCRYPTION_KEY_V1`, `PARTNER_PHONE_LOOKUP_KEY` | Encryption and hashes | Never copied. Keep them where they are while the old database exists |
| `PREACHING_COMPANION_ENABLED`, `PREACHING_COMPANION_PILOT_AGE_GROUP_ID`, `PREACHING_PRIVATE_PILOT_*` | Switches | Not brought |
| `CRON_SECRET` with `/api/partner/reminders/process`: daily on Vercel, meant to run every ten minutes on Supabase Cron | Reminders | No job in any PR here. LVZ has its own `CRON_SECRET` and one daily job |

**PRs 1 to 7 need no new secret, service or paid plan.**

## Build order

Each pull request is released before the next one starts. The migration goes first, then the deployment, so every migration must also work with the screen that is already live.

**Every PR:** update `T:docs/gospel-planning/README.md` and, for member-visible changes, `T:docs/USER-MANUAL.md`. Run `npm run typecheck`, the named tests and `npm run build`. Check 390px and 1280px, light and dark. Use fictional data only. New commands go in `T:lib/gospel-planning/contract.ts`, the SQL `authorize` and `command` functions, and `T:lib/assistant/areas.ts` with `T:tests/assistant-areas.test.ts`.

### PR 1. New tab frame and preaching in My Week
- **Files:** `T:app/modules/gospel-planning/page.tsx`, new `T:components/gospel-planning/schedule.tsx`, `T:lib/my-week/{week,use-my-week}.ts`, `T:components/my-week.tsx`. Migration `gospel_planning_schedule`: a `groupSchedule` section in `workspace` (published sessions: names, time, place), and a small own-sessions read for My Week.
- **Tests:** `tests/gospel-planning-database.test.ts`, `tests/my-week.test.ts`, `tests/browser/{gospel-planning,my-week}.spec.ts`.
- **Done when:** a member sees the group's published sessions and nothing proposed, cancelled or from another group; availability, answers and result notes of others never appear; own sessions show in My Week and its calendar file.

### PR 2. Places
- **Files:** new `T:components/gospel-planning/places.tsx`, `manage.tsx`, `preaching.tsx` (place picker), `contract.ts`. Migration `gospel_planning_places`: new columns, `location_favorites`, `location_requests`, and `location.update`, `location.favorite`, `location.request`, `location.review`.
- **Tests:** database cases for own favorites only, manager-only review, an unapproved place never selectable, and old `location.add` still accepted; one browser journey.
- **Done when:** a member can favorite, browse and request; a manager can approve or decline with a reason; existing places still work. The starting list, if approved, is loaded by a separate reviewed script, not by the migration.

### PR 3. Suggested teams and casting lots
- **Files:** `T:lib/gospel-planning/{suggest,suggest-input}.ts`, new `T:app/api/gospel-planning/suggest/route.ts`, `schedule.tsx`. Migration `gospel_planning_suggest`: `planning_inputs(week, group)` for a group leader, unit leader or scheduler in scope, and `session.suggested`, which creates a proposed session only if every person is still free and covered.
- **Tests:** copied engine tests; range rounding and clock-change days; a member cannot read the inputs; a stale suggestion is refused; a new case in `scripts/gospel-planning/test-races.mjs` for two leaders using overlapping suggestions.
- **Done when:** a leader gets explained suggestions and a list of people without a partner; Use creates an ordinary proposal; nothing is published or accepted for anyone; lots obey the same limits.

### PR 4. Publish week, help with availability, notices
- **Files:** `schedule.tsx`, `preaching.tsx`, `shared.tsx`. Migration `gospel_planning_publish_notice`: `session.publish-week` (ids with versions, all or none), `availability.record` for leaders with method and reason, repeats up to 12 weeks, and `module_notices` rows for proposed, published, changed and declined.
- **Tests:** one stale item stops the whole batch; a unit leader cannot record outside the unit; the member sees who entered it and their own save replaces it; one notice per event, with no detail in it; a retry adds none.
- **Done when:** a leader reviews and publishes the week in one step, and the people affected see a generic update on Home.

### PR 5. Result counts
- **Files:** new `T:components/gospel-planning/result-counts.tsx`, `preaching.tsx`, `contract.ts` (fix `nextAction`), `group.tsx` (week total). Migration `gospel_planning_counts`: `report_counts` and an optional `counts` field on `report.save`.
- **Tests:** category and range limits; "not held" cannot carry counts; a correction keeps both versions; a correction from the older screen, without counts, carries the previous counts forward; two partners saving together produce one result.
- **Done when:** partners record one set of counts, leaders see a week total without names, and the result can be recorded when one partner never answered.

### PR 6. Day-of check and partner change of place
- **Files:** `preaching.tsx`, `contract.ts`. Migration `gospel_planning_day_of`: `day_checks`, `session.day-check` and `session.change-place`.
- **Tests:** the check works only on the Las Vegas day, on the current version and for a participant who accepted; a missing check never cancels; a place change keeps the session published, makes a new version, asks everyone to confirm again and keeps the time held.
- **Done when:** both partners can say "I'm coming" on the day and either can fix the place, with the history kept.

### PR 7. Optional: private calendar subscription
- **Files:** new `T:app/api/gospel-planning/calendar/[token]/route.ts`, More menu. Migration `gospel_planning_calendar_feed`.
- **Tests:** only a hash is stored; a replaced or ended address stops working; a member who loses access gets nothing; a cancelled session is sent as cancelled; addresses stay out of logs.
- **Done when:** a subscribed calendar picks up a change and a cancellation. Build it only if members ask, since My Week already offers a download.

## Switch-over and way back

**Before the first release**
1. With Anthony's approval, read **row counts only** from the old database for assignments, reports, contacts, do-not-contact blocks, calendar feeds and location requests. Never read names, phones or notes.
2. All zero, or only test rows: move nothing. Otherwise stop and bring Anthony the counts.
3. Finish the open first setup in `T:docs/gospel-planning/README.md`: meeting places, Publisher, Scheduler and Overseer roles. At the last check none were set up.

**Switch-over**
1. Release PRs 1 to 6 in order. After each: signed-out API answers 401, one real signed-in member check, one phone check.
2. Run one real week with one group: availability, suggestions, publish, confirm, result.
3. Then, as a separate change in the old repository, replace the "Coming soon" card. There is nothing to redirect, because `/partner` is closed. Keep `PREACHING_COMPANION_ENABLED` off.
4. Leave the old database and its keys alone. The old Worship Duty, Study Rooms and sign-in share them. Retiring that app is a separate decision.

**Way back**
- Each PR only adds. Return to the previous Vercel deployment and leave the new tables in place. Never drop tables or delete history.
- Gospel Planning has no switch of its own, and marking the module draft would also hide My Group. A bad release is therefore undone by deployment.
- If a database function is at fault, ship a new migration that restores the previous function text.

## Decisions for Anthony

1. **Where does it live?** Recommended: inside Gospel Planning as the Preaching, Schedule and Places parts, with no separate Preaching Companion tile. A separate app would need its own schedule.
2. **May the app suggest partners and cast lots?** Gospel Planning was released without suggestions on purpose. Recommended: yes, for leaders only, within one group, and always as a proposal that partners accept themselves.
3. **When does a member's own plan count?** Companion made it active at once; LVZ waits for a leader to publish. Recommended: keep the LVZ rule and send leaders a notice, so plans are not missed.
4. **Bring the 290 starting places?** Recommended: yes, as a list a manager approves region by region before anyone can choose from it. It dates from the old app, so addresses need a fresh look.
5. **Should session counts feed Our Group totals?** Members already log people preached to there, so adding both would count people twice. Recommended: keep them separate at first, label the session count clearly, and decide after the first real month.
6. **Is it fine that shared contacts do not come across?** Companion let a partner, a Bible teacher or the whole group see a contact. Recommended: yes, keep contacts private to their owner, as the contact tracker guide also recommends. Answer it once for both.
7. **Reminders?** Recommended: notices inside LVZ only at first. Add email later if people miss sessions. No text messages, which would add a paid service and phone consent rules.

## Facts not verified

- The old production database and its settings were not read. Row counts, whether the places list was edited live, and whether `PREACHING_COMPANION_ENABLED` is still off today come from the repository and the assignment, not from a live check.
- The hosted LVZ database was not read. Whether meeting places or Gospel roles have been set up since 2026-10-25 is unknown, and the migration ledger says its own overall check dates from 2026-10-24.
- No tests were run in either repository. The engine tests to keep were chosen by name only.
- Nobody has recorded a signed-in use or physical phone check of Gospel Planning on lvz.app, so the base itself is unproven with real members.
- Where the pilot folder went is unknown. Only its absence and its recorded retirement were checked. The old repository's local database files in `data/` were not opened.
- Course progress depends on the Bible Study Contact Tracker work. Its guide says that old app has 50, 20 and 50 lessons, the same totals as Companion; the two title lists were not compared line by line.
