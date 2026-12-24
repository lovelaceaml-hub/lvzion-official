# Study Rooms

[Open Study Rooms](https://lvz.app/modules/study-rooms) · [Who can book](https://lvz.app/modules/study-rooms/members)

Members reserve study rooms, whiteboards and TVs inside LV Zion Official. The module uses this app's own sign-in, inventory, calendar, reservations and permissions. It has no connection to any other scheduler (the separate lvrooms.web.app reads nothing from it).

**December 21, Las Vegas.** The main legacy scheduler released its [server cutoff guard](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/50929416638) and [member-page handoff](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/50931067470) at the same commit. That release has no last day set. The separate legacy LV Zion app shipped its [approval cutoff guard](https://github.com/lovelaceaml-hub/preaching/pull/22). LVZ’s first and last booking dates are both unset. The main legacy scheduler is still the booking calendar and supplies the Church Display rooms slide.

## Who can do what

| Who | Can |
| --- | --- |
| Every signed-in member, including Unassigned members | See availability, reserve, change, end early or cancel their own reservations, see their own history (Anthony, 2026-10-24) |
| Group leader (by appointment, wherever they are placed) | The above, plus **Who can book** for any group they lead |
| Eligible active group leaders, unit leaders and pastoral staff, explicit reservation managers and the owner | Holds, inventory, date closures, weekly service restrictions, special dates, other members' reservation details and history |
| Owner only | **Study Rooms settings** on the Manage bookings screen: pause or open booking, the 20-minute grace, both cutoff dates, priority booking, and named manager grants |

**Proposed, held for Anthony's answer: a group is needed to reserve.** On December 24, 2026 a rule was built and tested that would narrow his October 24 choice above. It is not in force, and only he can decide it. Migration `20261226020000_study_rooms_group_to_reserve.sql` must not be applied without his yes. With it, a member without a group would see free times and the line "You can reserve once a leader adds you to a group." Leaders and room managers could always reserve. Existing bookings would stay: their owner could cancel or end them early, but not move them after losing a group. The app code is already in place and does nothing until the migration is applied. If he says no, remove both. Undo after applying: `scripts/rollback/study-rooms-group-to-reserve.sql`.

What others see of a booking (Anthony's plan choices sr-d06 and f_sr-f13, 2026-12-17): a member who is placed in a group sees the short name ("John" or "John S" when two members share a first name that day) and taps a booking to see its purpose; the detail shows only for Other. Unassigned members see Reserved. Contact and New Member details are never shown to other members. Room managers also see the private manager note. The lobby screen and the rooms feed never show a name. A member booking for Contact may pick one of their own contacts (ct-d02); only the booker ever sees which one, and room managers see "Private contact". Migration `20261224070000` is live. Current group leaders, unit leaders and pastoral staff with eligible accounts manage Study Rooms by appointment (sr-d10). When a leader’s appointment ends or the group or unit is deactivated, the role-based access ends. The owner and explicit managers retain access. Only the owner can change booking activation, cutoff dates, grace, priority or named grants.

Before the October 24 open-access decision, access followed Anthony's 2026-10-16 rules: unit leaders, group leaders and pastoral staff booked automatically while appointed, and group leaders turned booking on or off for members of their group. That code path still exists (`study_leader_access`, `study_group_access`, migration `20261016200000_study_rooms_leader_access.sql`), but every member with an account now shows as on automatically.

## Booking

1. Choose Rooms, Whiteboards or TVs, then a date. The date strip shows the server's booking window (four days from today) with arrows.
2. Tap an open half-hour cell. The service day runs 10:00 AM to 11:00 PM, Las Vegas time. A red line marks the current time on today's grid. A free time that has begun can still be reserved for 20 minutes (the owner can turn this grace off); a taken time never can.
3. **Reserve** opens the review. Choose a purpose (Contact, New Member or Other) and its detail, add up to one room, one whiteboard and one TV, then confirm.

The server rechecks availability on every save. Changes carry the reservation's version and a request ID, so a stale or repeated save never double-books. **Bookings** lists your reservations; **More** holds history, refresh and, for managers, the management tools.

## Managing

- **Resources & date closures:** add, rename, enable or disable rooms, whiteboards and TVs; close a resource for a date range with a reason.
- **Weekly service restrictions:** intervals on the half-hour grid when booking is blocked. An empty list is valid and the last interval can be removed.
- **Special dates & service overrides:** replace the weekly restrictions for one date (or leave none). Restoring the normal schedule removes the override. Closures still apply.
- **Holds** reserve time without a member booking.
- **Release** (room managers, sr-d03): tap someone's booking, **Release this booking**, give a reason. A booking that has not started is cancelled; one under way ends at the next half hour. The member gets a notice with the reason. There is no Force override.
- **Note for room managers:** a private note on any booking, seen only by managers; clearing it deletes it. History records that it changed, never the text.
- **Notices:** when a manager releases, cancels, ends or moves a member's booking, or priority booking moves, shortens or replaces it, the member sees it at the top of **Bookings** (one line on the schedule points there) with the reason and **Reserve another time**, until they dismiss it. Notices older than 30 days are not shown.
- **Priority booking** (sr-d02; owner switch, off until turned on, and only once booking here is ready): a member reserving for Contact or New Member may ask for a taken time held by a lower purpose (Contact over New Member over Other; holds and their own bookings never give way). The review shows exactly what happens before they confirm: the other booking moves to a free room of the same kind, or if already under way ends at the start, or else is replaced, and its member is told. The server recomputes the plan under the lock and refuses with "The schedule changed; review again" if anything moved.
- **Clean-up after 56 days** (sr-d09): once a day the server removes notes, notices, request receipts, contact links and private details of bookings older than 56 days; the booking itself stays as history.
- **Room use** (sr-s05; live since December 24, 2026): under **More**, managers open the last 4, 8 or 12 full weeks: bookings and hours, busiest days and hours, use of each room, and how many bookings were cancelled, released or changed by priority booking. Rooms only, without holds, and never a name.
- A booking pause (the owner's **Members can book** switch) stops new reservations and holds while cancellation and early release keep working. The page then says reservations are paused.
- **First day to book here** (owner only, off unless a day is set) refuses every new booking, hold and reschedule to an earlier day, for managers and the owner too. Cancel and End early keep working, and an early booking can move to an allowed day. For earlier days, the schedule tells members when booking starts and points them to the current Study Rooms calendar in plain text. The [member guide](../USER-MANUAL.md#study-rooms) links to that calendar. The settings card counts confirmed bookings and holds dated before that day, so the owner can check each with the member and cancel it. The limit ends by itself when the day arrives in Las Vegas. It needs migration `20261217010000_study_rooms_first_day.sql`; without it the app works as before and the setting is hidden.

Every change needs a reason, is audited and is checked against the current version. Calendar changes never silently remove existing reservations.

## Getting ready to replace the old booking page

**Deferred, December 23, 2026.** Study Rooms does not switch on January 1. The project coordinator decided this on the readiness check below. January 1 was Anthony's plan choice sr-d08, and he can still ask for it by the end of December 28 Pacific. Until a new date is set, the [current calendar](https://lvrooms.web.app) takes every booking, both dates here stay unset, and the cutoff pull request stays on hold.

**Measure for a new date.** Enough of the people who really book rooms, and the room managers, have signed in to lvz.app. Compare the people who booked on the current calendar in the last eight weeks with those who have signed in. Counts only, never names. The booker count is open. Take it when a new date is in sight. It needs Anthony's approval for read access to that calendar's database.

Below, **T** is the first day to book here. Three decisions are needed: the booking dates (steps 3 and 5 together), closing the separate legacy Rooms writer (step 4), and changing the lobby TV source (step 6).

**Two guards** (migration `20261218120000_study_rooms_switch_ready.sql`, applied and released December 18, 2026): booking here stays shut, for managers and the owner too, until the owner has set both the **first day to book here** and the **old booking page's last day**, and the last day is earlier than the first day. Cancel, End early and Release keep working. Both are set under Manage bookings, Study Rooms settings.

During the handoff, the LVZ schedule tells members when new reservations still use the current Study Rooms calendar and when booking starts here. **Bookings** still opens existing LVZ reservations. When the native switch is unconfigured or booking is paused, the owner can open **Study Rooms settings** directly from the schedule.

**Before the decision.** T normally opens for reservations on the current calendar at 00:00 Pacific three days before it. Check the deployed special-opening rules for T and later dates first. The approved legacy cutoff must be live before the earliest opening. If any required check or approval is missing, keep the main legacy calendar authoritative and defer the switch.

The main legacy scheduler uses `HANDOVER.lastDay` to close member booking, Admin adds, holds, restores and replacement units for later dates. The separate legacy LV Zion app uses `ROOMS_LEGACY_APPROVALS_CLOSE_FROM` for legacy approvals. Its member and direct-add booking, priority workflows and day-of enhancements have separate flags. Verify each effective cutoff and flag on the deployed apps before opening bookings here. Reconcile future bookings and holds without importing them. If rollback is needed, pause new LVZ writes and reconcile intervening changes before any approved reopening of the old calendar.

**Readiness check, December 22, 2026 (Pacific).** Read-only on the live systems, plus a rehearsal with fictional records. No live setting changed.

| Item | Result |
| --- | --- |
| Members who can sign in | **Blocker: 3 of 75 active members (December 23).** The old page needs no account. This figure is a snapshot, so count again before the new date |
| Manager coverage | **Gap: the owner only.** 17 group leaders, 2 unit leaders and 4 pastoral staff hold appointments (a person can hold more than one), none with a linked sign-in yet |
| Rooms, whiteboards and TVs | Match: 4 rooms, 5 whiteboards, 3 TVs in both |
| Weekly service times | Match: Tuesday 7:30 to 8:30 PM; Saturday 10:00 to 11:00 AM, 2:30 to 3:30 PM and 7:30 to 8:30 PM. No special dates or closures here; none configured in the main legacy scheduler. Confirm whether January 1 or 2 has any extra service |
| Early opening | None. The main legacy scheduler has no special days, so January 1 first opens there at 00:00 on December 29 |
| Bookings to reconcile | None. No LVZ bookings after October 19. The public legacy feed listed no room bookings or holds through December 25, its whole window. Recheck before the new date |
| Main legacy cutoff | Released, off. [study-room-scheduler#46](https://github.com/lovelaceaml-hub/study-room-scheduler/pull/46) is on hold. Change its date to the day before T first |
| Separate legacy app | The deployed build has the approval guard. `ROOMS_LEGACY_APPROVALS_CLOSE_FROM` is not set. The member and direct-add booking, priority and day-of flags are not in its production settings, so those writes are off. Approving an old pending request is the only booking path left. It opens only Tuesdays and Saturdays, and showed no reservations for December 22 or 26 |
| Lobby TV | The LVZ slide still uses the legacy feed (`LVZ_ROOMS_TV_SOURCE` is unset). Which address the physical lobby TV opens is still unrecorded and needs someone at the church |
| iPhone widget | The installed widget cannot read the LVZ feed format. A version that can is prepared and passes the widget checks, but is not published |
| Rehearsal on the real dates | Pass. [The January test](../../tests/study-rooms/study-rooms-january-switch-database.test.ts) covers the December 28 settings, the December 29 opening, a group leader hold, January 2 service times, the lobby and feed at midnight on January 1, and a pause |

**Update, December 24, 2026.** Still blocked by sign-ins: none of the 21 leaders who manage rooms has signed in, and 3 of 75 active members ever have. Since the check, 59 logins were prepared, so most members only need [First time here](https://lvz.app/sign-up). Everything else above still stands.

**When it can switch.** T can be any day at least a week after these are true:

| Condition | Needed |
| --- | --- |
| Room managers | At least 5 leaders have signed in and opened Manage bookings, with one at church on each service day |
| People who book | At least 8 of 10 people who booked in the last eight weeks have signed in (needs one read of the old calendar's database, with Anthony's yes) |
| Lobby TV | Someone at the church has read which address the lobby TV opens |

5 managers and 8 of 10 are proposals. If Anthony chooses January 1 by the end of December 28, the old calendar's cutoff must be live before December 29, 00:00 Pacific, and members who cannot sign in would need a manager to book for them. The recommendation is to wait.

**Going back.** Turn on the booking pause in **Study Rooms settings**. Copy bookings made here for later dates to the old calendar by hand, then clear its last day (undo study-room-scheduler#46) and `ROOMS_LEGACY_APPROVALS_CLOSE_FROM`, and remove `LVZ_ROOMS_TV_SOURCE`. Bookings here are kept.

Repeat this check before the new date.

Switch checklist:

1. Done December 18, 2026: migration `20261218120000` applied and the app released (deployment `dpl_C8njnk9CqdLaJjc87EQoDTic3K5C`). Booking here is shut until both LVZ dates are set in step 5.
2. The owner verifies the weekly service times and manager coverage. Check eligible group leaders, unit leaders and pastoral staff with working sign-ins, alongside explicit managers.
3. **Booking dates.** Set the main legacy scheduler's last day to the day before T, live before T opens there. Verify the deployed guard and reconcile any later reservations and holds before opening LVZ.
4. **Separate legacy closure.** Set `ROOMS_LEGACY_APPROVALS_CLOSE_FROM` to T (`YYYY-MM-DD`) on the separate legacy LV Zion app and redeploy it. Verify the deployed cutoff and write flags. Its `/rooms/tv` is a separate player. Check which URL the church's physical lobby TV actually uses before changing its source.
5. **Booking dates, continued.** Record the day before T as the old booking page's last day in LVZ and T as the first day to book here. Review any earlier bookings or holds reported by the settings card. Verify the two calendars allow no overlapping booking dates.
6. **Lobby TV source.** On the switch day set `LVZ_ROOMS_TV_SOURCE=lvz` in Vercel and redeploy, so the Church Display rooms slide shows these bookings. For a TV rollback, remove the setting and redeploy after confirming the old feed still reflects the authoritative calendar.
7. Repoint the iPhone Rooms widget to `https://lvz.app/api/study-rooms/feed`. The native feed groups bookings and closures by day, which the installed widget cannot read. Publish the prepared version as an update to the same widget, open its link in the Claude app and tap Allow, then verify the day, room times, closures and refresh on the phone.
8. Turn on **Priority booking** in the settings once members are booking here.
9. Members need an lvz.app account to book directly. A manager can place a hold for someone without an account and record the reason in Manage bookings.

**Rooms feed:** `GET /api/study-rooms/feed` (public, cached 60 seconds, open to any origin) returns today and the next three days: rooms, each booking's room and times, and closed times (service times and closures; a closed time without a room covers every room). No names, purposes or member details. It reads `study_rooms_feed()`, which only the server can call.

**Lobby screen** (sr-d05): with the rooms source set to lvz.app, the Church Display rooms slide shows a card per room ("In use until 3:00 PM", "Closed until 1:00 PM", "Free until 5:00 PM" or "Free for the rest of today"; service times and closures never show as free), a strip of the day, and "Reserve a room in lvz.app". Never a name.

Reservations appear in My Week and the [private calendar link](../notifications/README.md). Members can opt into evening reminders in **Settings › Notifications**. [Calendar continuity](https://github.com/lovelaceaml-hub/lvzion-official/pull/476) preserves the original calendar event when a reservation moves or ends early. A real booking reminder and phone calendar refresh still need verification. The Free now card on Home and Little booking rooms remain open. The contact link is built and waits for its [database change](../HANDOFF.md#waiting-for-release).

## Current production data

Weekly restrictions were entered once by Anthony's decision of 2026-10-16 through `supabase/owner-data/20261016_study_rooms_service_times.sql` (calendar version 3): Tuesday 7:30 to 8:30 PM; Saturday 10:00 to 11:00 AM, 2:30 to 3:30 PM and 7:30 to 8:30 PM. They are data, not application defaults, and managers can edit them. The application itself has no built-in weekday restrictions.

### Fresh-start correction, October 16, 2026

The owner required a self-contained fresh start. Migration `20261016180000_study_rooms_fresh_calendar.sql` (hosted `20261016173939`) removed the four never-edited installation restrictions, allowed empty weekly calendars, opened booking for the existing audience and wrote one audit event. It removes those defaults only when the calendar was never edited and has no special dates or reservations, so a customized calendar is preserved. Hosted readback after the correction: 0 weekly restrictions, 0 special dates, calendar version 2, booking enabled, 0 reservations, existing grants unchanged. The service times above were entered afterwards. Do not reintroduce unapproved defaults.

## How it is built

- Screens: `app/modules/study-rooms/` (including `members/` for Who can book), `components/study-rooms/` (`booking-sheet.tsx` holds the booking sheet and notices). December 2026 look.
- API: `app/api/study-rooms/` (`route.ts` for availability, plus `command`, `admin`, `operations`, `history`, `access` and the owner's `settings`). Signed-out requests get 401 with private, no-store caching.
- Rules: `lib/study-rooms/` (`domain.ts` holds the service day and purposes). PostgreSQL is authoritative.
- Database: the `study_rooms_*` and `study_room_*` migrations from `20261014221015` to `20261016200000` in `supabase/migrations/`, plus the open-access migration `20261024170000` and `20261216200000_study_rooms_ready.sql` (grace, Reserved labels, the TV read `study_rooms_tv_today()` for the server only, and `study_room_settings()` for the owner only) and `20261217010000_study_rooms_first_day.sql` (`study_first_day()`, checked inside the booking function; applied December 16, 2026) and `20261218120000_study_rooms_switch_ready.sql` (the two guards, release, notes, notices, priority booking, short names, 56-day clean-up, `study_rooms_feed()`; applied December 18, 2026). `20261226030000_study_rooms_use.sql` (`study_room_use()`, managers only) was applied December 24, 2026. Built and waiting: `20261226040000_study_rooms_contact_link.sql` (`study_booking_contacts`, `study_room_contacts()`; the public command and schedule go through `study_room_command_linked` and `study_room_schedule_linked`, so the booking functions stay as they are and the group rule can be applied or undone in any order). Neither changes the switch dates or who may book. Undo: `scripts/rollback/study-rooms-contact-link.sql` after the earlier app build is live, then `scripts/rollback/study-rooms-use.sql`; the first keeps the links table. No double booking is enforced three ways: one lock for every change, a check in the booking function, and the primary key of `study_slots` (one resource, one day, one half-hour). Hosted versions are mapped in the [migration ledger](../HOSTED-MIGRATION-LEDGER.json).

## Checks

Focused checks for a Study Rooms change:

```sh
node --experimental-strip-types --test 'tests/study-rooms/*.test.ts' tests/study-rooms-ready-database.test.ts
npm run build
npx playwright test tests/browser/study-*.spec.ts
node scripts/study-rooms/test-races.mjs   # two members booking or taking over at the same moment; needs local PostgreSQL 16
```

Browser tests use synthetic API data on the real module route with activation disabled. They do not prove a real signed-in booking or physical-phone behavior; report those separately.

## Design

Study Rooms follows the [December 2026 redesign](../design/redesign-2026-12/LVZ-APP.md). Its earlier October looks are in Git history.
