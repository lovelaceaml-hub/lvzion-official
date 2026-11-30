# Lobby check-in stations (lvz.app/qr)

Shared tablets at the lobby doors open **lvz.app/qr**, enter the station PIN and an optional station name (for example "Lobby 1"), and stay unlocked for 18 hours or until someone taps **Lock**. The station works with whichever concert event is active, so the same page is reused for every event.

- The PIN lives only in the production setting `LVZ_QR_STATION_PIN` (4–8 digits) and needs `LVZ_CONCERT_TOKEN_SECRET`; without both, stations stay locked. Changing the PIN signs every tablet out (Lock only clears that tablet's cookie). PIN attempts are limited to 10 per station name and 50 per network every 15 minutes, so tablets restarting together cannot lock each other out.
- Stations together can add at most 80 walk-in attendees per hour; beyond that a manager registers people from the concert module. Walk-ins lock the event row before the capacity check.
- An unlocked station shows the camera and the whole guest list, A to Z with letter dividers, so an usher can scroll to anyone whose ticket will not scan. Typing in the box filters the list (accents and capitals are ignored). The list and counts refresh every 20 seconds and after every check-in, in one request.
- Every check-in (scan, list or walk-in) fills the screen for about 4 seconds: green "Welcome" with the guest's name and party, navy "Welcome back" for someone already checked in, red "Please see an usher" for a ticket that is removed, for another event or not recognized. Tap the screen (or press Escape) to close it sooner.
- **Walk-ins** use the public guest form's fields: full name, party size with each attendee's name, email and who invited them. The whole party is checked in at once and the QR tickets are emailed like any registration. The form warns when the email is already registered, and when the name matches a registered guest (tap Add again to add anyway).
- A station never sees emails, phone numbers or the export, and it cannot undo. Managers undo from the guest list in the concert module.
- Check-ins record the station name instead of a member (`checked_in_station`); reports show it in Checked in by. Undo clears it.
- Code: `app/qr`, `components/qr`, `lib/qr/session.ts`, `app/api/qr/{session,station}`, database function `concert_station` (service role only).
- Database actions (`concert_station`): `status` (event, counts and guest list), `scan`, `check`, `walk`; `list` remains for tablets still on an older page.
- Tests: `tests/qr-session.test.ts` and the station cases in `supabase/tests/concert.sql`.

## Setting up a tablet

1. Open lvz.app/qr in Safari or Chrome and add it to the Home Screen so it opens full screen.
2. Enter the PIN and a station name, then allow the camera when asked.
3. Turn off auto-lock for the event, keep the tablet charging, and stand it facing guests: the station uses the front camera, so guests hold their ticket up to the screen and see it in the preview.
