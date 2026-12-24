# Notifications and the calendar link: privacy note

Written December 18, 2026, before any new channel is switched on (plan items ss-p07, ss-f07, ss-f11; build thread A3). PRODUCT-DECISIONS asks for a short confidentiality review before phone notifications, a calendar link or email carry anything. This note is that review. Each channel is switched on separately (plan decision ss-d01, recommended option), and only when the project coordinator says so.

Anthony's choices this note follows:

- ov-d04 (December 17, 2026): lock screens show details for the member's own things.
- ss-d02 (December 17, 2026): no email fallback.
- Talk message previews (December 18, 2026): ordinary, positively classified text requires both shared **Show details** and the member's explicit Talk opt-in. Both settings must have stored affirmative values. The Talk opt-in starts off. Leader-room, prayer, care, student, review and unclassified text stays generic.

## 1. In-app notices (live today, no new approval)

- Seen only by the member they are for, inside lvz.app after sign-in.
- New: a notice may carry one short line (at most 140 characters) about the member's **own** item, written by the app's own database code, for example "Your booking in Room 2 moved to 7:00 PM". It never names another member and never holds notes, reasons, care details or contact details. Older notices without a line keep the generic text.

## 2. Phone notifications (built, off until switched on)

What a notification may say:

| About | Lock screen text | Example |
|---|---|---|
| Your own item (your duty, your booking, your hosting, your reminder) | App name and what and when | "Worship Duty: Usher 1, Sunday 9:00 AM" |
| Something about another member, or a review queue | Generic only | "Someone needs cover for a duty you can take." "1 item waits for your review." |
| Anything, when the member turns **Show details** off | Generic only | "You have an update in Worship Duty." |

Show details and the kinds are read again when each message is sent, so switching one off also covers anything already waiting to go out. The sender also checks access to the source item or review queue when it claims a message. Recorded deliveries are excluded from retries. A repeated report applies once, and a report from an older claim cannot change a newer claim. A lost provider acknowledgment can still result in a duplicate submission. Retries use the same provider topic and display tag.

Never in a notification: another member's name, contact details, notes, the reason someone asked off, care or follow-up details, Contacts records.

How it works and what is kept:

- Phones are reached only through the browsers' own push services (Google, Mozilla, Apple, Microsoft). Any other address is refused when a phone is added and never contacted.
- Opt in, per phone. On iPhone it only works after lvz.app is added to the Home Screen. Old duty app registrations do not carry over; members turn it on again.
- The member picks which kinds arrive: reminders the evening before, asks for you (cover, hosting), changes to your own items, announcements, review queues (managers).
- The text is encrypted on our server for that one phone (Web Push encryption). Apple, Google or Mozilla carry it but cannot read it; they see only that a message went to that phone and when.
- Stored per phone: the push address and its keys, linked to the member. Removed when the member turns notifications off on that phone, when the push service says the phone is gone, or when the member's sign-in is suspended or the record merged away.
- A sent message's text is kept 7 days (to avoid sending twice), then deleted. Nothing is written to logs except counts.
- Reminders are queued from 6 PM Las Vegas time the evening before and expire at the next Las Vegas midnight. A reminder uses only the remaining time at submission, and the app worker skips expired payloads. There are no other reminder timing rules or quiet hours.
- A duty reminder also names the service and its place ("Usher #1, Sabbath Day Morning, Main Sanctuary") while its own switch is on, as it has been since December 24, 2026 ([details](README.md#duty-reminders-with-the-place)). It is still only the member's own duty, and **Show details** off still gives the generic line.

### Talk delivery

The sender checks current access, membership, message and thread removal, notification level and mute state at claim and again before submission. For me covers current mentions and replies to followed threads. The sender also rechecks device ownership and both preview settings before submitting. It resolves ordinary text from the current message revision and a trusted source classification. Attachments, polls, forwards, cards and unknown contexts stay generic. Seen by is visible only to the message writer.

Quiet hours follow Las Vegas time. They suppress phone alerts when a message arrives or when the sender would submit it. Activity remains available, and quiet-hour items are discarded instead of sent afterward.

Talk delivery also requires `LVZ_TALK_PUSH_ENABLED=true` alongside the shared push switch. The composer producer has a separate database switch that starts off. When approved and enabled, it stages generic outbox rows for new, eligible composer posts. It classifies plain posts and plain replies only when the current root also qualifies. Classification uses the composer path and source metadata only. The separate approval for Talk delivery still applies.

## 3. The personal calendar link (built, off until switched on)

- One private link per member, made of a long random code (244 random bits). No name or member number is in it.
- Anyone who has the link can read those entries, so it is treated like a password: shown only to the member in Settings, never in a notice, a log or another page.
- It shows only the member's own things: their duties (duty and service), their room bookings (room and time), the mornings they host prayer, Our Group events they answered Going to (title, place and time only), and activities an app scheduled for them. Each entry has a title, time, place and the app's name, and a reminder one hour before (suggestion ss-s01).
- It never shows another member's name, notes, contact details or reasons. Items from 30 days back to 180 days ahead.
- **Reset** gives a new link at once; fresh requests to the old URL return 404. A phone can display previously downloaded entries until it refreshes or the subscription is removed. **Remove** turns it off.
- It stops by itself if the member's sign-in is suspended or the record becomes inactive or merged.
- Old Worship Duty app calendar links (public, by name) are not redirected to this link. At the Worship Duty switch the old app shows one "this calendar moved" entry for a set period; that is a named request to the coordinator at the switch.

## 4. Email

None (ss-d02). Sign-in mail keeps the free mail plan to itself.

## Switching on

| Channel | What turns it on | Who decides |
|---|---|---|
| Notice lines | The release that carries the migration | Coordinator |
| Phone notifications | Migration applied, keys `LVZ_VAPID_PUBLIC_KEY` and `LVZ_VAPID_PRIVATE_KEY` and `LVZ_PUSH_ENABLED=true` in Vercel, then the sender schedule | Coordinator, after reading this note |
| Calendar link | Migration applied and `LVZ_CALENDAR_LINK_ENABLED=true` in Vercel | Coordinator, after reading this note |

Turning a channel off is the same setting removed; phones stop receiving at once and calendar links answer "not found".
