# Study Rooms

[Open Study Rooms](https://lvz.app/modules/study-rooms) · [Who can book](https://lvz.app/modules/study-rooms/members)

Members reserve study rooms, whiteboards and TVs inside LV Zion Official. The module uses this app's own sign-in, inventory, calendar, reservations and permissions. The separate lvrooms.web.app scheduler reads nothing from it.

**December 21.** The [legacy server](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/50929416638), [Firebase Hosting](https://github.com/lovelaceaml-hub/study-room-scheduler/actions/runs/50931067470) and [third scheduler](https://github.com/lovelaceaml-hub/preaching/pull/22) have cutoff guards. LVZ’s first and last booking dates are both unset. The current booking site still accepts requests and supplies the lobby TV.

## Who can do what

| Who | Can |
| --- | --- |
| Every signed-in member, including Unassigned members | See availability, reserve, change, end early or cancel their own reservations, see their own history (Anthony, 2026-10-24) |
| Group leader (by appointment, wherever they are placed) | The above, plus **Who can book** for any group they lead |
| Eligible active group leaders, unit leaders and pastoral staff, explicit reservation managers and the owner | Holds, inventory, date closures, weekly service restrictions, special dates, other members' reservation details and history |
| Owner only | **Study Rooms settings** on the Manage bookings screen: pause or open booking, the 20-minute grace, both cutoff dates, priority booking, and named manager grants |

What others see of a booking (Anthony's plan choices sr-d06 and f_sr-f13, 2026-12-17): a member who is placed in a group sees the short name ("John" or "John S" when two members share a first name that day) and taps a booking to see its purpose; the detail shows only for Other. Unassigned members see Reserved. Contact and New Member details are never shown to other members. Room managers also see the private manager note. The lobby screen and the rooms feed never show a name. Migration `20261224070000` is live. Current group leaders, unit leaders and pastoral staff with eligible accounts manage Study Rooms by appointment (sr-d10). When a leader’s appointment ends or the group or unit is deactivated, the role-based access ends. The owner and explicit managers retain access. Only the owner can change booking activation, cutoff dates, grace, priority or named grants.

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
- **Clean-up after 56 days** (sr-d09): once a day the server removes notes, notices, request receipts and private details of bookings older than 56 days; the booking itself stays as history.
- A booking pause (the owner's **Members can book** switch) stops new reservations and holds while cancellation and early release keep working. The page then says reservations are paused.
- **First day to book here** (owner only, off unless a day is set) refuses every new booking, hold and reschedule to an earlier day, for managers and the owner too. Cancel and End early keep working, and an early booking can move to an allowed day. The page tells members when booking starts and to keep using the current booking page for earlier days. It names no other app and has no link, because the app may not point to other apps (`tests/fresh-start.test.ts`). The settings card counts confirmed bookings and holds dated before that day, so the owner can check each with the member and cancel it. The limit ends by itself when the day arrives in Las Vegas. It needs migration `20261217010000_study_rooms_first_day.sql`; without it the app works as before and the setting is hidden.

Every change needs a reason, is audited and is checked against the current version. Calendar changes never silently remove existing reservations.

## Getting ready to replace the old booking page

Target switch: January 1, 2027 (Anthony's plan choice sr-d08). Go or no-go check: December 29, 2026. Nothing switches by itself, and each step marked (yes) needs Anthony's yes for that step.

**Two guards** (migration `20261218120000_study_rooms_switch_ready.sql`, applied and released December 18, 2026): booking here stays shut, for managers and the owner too, until the owner has set both the **first day to book here** and the **old booking page's last day**, and the last day is earlier than the first day. Cancel, End early and Release keep working. Both are set under Manage bookings, Study Rooms settings.

**Temporary member handoff (December 22, 2026).** Anthony requested direct access from LVZ to the current booking calendar while the separate calendar remains the writer. For this transition, **Open booking calendar** is an outbound link to [lvrooms.web.app](https://lvrooms.web.app/). It appears while the switch is unconfigured or for dates before the native start. LVZ sends no booking data or session information. The calendar opens its own browser session and checks which dates it still accepts. Pausing native booking hides the link. On dates that can be booked in LVZ, members use **Reserve**. The approved exception covers this link during the handoff.

**Before the December 29 review.** January 1 normally opens for reservations at 00:00 Pacific on December 29. Check the deployed special-opening rules for January 1 and later dates first. Finish the readiness decision before the earliest opening, by the end of December 28 at the latest. If the checks or approvals are missing, keep the old calendar authoritative and defer the switch.

Both legacy schedulers have cutoff guards. Verify the effective cutoff for members, Admin adds, holds, restores and replacement units before opening bookings here. Reconcile future bookings and holds without importing them. If rollback is needed, pause new LVZ writes and reconcile intervening changes before any approved reopening of the old calendar.

Switch checklist:

1. Done December 18, 2026: migration `20261218120000` applied and the app released (deployment `dpl_C8njnk9CqdLaJjc87EQoDTic3K5C`). Booking here is shut until step 3.
2. The owner verifies the weekly service times and manager coverage. Check eligible group leaders, unit leaders and pastoral staff with working sign-ins, alongside explicit managers.
3. (yes) Set the old page's last day to December 31, 2026 in lvrooms and here, then the first day to book here to January 1, 2027. Clear any earlier bookings the card counts.
4. The old LV Zion app (lvzion.vercel.app) has its own Study Rooms and lobby TV page `/rooms/tv`. Counted December 18, 2026 (count only): 18 bookings ever, the latest on August 1, 2026, and none today or later, so nothing needs re-entering. (yes) Close its Rooms on the same switch day. Before the switch, check which lobby TV the church actually shows.
5. (yes) On the switch day set `LVZ_ROOMS_TV_SOURCE=lvz` in Vercel and redeploy, so the Church Display rooms slide shows these bookings. Removing it and redeploying goes back to the old feed.
6. Repoint the iPhone rooms widget to `https://lvz.app/api/study-rooms/feed`.
7. Turn on **Priority booking** in the settings once members are booking here.
8. Members need an lvz.app account. Until then a manager can place a hold for someone, with the name in the reason.

**Rooms feed:** `GET /api/study-rooms/feed` (public, cached 60 seconds, open to any origin) returns today and the next three days: rooms, each booking's room and times, and closed times (service times and closures; a closed time without a room covers every room). No names, purposes or member details. It reads `study_rooms_feed()`, which only the server can call.

**Lobby screen** (sr-d05): with the rooms source set to lvz.app, the Church Display rooms slide shows a card per room ("In use until 3:00 PM", "Closed until 1:00 PM", "Free until 5:00 PM" or "Free for the rest of today"; service times and closures never show as free), a strip of the day, and "Reserve a room in lvz.app". Never a name.

Not built yet: booking reminders (f_sr-f62), the Free now card on Home, calendar link, Little booking rooms, insights, holds for people without an account.

## Current production data

Weekly restrictions were entered once by Anthony's decision of 2026-10-16 through `supabase/owner-data/20261016_study_rooms_service_times.sql` (calendar version 3): Tuesday 7:30 to 8:30 PM; Saturday 10:00 to 11:00 AM, 2:30 to 3:30 PM and 7:30 to 8:30 PM. They are data, not application defaults, and managers can edit them. The application itself has no built-in weekday restrictions.

### Fresh-start correction, October 16, 2026

The owner required a self-contained fresh start. Migration `20261016180000_study_rooms_fresh_calendar.sql` (hosted `20261016173939`) removed the four never-edited installation restrictions, allowed empty weekly calendars, opened booking for the existing audience and wrote one audit event. It removes those defaults only when the calendar was never edited and has no special dates or reservations, so a customized calendar is preserved. Hosted readback after the correction: 0 weekly restrictions, 0 special dates, calendar version 2, booking enabled, 0 reservations, existing grants unchanged. The service times above were entered afterwards. Do not reintroduce unapproved defaults.

## How it is built

- Screens: `app/modules/study-rooms/` (including `members/` for Who can book), `components/study-rooms/` (`booking-sheet.tsx` holds the booking sheet and notices). December 2026 look.
- API: `app/api/study-rooms/` (`route.ts` for availability, plus `command`, `admin`, `operations`, `history`, `access` and the owner's `settings`). Signed-out requests get 401 with private, no-store caching.
- Rules: `lib/study-rooms/` (`domain.ts` holds the service day and purposes). PostgreSQL is authoritative.
- Database: the `study_rooms_*` and `study_room_*` migrations from `20261014221015` to `20261016200000` in `supabase/migrations/`, plus the open-access migration `20261024170000` and `20261216200000_study_rooms_ready.sql` (grace, Reserved labels, the TV read `study_rooms_tv_today()` for the server only, and `study_room_settings()` for the owner only) and `20261217010000_study_rooms_first_day.sql` (`study_first_day()`, checked inside the booking function; applied December 16, 2026) and `20261218120000_study_rooms_switch_ready.sql` (the two guards, release, notes, notices, priority booking, short names, 56-day clean-up, `study_rooms_feed()`; applied December 18, 2026). No double booking is enforced three ways: one lock for every change, a check in the booking function, and the primary key of `study_slots` (one resource, one day, one half-hour). Hosted versions are mapped in the [migration ledger](../HOSTED-MIGRATION-LEDGER.json).

## Checks

Focused checks for a Study Rooms change:

```sh
node --experimental-strip-types --test 'tests/study-rooms/*.test.ts' tests/study-rooms-ready-database.test.ts
npm run build
npx playwright test tests/browser/study-*.spec.ts
node scripts/study-rooms/test-races.mjs   # two members booking or taking over at the same moment; needs local PostgreSQL 16
```

Browser tests use synthetic API data on the real module route with activation disabled. They do not prove a real signed-in booking or physical-phone behavior; report those separately.

## Design history

Study Rooms went through several approved looks in October 2026 (Soft Panels and rounded time tiles on October 18, Lavender Softform on October 19). Liquid Opal replaced the shared visual layer on October 24 and kept the Lavender Softform colours for this module. The per-release receipts are in Git history.
