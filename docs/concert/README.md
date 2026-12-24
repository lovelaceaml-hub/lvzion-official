# Event Invitation and Registration

[Open the shared concert invitation](https://lvz.app/concert/rsvp) · [Open the member module](https://lvz.app/modules/concert)

**The Words of Mother’s Love That Bring Peace** (the Healing Concert) ran Sunday, December 6, 2026, from **4:30 to 6:00 p.m. Pacific** at World Mission Society Church of God, 6720 W Sahara Ave, Las Vegas, NV 89146. Invitation copy reads “Experience the healing power of Mother’s love through heartfelt messages, uplifting music, and inspiring performances.” The program (11 songs, Anthony 2026-11-12) shows in the member module and on tickets; there is no participation score (Anthony's choice).

## Current state

- Live since 2026-11-12 (migration `20261112180000_healing_concert`); later releases are listed under [Release history](#release-history). The latest concert migration is `20261204053830_concert_share_from_status`; deployment IDs after 2026-12-02 were not recorded.
- The attendance sheet sync has been live since 2026-11-29, the lobby check-in stations since 2026-11-30 ([QR stations](../qr/README.md)).
- The event date has passed. The records show 229 thank-you emails accepted by the mail service (170 on December 7, 59 on December 8 after the plan's daily limit reset) and 120 of 220 reminders. The other 100 reminders were never sent: each daily run stopped after 45 seconds, about 60 emails, and the message had only two runs. How many people answered the survey has not been checked.
- `LVZ_CONCERT_TOKEN_SECRET` signs tickets: never rotate it while issued tickets may still be scanned.
- No participation score (Anthony's choice at the first release, 2026-11-12).

## Invitation and registration

- At normal text size the opening view fits one phone screen. Keep the countdown (days, hours, minutes and seconds), playable film, event details and prominent Register action in view. The public landing omits the program list. The promo starts muted. Guests can enable audio themselves.
- Use the supplied event artwork and its poster palette. The heart and musical lines move while the phone is still. Keep controls usable under Reduce Motion. Keep the top-right corner clear of a Pause button.
- Register hops twice every ten seconds for its first minute with a gold glow. The stop button, Register, Help and Reduce Motion end the attention animation for the current visit. Opening and completion use the original sweep. Questions use full-screen paths with distinct launch edges, turns and landing areas. Back mirrors the destination path.
- The registration uses the supplied greeting wave at opening, inclusiveness with coral and lilac hearts on the guest form, consideration with hearts following in pairs on invitation steps, and gratitude with honey and champagne hearts when registration or invitations succeed. Small gold glints accompany each expression. Completion opens the glints in a wider fan.
- Form fields stay in place during the sweep. Keep the ornaments click-through, stop them on field or keyboard interaction, and respect Reduce Motion. The greeting, consideration and gratitude illustrations follow the [official Daily Check](https://heavenlymotherslove.org/en/checklist).
- The card fits the visible phone screen. Registration steps share one bottom anchor. The card can change height as questions change, and text-entry steps keep the campaign emblem visible. The bottom edge rises with the on-screen keyboard and returns to its resting position on dismissal. The form groups fields into pages when space is tight. While the on-screen keyboard is visible, the current page stays put and the card scrolls internally to keep the focused field reachable. A valid Next or Continue closes the keyboard so the new fields stay in view. If a field needs correction, focus stays on the field. Additional party names stay together in their own list. Keep Help outside the card with a muted 28 × 28 px circle, a 44 × 44 px touch target and a visible keyboard focus ring. Returning from Help or Back preserves the draft. Closing a completed registration clears its ticket details.
- On the shared page the first question is **Are you a member of the Church of God?** The equally prominent choices are **I am a member.** and **I am a guest.** On an invitation link the host appears inside **Tap here to register**. Named guests go directly to the guest form with their name and the inviter filled in. Email is filled in when supplied by the sender. Guests can edit their name and email. The inviter comes from the link. A reusable host link fills only the inviter.
- Members choose to register themselves or invite someone. Both paths require Full Name, Email and Group Leader. The group leader is saved privately with new invitations. Collect the invitation count, each recipient’s name and relationship, optional email, and first-visit and VIP flags. Selecting VIP reveals title, organization and category. Important Notes is optional and accepts up to 2,000 characters per recipient. Only Concert organizers can read it in Guest list → Named invitations. Members register and create invitations without an email code. After a registration or invitation, the device remembers the person's own Full Name, Email and Group Leader in browser storage (key `lvz.concert.me.v1`, never sent anywhere new) and fills them in next time on the member forms and the shared guest form; personal and host invitation links are not prefilled from it. Every field stays editable for someone registering or inviting on another person's behalf, and Clear my details forgets them. An optional recipient email enables automatic delivery. A new batch shows only its own invitations. Without an address the sender can share the personal link.
- Guests can register from the shared invitation. Ask for Full Name, Email, Who invited you? and Party size. Show extra attendees’ names together on the same form. Each attendee receives a distinct QR. The guest and linked host receive every QR in their receipts. The lead ticket opens the party wallet. Swipe or tap a number to change attendees. Save image and Save all share labeled PNG images. Options includes receipt resend, image saving and calendar links. Reopening a confirmed personal invitation goes straight to its ticket. Separate invitations can use the same receipt email and still have independent party tickets. The host’s creation receipt opens their invitation statuses with share actions for pending guests. Tickets and status links can be re-emailed to the original address. Keep email, QR and on-screen ticket branding recognizable at check-in. Event mail uses the events@lvz.app identity when the dedicated transport is configured.
- Door staff use the existing scanner or manual check-in. A repeat scan reports the earlier check-in. In Guest list, Attendance spreadsheet opens the private Google Sheet configured for the active event. The scanner records attendance immediately in LV Zion. The Google receiver needs its owner-authorized Apps Script web app URL before live delivery can start. The event-driven receiver rewrites two tabs after registration, invitation and attendance changes: Attendance (each attendee, member or guest, party, inviter, group leader, registration and check-in times) and Invitations (each personal invitation, its delivery, registration and check-in status), in Pacific time. See the [Google Sheet connection guide](google-sheets/README.md). The server setting LVZ_CONCERT_ATTENDANCE_SHEET binds the event UUID and spreadsheet ID, separated by a slash. Use fictional tickets on a local stack for acceptance tests.

## Implementation and operating notes

The production cutoff is active. New ticket and invitation registrations close at midnight after the event in Las Vegas. Existing registration receipts are preserved. The cutoff also applies to staff walk-ins and holds automatic registration receipts for elapsed events. Existing tickets, organizer history, surveys and explicit ticket recovery stay available under their existing rules. The ended invitation offers **Tickets & help**. Use the original registration email to request copies. Open the personal link in the thank-you email to answer the survey or update an earlier response.

After creating invitations, members can tap **Share invitation link** or **Copy link** for each guest. The member’s confirmation email also includes the guest’s personal RSVP link. **View my invitation statuses** opens the share actions directly alongside pending invitations. If an email is missing, **Tickets & help** can email the tickets or a fresh invitation status link.

To help a member register, choose **I am a member → I am registering another member** and enter the member’s full name and group leader. Save or share the QR shown on screen before selecting **Register another member**. The tracker lists each attendee as a registered Member. At the door, staff can scan the QR or find the attendee by name.

| Area | Start here |
| --- | --- |
| Shared, host and named invitation entry | `app/concert/rsvp/`, `app/concert/i/`, `app/concert/invitation/`, `components/concert/rsvp-page.tsx` |
| Landing, film and countdown | `motion-invitation.tsx`, `motion-invitation.css`, `promo.tsx` and `film-palette.ts` in `components/concert/` |
| Register button, registration window, motion and help | `concert-dialog.tsx`, `registration.tsx`, `form-layout.tsx`, `answer-motion.ts`, `festival-sky.ts`, `register-attention.css` and the festival styles in `components/concert/` |
| Validation, tickets, email and attendance | `lib/concert/`, `app/api/concert/`, `app/modules/concert/` and `app/concert/ticket/` |
| Hosted schema history | [Migration ledger](../HOSTED-MIGRATION-LEDGER.json) |

The approved 66-second **Film 10, Nine Colours, Revision 3** and its extracted poster are private media. The public playback route issues 15-minute signed URLs for those two assets. Keep both binaries, signed URLs, private Drive links, service credentials, attendee records and live ticket tokens outside Git. The supplied event artwork is a separate public asset. Preserve ticket signing keys so issued tickets continue to scan.

### Ticket operations

An open event can enforce a seat limit. The server checks capacity and registration status before issuing tickets. Managers use the guest list for manual check-in, undo, ticket recovery and attendance export. Public ticket links expose the ticket needed for the door. Inviter information and staff-only details belong in the authorized management view. See the [original November 12 operations record](https://github.com/lovelaceaml-hub/lvzion-official/blob/d1aca29/docs/concert/README.md) for the launch history.

## Release history

Detailed release checks for each step are in Git history (`docs/concert/VERIFICATION.md` before December 2026).

- 2026-11-12: first release, member RSVP, QR tickets, personal invitation links, door scanner (deployment `dpl_4kDkqdkxAN5sxMc29eg4HYMu7b4V`); program added (`dpl_3JbMGy63YUKfwSsK3zKBwEqcgFtB`).
- 2026-11-20: individual admission tickets, one QR per attendee (`dpl_DVTAnFJ13DWRPPWteARR4p8oD5tL`).
- November: festival, then celestial registration redesign (`dpl_G2GnCMuDSwsizqG1q6G35eeAXsRr`), hopping Register and full-screen motion (`dpl_AwrcaQJzMznqy2AbfSE7eUdGrdCN`), page-specific scenes (`dpl_AuooTFSa66S2cjB8AUgEUJmZ37Xp`), the original leaf sweep with four expressions and gold sparkle (`dpl_7jymMSmvLs8Ms5JV9NSci1ChZscS`), phone keyboard stability (#94), one-minute Register and new member fields (#95, `dpl_8rk1LC4LVvsS8QvGirBVUXJeE3hG`), bottom anchor (#96).
- 2026-11-29: attendance sheet sync (#97, `dpl_3xDDQpkNtgrGT6FjrHRXKERrDTgg`), outreach messages and the survey; thank-you to everyone who attended.
- 2026-11-30: lobby check-in stations; failed outreach sends retry on the next daily run.
- 2026-12-03 to 05: Friday second nudge (#113), "I am registering another member" (#114), easier invitation sharing (#115 to #118, #120), original host confirmation email restored (#119), simpler QR check-in.

Still never checked on a physical phone: the keyboard behavior on iPhone and Android, VoiceOver, and the door camera. Use disposable registrations and a test mailbox for any submission, receipt or scan check, and keep live smoke checks read-only.

### Repeat the focused checks

From the repository root, use Node 24 and the committed lockfile. Install the Playwright Chromium build if it is missing. The browser spec starts its own loopback server and uses fictional attendees.

```sh
npm ci --ignore-scripts
npm run build
node --experimental-strip-types --test tests/concert/concert.test.ts
npm run test:browser -- tests/browser/concert-registration.spec.ts tests/browser/concert.spec.ts --workers=2
```

The attendance sheet receiver is the standalone Apps Script project "LV Zion Concert Attendance Sheet Receiver" under the sheet owner's account, deployed as a web app (execute as owner, access Anyone), and its `/exec` URL is stored as `LVZ_CONCERT_SHEET_WEBHOOK`. Each sync stamps cell F2 on every tab. [Google Sheet setup](google-sheets/README.md)

## Scheduled guest messages and the experience survey

This section describes migration `20261225090000_mass_email_finishes` and the build that goes with it; [HANDOFF](../HANDOFF.md) says whether they are live.

A Vercel Cron job (`vercel.json`, 17:00 UTC, 9 AM Pacific) starts each message by calling `/api/concert/outreach` with `CRON_SECRET`. While someone is still waiting, the database calls it again every 5 minutes (`lvz-concert-outreach`) until the list is finished. Messages go out from 9 AM to 8 PM, once per inbox. The database decides the days (`app_private.concert_outreach_window`):

| Message | Days | Goes to |
| --- | --- | --- |
| Inviter nudge | 4 and 3 days before | Each member with personal invitations that have not registered, listing each guest’s invitation link |
| Second nudge | 2 days before only, no catch-up (Anthony, 2026-12-03) | The same inviters, listing only guests who still have not registered (a guest who registered another way, matched by name or email, is left out) |
| Reminder | The day before until the concert starts. A list over 120 inboxes starts earlier, up to 6 days before, so everyone gets it in time | Every registration inbox, with a ticket link for each person |
| Thank-you and survey | Day after, for up to a week | Everyone whose party checked in, members and guests (Anthony, 2026-11-29) |

**How many a day.** The mail plan (Resend free) allows [100 emails a UTC day and 3,000 a month](https://resend.com/docs/knowledge-base/account-quotas-and-limits) for everything the app sends. In practice it warns at 100 and refuses everything, sign-in links included, at 200 (its notice of December 7, 2026). The day turns at 4 PM Pacific in winter and 5 PM in summer. The app counts every email it sends (`app_private.mail_days`), and mass email stops once the day's total reaches 80, or the month's reaches 2,700. The numbers are one row, `app_private.mail_limits`; change it when the plan changes. Anything else that sends from the same Resend account is not counted.

**Never twice.** One row per inbox and message, claimed before sending. A send that never got an answer is held and not repeated, and each email carries a key that makes the provider drop a second copy within 24 hours. A refusal is tried again after an hour, at most three times. A quota refusal puts the person back in line until the next day. After three refusals in a row, or a send without an answer, sending rests for an hour. Each run signs in to the mail service first, so an outage claims nobody.

**Waiting people stay current.** Before they are sent, waiting rows follow ticket changes, and someone who no longer needs the message is marked `cancelled`. New people join until 11 AM. A reminder says “today”, “tomorrow” or “this Sunday”.

**When time runs out.** A day after its window, a row still waiting becomes `closed`. It is kept and can never be sent, also if the concert date is changed later. This is where the 100 reminders of December 2026 end.

**Where to see it.** Concert managers: **Guest list › Emails** shows sent, waiting, not sent and not confirmed for each message. The owner's Studio job result says partial while anyone is waiting.

The survey at `/concert/feedback/<token>` asks for a 1 to 5 rating, what touched them most, an optional comment and whether they want to hear about future events. Answers appear on the sheet’s Feedback tab; the email column is filled only for people who said yes. Message rows live in `app_private.concert_outreach` and answers in `app_private.concert_feedback`.
