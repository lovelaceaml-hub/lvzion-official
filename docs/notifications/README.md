# Notifications, calendar link and Home's Needs you

**Live December 21.** Calendar links, shared push, Talk composer delivery and the five-minute fallback are enabled. Dedicated dispatch authentication returned 200 with an empty queue and 401 without authorization. Four scheduled runs succeeded. No personal feed or device subscription was created for testing.

Shared services from the one app plan (tabs shared-services and home; build thread A3, December 18, 2026). Every module uses these instead of building its own. Privacy rules: [PRIVACY.md](PRIVACY.md) (written first, sent to the project coordinator before any channel goes on).

## What members get

- **Settings › Notifications** (`/settings/notifications`): turn phone notifications on for this phone (on iPhone after adding LV Zion to the Home Screen), pick the kinds (Reminders, Asks for you, Changes to your things, Announcements, and Review queues for managers), **Show details** on the lock screen, a test, and the list of their phones. The phone’s own question opens only after a tap on **Turn on**, with the reason beside the button, because Apple’s documentation says an iPhone app’s first answer is kept and later requests do not ask again ([source](https://developer.apple.com/documentation/usernotifications/asking-permission-to-use-notifications)). Never call `requestPermission` anywhere else. A blocked phone gets the way back through its own settings.
- **Settings › Calendar link** (`/settings/calendar`): one private link with Add to calendar, Copy, Reset (asks to confirm) and Remove.
- **Home, Today**: **Needs you** at the top (hosting to confirm, duties they can cover, unread asks from apps, and one line for managers' reviews; up to five rows), then the next activity and a **My Week** line with the week's summary.
- **Home, managers**: a **To review** card with counts per app they manage, plus member requests and transfers.
- **My Week**: **Subscribe** to the calendar link once it is switched on; the one-week file stays as a fallback.
- No email (Anthony's choice ss-d02).

## How it works

| Piece | Where |
|---|---|
| Notice kind and one-line summary (own items only), member settings, phones, outbox, reminders, sender claim and report | `supabase/migrations/20261218200500_notification_channels.sql` |
| Calendar link table, member commands, feed | `supabase/migrations/20261218201500_calendar_link.sql` |
| Database wake of the sender: right after a message is queued, and every 5 minutes (pg_cron and pg_net; a no-op where they are missing) | `supabase/migrations/20261218202500_notification_sender_schedule.sql` |
| Sender (Web Push, VAPID) | `lib/server/push.ts`, `app/api/notifications/dispatch` |
| Member API | `app/api/notifications` (settings, subscribe, unsubscribe, test), `app/api/calendar-link` |
| Calendar file | `lib/calendar/ics.ts`, `app/api/calendar/[token]` (`.ics`, 404 for any unknown, reset or stopped link) |
| Phone side | `public/sw.js` `push` and `notificationclick` (opens only pages of lvz.app) |
| Needs you and the review card | `lib/home/needs-you.ts`, `components/member-home.tsx` |

For module builders:

- Write `app_private.module_notices` as before. Add `kind` (`asks`, `changes`, `announcements`, `reviews`) when `requires_action` alone does not say it, and `summary` (at most 140 characters) only for the recipient's **own** item, never another member's name, notes, reasons or contact details. Asks and reviews always show generic text on the lock screen.
- Put the member's own scheduled things in `app_private.module_activities`: they appear in My Week, the calendar link and the evening reminders without more work.
- A thing with no start time goes in with `all_day=true`, from Las Vegas midnight to the next Las Vegas midnight (one day per row, checked by the table; a thing that lasts several days is one row per day; migration `20261219061500_all_day_activities`). Home and My Week say "All day", the calendar link writes a date (`DTSTART;VALUE=DATE`) with a reminder at 6 PM the evening before, and the phone reminder reads "Tomorrow: title".
- The trigger on `module_notices` never makes a module's change fail.

## Switching on (done December 21, 2026)

All channels are on in production. Keep these steps for a rebuild or a restart after a rollback.

1. Apply `notification_channels` and `calendar_link` (in that order). Nothing is sent and no link exists until members act.
2. Calendar link: set `LVZ_CALENDAR_LINK_ENABLED=true` in Vercel production and redeploy.
3. Phone notifications: with sending and the Talk producer off, create the VAPID pair once and store `LVZ_VAPID_PUBLIC_KEY` and `LVZ_VAPID_PRIVATE_KEY` in Vercel production. Generate a separate random dispatch secret (32 random bytes encoded as hex is suitable) and store it as the server-only `LVZ_PUSH_DISPATCH_SECRET`. Leave the existing `CRON_SECRET` in place for other jobs. In Supabase Vault, store the same dedicated value as `lvz_push_dispatch_secret` and set `lvz_push_dispatch_url` to `https://lvz.app/api/notifications/dispatch`. Deploy compatible code with sending still off. Verify only presence and the target, then apply `notification_sender_schedule` after approval. Before enabling `LVZ_PUSH_ENABLED=true` and redeploying, recheck pending rows and subscriptions. Keep Talk delivery and its producer off until shared push has passed the named phone check.
   A configured dedicated value must be valid. Legacy deployments use `CRON_SECRET` only when the dedicated setting is absent.
4. Check: Settings › Notifications on a phone, Turn on, Send a test.

Turning off: remove the setting and redeploy. Dispatch stops accepting new deliveries, and a disabled calendar link returns 404. When rolling back push, stop the schedule and the insert wake trigger. Provider-accepted payloads can still be delivered until they expire.

The delivery recovery migration and app use a matching claim and report format. Apply the migration and deploy the matching app while phone notifications are off. Database maintenance can call `app_private.push_purge_expired()` with the database owner role even while sending is disabled. The migration installs no cleanup job. Any recurring cleanup still needs an approved schedule.

## Duty reminders with the place

The evening-before reminder already covers a member's own duty: once, at 6 PM Las Vegas the evening before, only on a phone they registered, only with **Reminders** on. It says the duty and the time. Migration `20261225070000_worship_duty_reminder_text` (applied December 24, 2026) adds a switch that makes the same reminder name the service and the place too, and say Guidance Teacher where the duty label is only a sanctuary position.

| Switch | Lock screen text |
|---|---|
| Off | Tomorrow 9:00 AM: Usher #1 |
| On | Tomorrow 9:00 AM: Usher #1, Sabbath Day Morning, Main Sanctuary |
| On, Guidance Teacher | Tomorrow 9:00 AM: Guidance Teacher, Small Sanctuary #1, Sabbath Day Morning |

- On: `update app_private.worship_settings set duty_reminder_place=true;` Off: the same with `false`. No deployment is needed either way. **On since December 24, 2026, 16:30 UTC**, by the project coordinator's decision; Anthony had not answered the question himself. It changes wording only, reached nobody that day and is easy to switch back.
- The switch changes the wording only. It does not start or stop reminders: those follow the shared phone switch and each member's settings. Changing it in the evening does not send a second reminder.
- Who it could reach (counts only): members with a scheduled duty tomorrow or later, an account, a registered phone and Reminders on. On December 24, 2026 that was 0: no phone was registered and no upcoming duty was attached to a member record.
- Test: `tests/worship-duty/worship-duty-reminder-database.test.ts`. Undo: `scripts/rollback/worship-duty-reminder-text.sql`.

## Checks

Focused area `notifications` in `scripts/focused-checks.mjs`: `tests/notifications/notifications.test.ts` (calendar file, commands, Needs you, service worker), `tests/notifications/notifications-database.test.ts` (11 database checks on fictional data), `tests/browser/notifications.spec.ts`, `tests/browser/home-needs-you.spec.ts`, plus the frame harness.

## Home cards

Released on December 18, 2026 ([production record](../HANDOFF.md#release-history)). Home can show the next duty after today in the current week, Study Rooms availability, and the newest published Mother's Love recognition. Cards show when the member can open the app and there is something to display. Study Rooms also honors the booking pause and switch dates. Use **Hide** on a card and **Settings › Home cards** to bring it back in the same browser. The `home-cards` focused checks cover the card logic and fictional browser flows.

## Not yet done
- Old Worship Duty calendar links show a "moved" entry at the Worship Duty switch (named request then).
- Checked December 23, 2026 UTC: the sender woke every five minutes with 200 answers and no failures. On the live site, the phone-side worker showed a test push, replaced an expired one with the generic line and dropped a link to another site. This used Chromium's simulated push. The calendar file from the feed code passed an independent calendar reader, including an all-day item and long titles.
- Never yet checked: a real phone receiving a notification, a real calendar subscribing. No member had registered a phone or created a calendar link by that date. Both need a signed-in member on their own device.

## Merging duplicate members

Notification settings, phones, outbox, audit and the calendar link stay on the old record when two member records are merged (they do nothing there, because sending and the feed need a working account). They are marked with a table comment starting `merge: stays`, which `app_private.merge_blockers` now skips. A module can mark its own per-member settings or history the same way.

## Talk composer delivery

The composer producer and Talk sender have separate switches. The producer records ordinary context for eligible plain composer posts and replies under a current ordinary root. Outbox rows contain a generic title, generic body and source reference. Eligible composer posts with attachments, protected roots or leader-room context stay generic. Polls, forwards, scheduled posts, prayer replies and linked module posts use separate source paths. An edit invalidates the recorded preview revision. A retry of a post that was saved before the producer was enabled does not enqueue it.

The December 18 preferences, delivery and composer migrations and the December 21 sender schedule are applied. Both the database producer and the Talk sender are on. Shared push is on.

For rollback, stop the Talk sender and redeploy, then disable the composer producer. Preserve messages, preferences and receipts. Review queued rows before restarting. Stop both wake paths for a full rollback. A provider can still deliver a previously accepted message until expiry.
