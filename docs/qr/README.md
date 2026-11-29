# Lobby check-in stations (lvz.app/qr)

Shared tablets at the lobby doors open **lvz.app/qr**, enter the station PIN and an optional station name (for example "Lobby 1"), and stay unlocked for 18 hours or until someone taps **Lock**. The station works with whichever concert event is active, so the same page is reused for every event.

- The PIN lives only in the production setting `LVZ_QR_STATION_PIN` (4–8 digits). Changing it signs every tablet out. All tablets share one limit of 10 PIN attempts per 15 minutes.
- An unlocked station can scan a ticket QR code, search registrations by name (two letters or more), check a guest in and add a walk-in. It never sees emails, phone numbers or the guest list export, and it cannot undo. Managers undo from the guest list in the concert module.
- Check-ins record the station name instead of a member (`checked_in_station`); reports show it in Checked in by. Undo clears it.
- Code: `app/qr`, `components/qr`, `lib/qr/session.ts`, `app/api/qr/{session,station}`, database function `concert_station` (service role only).
- Tests: `tests/qr-session.test.ts` and the station cases in `supabase/tests/concert.sql`.

## Setting up a tablet

1. Open lvz.app/qr in Safari or Chrome and add it to the Home Screen so it opens full screen.
2. Enter the PIN and a station name, then allow the camera when asked.
3. Turn off auto-lock for the event, keep the tablet charging, and stand it facing guests: the station uses the front camera, so guests hold their ticket up to the screen and see it in the preview.
