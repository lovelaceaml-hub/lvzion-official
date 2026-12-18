# Talk

Talk is lvz.app's one conversation layer, borrowed from a study of Slack (December 17, 2026) and built at Anthony's request: "also add "slack" to lvz.app" (December 17, 2026). This guide covers Slice 0 and Slice 1 of the Talk build plan (steps pl-01 to pl-10 on the plan page). Later slices (replies, mentions, phone notifications, module cards, search, polls) are not built yet.

## Anthony's choices that this build follows (read December 18, 2026)

| Decision | His choice | What it means here |
|---|---|---|
| tk-d01 What Talk is | Conversation attached to groups and things | Spaces belong to groups and units; not a general messenger |
| tk-d02 Name | Talk | The header button, the page and Our Group's tab all say Talk |
| tk-d03 Where it lives | A new button in the header | A third round button (speech bubble) beside search and Apps opens `/talk` from any member page, with a dot when something is new |
| tk-d04 Who creates spaces | Nobody, spaces follow the organization | One board per group, one chat per unit, made automatically (new groups and units too) |
| tk-d05 Private messages | None ("No private messages", relayed December 18) | No one to one messages. Not built, not planned in this slice |
| tk-d08 Reactions | Any emoji | Five quick ones (❤️ 🙏 👍 😊 🎉), a picker, and any emoji typed from the phone keyboard |
| tk-d10 Notification text | With the message text | Recorded for Slice 2; Talk sends no phone notifications yet |
| tk-d11 Quiet hours | None by default | Recorded for Slice 2 |
| tk-d13 Live updates | Live while a space is open | Text free signal on a private Realtime topic, refresh on return as the fallback |
| tk-d15 Keep messages | 90 days | Removed nightly; pinned messages stay while pinned |
| tk-d16 Who else reads | Leaders of the space (owner only from a report, which is Slice 2) | Each space says who can read it |
| tk-d18 Pictures | From the start | Pictures and files (PDF, Word, Excel, PowerPoint, text), up to 15 MB each, 6 per message |

Feature switches he turned on that belong to later slices: forward (tk-f17), a threads inbox (tk-f21), Seen by (tk-f45), Little summarising a space (tk-f57). One to one messages (tk-f23) were switched on in the page but he then answered "No private messages"; that answer wins and they are left out.

## What members see

- **Talk button** in the header on every member page. A small dot means one of your spaces has something new.
- **Talk page** (`/talk`): your spaces, your own group first. New messages show as a bold name and a count.
- **A space** (`/talk/<id>`): newest message at the bottom, one name line for a run of messages from the same person, day dividers, a **New** line where you left off, **Newest** to jump back down, pinned messages at the top. Press and hold a message (or tap its **...** button) to react, copy, edit your own, pin (leaders) or remove (your own; leaders any in their space).
- **Our Group, Talk tab**: the same conversation for the group's board and the unit chats you can read.

## Who can read and write

Same circles as Our Group before Talk:

| Space | Read and post | Pin and remove anyone's message |
|---|---|---|
| Group board | Members placed in the group, and its group leader | The group leader |
| Unit chat | The unit's members, its unit leader and the group leader | The unit leader and the group leader |

A unit leader appointed to a unit in another group reads only that unit's chat. Unassigned members see no spaces until a leader places them. Moving out of a unit or group ends access to its space at once, including editing or reacting to your own old messages there.

## How it works

- Migration `supabase/migrations/20261218150000_talk_engine.sql`. Tables in `app_private` with no browser grants: `talk_spaces`, `talk_messages`, `talk_reactions`, `talk_reads`, `talk_files`, `talk_file_trash`, `talk_milestones`, `talk_receipts`, `talk_audit`. Reads: `public.talk_inbox`, `talk_unread`, `talk_space`, `talk_file_open`. Every change: `public.talk_command` (ops `message.post`, `message.edit`, `message.remove`, `message.pin`, `react`, `read`, `file.start`).
- The retry log keeps only a SHA-256 fingerprint of each command, never the text (the lesson of PR 149's Our Group purge). History keeps who did what and when, never text or file names.
- **Our Group moved onto Talk.** The migration carries existing board posts and their Heart and Amen reactions across with the same ids (Heart becomes ❤️, Amen 🙏), then deletes the old board rows so only one copy of the text exists. Goal celebrations post into the group's space. The Our Group workspace still lists pinned announcements for its Overview, now read from Talk; its old `post.*` commands are refused. On December 18, 2026 the hosted database held 0 board posts and 0 board reactions, so nothing real moves.
- **Pictures and files** live in the private `talk-files` bucket under `<space id>/<file id>`. `file.start` checks the space, type, size and a daily limit (60 a day) before the server hands out a one-file upload link. A file joins a message only if it is the sender's own unsent upload in that space. `/api/talk/file/<id>` asks the database first, then redirects to a 5 minute signed link. Removing a message clears its text and queues its stored files for deletion.
- **Live updates.** Saves send `realtime.send({space}, 'changed', 'talk:<space id>', private)`: no text, no names. The policy `talk_members_listen` on `realtime.messages` lets only members who can read the space listen (`public.talk_can_listen`); nobody can send on a Talk topic. The page gets a short lived access token from `/api/talk/live` (the session cookie stays httpOnly) and reloads through the normal access checked read when a signal arrives. Without a live link the page refreshes every minute and on return.
- **Retention.** `/api/talk/maintenance` runs nightly at 10:30 UTC (2:30 AM Pacific) from `vercel.json` with `CRON_SECRET`. It removes ordinary messages older than 90 days, removed messages' leftovers, uploads never sent within a day, retry receipts older than 30 days and history older than 400 days, then deletes the queued stored files and answers with counts only.
- **Unread.** One read position per member per space (`talk_reads`). Opening a space does not mark it read; the page marks it read up to the newest message while it is on screen. Posting marks your own space read. Your own messages never count as new.
- Limits: 2000 characters a message, 200 messages a member a day, 10 reactions a member on one message, 24 different emoji on one message.

## Release

Released December 18, 2026 about 02:58 UTC: migration applied, then deployment `dpl_BnBCdoYVb8aorpcGFUVUaahVuK6Y` (details in [HANDOFF](../HANDOFF.md#production)). Steps 1 and 2 below are done; 3 and 4 are still open.

### Release steps

1. Apply migration `20261218150000_talk_engine` to the hosted database (it does not depend on the pending `20261218010000_our_group_receipt_digest`; either may go first). Read back: 5 spaces per the live groups and units count, `talk-files` bucket private, policy `talk_members_listen` present, `public.talk_command` granted to `authenticated` only. Record it in `docs/HOSTED-MIGRATION-LEDGER.json`.
2. Deploy to production. The Our Group Talk tab needs step 1 first: the new page reads Talk, and the old board commands are refused once the migration runs, so apply and deploy together.
3. Check signed in on a phone: open Talk from the header, post, react, add a picture, open it on a second phone and see it arrive without refreshing.
4. Before a real group uses it: the 300 connection load check of live updates (plan step pl-09) with made up members, and Anthony's approval of the privacy review below.

## Privacy review (plan step pl-03), waiting for Anthony's approval

- **What a phone notification may say:** Anthony chose message text (tk-d10 c). Talk sends no phone notifications in this build. When Slice 2 adds them, the text preview should have an off switch per member, and nothing from a space should appear on a lock screen for a member who is not in it.
- **Who can read each space:** the table above. The owner has no standing access to every space; reading a reported post arrives with reporting in Slice 2.
- **How long messages are kept:** 90 days, pinned messages while pinned. Stored pictures and files go with their message.
- **Younger members:** Talk adds no private messages, so every conversation is in front of a group or unit and its leaders. Whether minors use lvz.app is not verified; if they do, leaders should know that pictures can now be shared in their spaces.
- **Not verified:** member count by group, whether minors have accounts, how members message each other today.

## House rules for members (plan step pl-04)

A short version is in the [member guide](../USER-MANUAL.md#talk).

## Checks

- `node --experimental-strip-types --test tests/talk.test.ts tests/talk-database.test.ts` (contract, emoji, 101 database assertions on the real migrations: spaces, privacy, carry over, unread, files, live signal and its policy, retention, receipts).
- `npx playwright test tests/browser/talk.spec.ts tests/browser/group-goals.spec.ts` (header button, inbox, posting, pin, links, a picture, any emoji, unread New line, edit rules, a member of another group refused; Our Group's tab and lost receipt retry).
- Fictional data only. Not yet checked: the hosted migration, a real Realtime connection, a real upload to the bucket, a physical phone.
