# Study Rooms

[Open Study Rooms](https://lvz.app/modules/study-rooms) · [Who can book](https://lvz.app/modules/study-rooms/members)

Members reserve study rooms, whiteboards and TVs inside LV Zion Official. The module uses this app's own sign-in, inventory, calendar, reservations and permissions. It has no connection to any other scheduler (the separate lvrooms.web.app reads nothing from it).

## Who can do what

| Who | Can |
| --- | --- |
| Every signed-in member, including Unassigned members | See availability, reserve, change, end early or cancel their own reservations, see their own history (Anthony, 2026-10-24) |
| Group leader (by appointment, wherever they are placed) | The above, plus **Who can book** for any group they lead |
| Reservation manager (explicit `manager` grant) and the owner | Holds, inventory, date closures, weekly service restrictions, special dates, other members' reservation details and history |
| Owner only | **Study Rooms settings** on the Manage bookings screen: pause or open booking, the 20-minute grace, the first day to book here, and who manages Study Rooms |

Other members' bookings show as Reserved, never with a name or purpose, also to members of the same group. Department, technical and pastoral titles give no management rights.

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
- A booking pause (the owner's **Members can book** switch) stops new reservations and holds while cancellation and early release keep working. The page then says reservations are paused.
- **First day to book here** (owner only, off unless a day is set) refuses every new booking, hold and reschedule to an earlier day, for managers and the owner too. Cancel and End early keep working, and an early booking can move to an allowed day. The page tells members when booking starts and to keep using the current booking page for earlier days. It names no other app and has no link, because the app may not point to other apps (`tests/fresh-start.test.ts`). The settings card counts confirmed bookings and holds dated before that day, so the owner can check each with the member and cancel it. The limit ends by itself when the day arrives in Las Vegas. It needs migration `20261217010000_study_rooms_first_day.sql`; without it the app works as before and the setting is hidden.

Every change needs a reason, is audited and is checked against the current version. Calendar changes never silently remove existing reservations.

## Getting ready to replace the old booking page

Plan: one church app (PR 133). Nothing switches by itself: members keep booking at the old address until Anthony picks a date. Migration `20261216200000_study_rooms_ready.sql` was applied and the app released on December 16, 2026: the 20-minute grace, Reserved labels and the owner settings card are live.

Before the switch:

1. The server-checked first bookable day (PR 133, item 7) is built, not yet released: its migration is in the ledger's not-applied list. Once live, the owner sets the switch date under Manage bookings, Study Rooms settings, **before** members are sent here, and the old page's last bookable day is set to the day before. Then clear the earlier bookings the card counts.
2. The owner names the managers under Manage bookings, Study Rooms settings. Nobody shares a PIN.
3. Rename the boards under Resources & date closures if the notes are wanted: Board 1 to 3 "(Large)", Board 4 and 5 "(Vertical)".
4. Members need an lvz.app account. Anyone can sign up at lvz.app. Until then a manager can place a hold for someone, with the name in the reason.
5. On the switch day set `LVZ_ROOMS_TV_SOURCE=lvz` in Vercel and redeploy, so the Church Display rooms slide shows these bookings. Removing it and redeploying goes back to the old feed.

Not built: importing old bookings, priority takeover and Force override (Anthony has not decided). The iPhone rooms widget still reads the old booking page's public feed.

## Current production data

Weekly restrictions were entered once by Anthony's decision of 2026-10-16 through `supabase/owner-data/20261016_study_rooms_service_times.sql` (calendar version 3): Tuesday 7:30 to 8:30 PM; Saturday 10:00 to 11:00 AM, 2:30 to 3:30 PM and 7:30 to 8:30 PM. They are data, not application defaults, and managers can edit them. The application itself has no built-in weekday restrictions.

### Fresh-start correction, October 16, 2026

The owner required a self-contained fresh start. Migration `20261016180000_study_rooms_fresh_calendar.sql` (hosted `20261016173939`) removed the four never-edited installation restrictions, allowed empty weekly calendars, opened booking for the existing audience and wrote one audit event. It removes those defaults only when the calendar was never edited and has no special dates or reservations, so a customized calendar is preserved. Hosted readback after the correction: 0 weekly restrictions, 0 special dates, calendar version 2, booking enabled, 0 reservations, existing grants unchanged. The service times above were entered afterwards. Do not reintroduce unapproved defaults.

## How it is built

- Screens: `app/modules/study-rooms/` (including `members/` for Who can book), `components/study-rooms/`. Liquid Opal material with the Lavender Softform palette (`study-rooms` in `lib/module-styles.ts`); side-by-side captures are `study-*` in the [design gallery](../design/atlas-build/README.md).
- API: `app/api/study-rooms/` (`route.ts` for availability, plus `command`, `admin`, `operations`, `history`, `access` and the owner's `settings`). Signed-out requests get 401 with private, no-store caching.
- Rules: `lib/study-rooms/` (`domain.ts` holds the service day and purposes). PostgreSQL is authoritative.
- Database: the `study_rooms_*` and `study_room_*` migrations from `20261014221015` to `20261016200000` in `supabase/migrations/`, plus the open-access migration `20261024170000` and `20261216200000_study_rooms_ready.sql` (grace, Reserved labels, the TV read `study_rooms_tv_today()` for the server only, and `study_room_settings()` for the owner only) and `20261217010000_study_rooms_first_day.sql` (`study_first_day()`, checked inside the booking function; not applied yet). No double booking is enforced three ways: one lock for every change, a check in the booking function, and the primary key of `study_slots` (one resource, one day, one half-hour). Hosted versions are mapped in the [migration ledger](../HOSTED-MIGRATION-LEDGER.json).

## Checks

Focused checks for a Study Rooms change:

```sh
node --experimental-strip-types --test tests/study-*.test.ts
npm run build
npx playwright test tests/browser/study-*.spec.ts
node scripts/study-rooms/test-races.mjs   # two members booking at the same moment; needs local PostgreSQL 16
```

Browser tests use synthetic API data on the real module route with activation disabled. They do not prove a real signed-in booking or physical-phone behavior; report those separately.

## Design history

Study Rooms went through several approved looks in October 2026 (Soft Panels and rounded time tiles on October 18, Lavender Softform on October 19). Liquid Opal replaced the shared visual layer on October 24 and kept the Lavender Softform colours for this module. The per-release receipts are in Git history.
