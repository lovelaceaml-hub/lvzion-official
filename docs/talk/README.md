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
| tk-d06 Replies | One level (recommended, his v7 answer) | Replies sit under a message in a side sheet; a reply cannot have replies |
| tk-d07 @everyone | Leaders only (recommended) | Members can use @Name and @leaders; only a space's leaders can use @everyone |
| Rules adopted with the recommendations | f13, f14, f20, f22, f28, f29, f48 | Edit for 24 hours; a removed message with replies stays as a "removed" line; you follow a thread you wrote, answered or were named in, with "Stop telling me about this"; leaders can close replies; asking before notifying 10 or more people; @leaders; up to 5 pins per space |

Feature switches he turned on that belong to later slices: forward (tk-f17), a threads inbox (tk-f21), Seen by (tk-f45), Little summarising a space (tk-f57). One to one messages (tk-f23) were switched on in the page but he then answered "No private messages"; that answer wins and they are left out.

## What members see

- **Talk button** in the header on every member page. A small dot means one of your spaces has something new.
- **Talk page** (`/talk`): your spaces, your own group first. New messages show as a bold name and a count.
- **A space** (`/talk/<id>`): newest message at the bottom, one name line for a run of messages from the same person, day dividers, a **New** line where you left off, **Newest** to jump back down, pinned messages at the top. Press and hold a message (or tap its **...** button) to react, copy, edit your own, pin (leaders) or remove (your own; leaders any in their space).
- **Our Group, Talk tab**: the same conversation for the group's board and the unit chats you can read.
- **Replies** (Slice 2): **Reply** in a message's actions opens a side sheet with the message and its replies (one level). Under the message: "3 replies, Last reply today 4:05 PM" and how many are new for you. Replies do not make the whole space unread; they count only for people who follow the thread (who wrote it, replied, were named, or lead the space when @leaders was used), until they open it. @everyone does not make the whole space follow, so an announcement's replies do not reach everyone. When two people share a name, only the one picked from the list is named. **Stop telling me about this** stops that; leaders can **Close replies** (leaders can still answer).
- **@mentions**: type @ for a list of the people who can read the space, plus **@leaders** and (leaders only) **@everyone**. A message that names you is tinted and your name is highlighted. The Talk page shows **@2** beside a space when two things are for you. Asking first before notifying 10 or more people.
- A removed message that has replies stays as "This message was removed." so the replies still make sense. Messages can be edited for 24 hours. Up to 5 pinned messages per space.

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
- **Replies and mentions** (Slice 2): migration `supabase/migrations/20261218200100_talk_replies_mentions.sql`. `talk_messages` gains `parent_id` (one level, never pinned), `replies_closed`, `mention_leaders`, `mention_all`; new tables `talk_mentions`, `talk_thread_reads`, `talk_thread_mutes` (row security on, no browser grants). New read `public.talk_thread(message)`; `talk_space` lists top level messages only, plus removed ones that still have replies, and its first page carries `people` (who can be named). `talk_inbox` and `talk_unread` add `forYou`. `message.post` takes optional `parentId`, `mentions` (up to 20, each must be able to read the space), `mentionLeaders`, `mentionAll` (leaders only); new ops `thread.close`, `thread.mute`, `thread.read`. New refusals: `TALK_CLOSED`, `TALK_MENTION`, `TALK_EDIT_LATE` (24 hours), `TALK_PIN_LIMIT` (5). The nightly clean up removes replies before the message they answer and drops mentions on removed messages. Screens: `components/talk/composer.tsx` (composer with the @ picker), `message.tsx`, `thread.tsx`; route `/api/talk/thread/<id>`.
- **Threads inbox** (tk-f21): migration `supabase/migrations/20261219032000_talk_threads_inbox.sql`, read only. `public.talk_threads()` lists the threads the member follows across the spaces on their Talk page (same following rule as replies; muted threads are left out), newest reply first, at most 50, each with its message (including `replyNew`) and space, plus `newThreads` (how many have new replies). Route `/api/talk/threads`; page `/talk/threads` (`components/talk/threads.tsx`); a **Threads** row at the top of the Talk page shows the count. A row opens `/talk/<space>#thread-<id>`, which opens that thread's replies.
- **Forwarding** (tk-f17; the migration's first line says tk-f22 by mistake, left as is because the file is already reviewed for release): migration `supabase/migrations/20261219031000_talk_forwarding.sql`. New table `talk_forwards` (the card's message, the original it points to, who forwarded it; row security on, no browser grants). New op `message.forward` `{messageId, spaceId, body?}`: the member must be able to read both spaces, the target must be another space, and it counts toward the 200 messages a day. The card is a normal top level message whose `forward` field shows the original as it is now (text, writer, space, time, how many files, `canOpen` only for people who can read the original's space). Nothing is copied: an edit of the original shows on the card, and once the original is removed (by its writer, a leader or the 90 day clean up) the card says "The original message was removed." Files stay with the original. A card with no note of its own forwards the original it points to. A trigger tells the cards' spaces when the original changes. `talk_command` is now a small entry point: it keeps the retry log, tries `talk_command_more` (forwarding, and later slices' commands) and hands everything else to `talk_command_base` (the Slice 2 function, renamed, unchanged); `talk_message_json` likewise wraps `talk_message_json_base` and adds `forward`. Screens: **Forward** in a message's actions, `components/talk/forward.tsx` (pick a space, optional note, a line saying who will see it), the card in `message.tsx`.
- **Seen by** (tk-f45): migration `supabase/migrations/20261219033000_talk_seen_by.sql`. Nothing new is stored: someone has seen a message once their read position in the space (or, for a reply, in its thread; opening a thread also counts for its first message) is at or after it, and only people who can read the space now are counted. `talk_message_json` adds `seenBy` on the reader's own messages only. `public.talk_seen(message)` gives the names and how many could have seen it, to the writer only. A read position that moves on sends a text free `seen` signal (only the time read up to) on the space's topic; only a page showing one of the writer's own messages at or before that time reloads, at most every 3 seconds. Route `/api/talk/seen/<id>`; "Seen by N" under your own messages opens the names (`SeenBy` in `components/talk/message.tsx`). No online dots and no typing marks. His decision tk-d12 a ("None of them") disagrees with the tk-f45 switch; the planner took the switch as the newer word, so this build keeps it to the writer alone. If he means "none", drop the migration's wrapper change and the `SeenBy` line.
- **Saved for later** (suggestion "save for later and reminders", yes): migration `supabase/migrations/20261219050000_talk_saved.sql`. Table `talk_saved` (member, message, saved time, optional reminder; row security on, no browser grants; at most 200 a member). Op `message.save` `{messageId, saved, remindAt?}` (reminder from now to a year ahead, else `TALK_REMIND`). `talk_message_json` adds the reader's own `saved` and `remindAt`. `public.talk_saved_list()` gives the member's list (due reminders first, then upcoming, then newest saved) and a `due` count; removed messages and spaces the member can no longer read drop off. Route `/api/talk/saved`, page `/talk/saved` (`components/talk/saved.tsx`, Done clears a due reminder, Remove unsaves), the sheet `components/talk/save.tsx` (no reminder, in 1 hour, this evening, tomorrow morning, or a time; worked out on the phone's own clock), a **Saved** row with the due count on the Talk page. Reminders show in the app only for now; a phone notification for a due reminder comes with Talk's notices on the shared sender (tk-p06). `talk_command_more` is now a short list of commands: forwarding moved unchanged to `talk_cmd_forward`, saving is `talk_cmd_save`; later slices add a `talk_cmd_*` function and a line.

## Release

**Slice 2 (replies and mentions)** is ready to release: migration `20261218200100_talk_replies_mentions` first, then a deployment that includes its pull request. The new screens need the migration (they read `talk_thread` and the new fields). Read back after applying: `app_private.talk_mentions`, `talk_thread_reads`, `talk_thread_mutes` exist with row security on; `public.talk_thread` executable by `authenticated` only; `talk_messages.parent_id` present; existing messages unchanged. Rollback of the app alone is safe: the Slice 1 screens ignore the new fields.

**Forwarding** (PR 207, merged) is ready to release: migration `20261219031000_talk_forwarding` (after `20261218200100_talk_replies_mentions`), then a deployment that includes it. Read back after applying: `app_private.talk_forwards` exists with row security on; `app_private.talk_command_base`, `talk_command_more` and `talk_message_json_base` exist and are not executable by `authenticated`; `public.talk_command` still works for a signed-in member. Rollback of the app alone is safe: earlier screens ignore the `forward` field and never send `message.forward`.

**Threads inbox** (PR 210, merged) is ready to release: migration `20261219032000_talk_threads_inbox` (after `20261219031000_talk_forwarding`), then a deployment that includes it. Read back after applying: `public.talk_threads()` executable by `authenticated` only, and it returns `{"threads":[],"newThreads":0}` for a member who follows nothing. Rollback of the app alone is safe: earlier screens never call it.

**Seen by** is ready once its pull request merges: migration `20261219033000_talk_seen_by` (after `20261219032000_talk_threads_inbox`), then a deployment that includes it. Read back after applying: `public.talk_seen(uuid)` executable by `authenticated` only; `app_private.talk_seen_ids` not executable by `authenticated`. Rollback of the app alone is safe: earlier screens ignore `seenBy`.

**Saved for later** is ready once its pull request merges: migration `20261219050000_talk_saved` (after `20261219033000_talk_seen_by`), then a deployment that includes it. Read back after applying: `app_private.talk_saved` exists with row security on; `app_private.talk_cmd_forward` and `talk_cmd_save` exist and `authenticated` cannot execute them; `public.talk_saved_list()` executable by `authenticated` only; forwarding still works for a member. Rollback of the app alone is safe: earlier screens ignore `saved` and never send `message.save`.

Slice 1:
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
- **Forwarding:** a member can show a message from one space in another space they can read, so its text can reach people who could not read where it was written (for example from a unit chat to the group board). The sheet says who will see it before sending, the card names the writer and the space it came from, nothing is copied (removing the original clears every card), and files are never forwarded. Members who should not have a message passed on can ask its writer or a leader to remove it.
- **Seen by:** the writer of a message can see who has read up to it in that space (no one else can, and there are no online dots or typing marks). It is worked out from read positions that Talk already keeps for unread counts, so nothing new is recorded about members. This sits against his earlier "no seen marks" decision (tk-d12 a); it is built for the writer only and can be removed without touching any data.
- **Saved for later:** what a member saves, and when they asked to be reminded, is theirs alone; nobody else, leaders included, can see it. It goes with the message (removal or the 90 day clean up) and when the member leaves the space.
- **Younger members:** Talk adds no private messages, so every conversation is in front of a group or unit and its leaders. Whether minors use lvz.app is not verified; if they do, leaders should know that pictures can now be shared in their spaces.
- **Not verified:** member count by group, whether minors have accounts, how members message each other today.

## House rules for members (plan step pl-04)

A short version is in the [member guide](../USER-MANUAL.md#talk).

## Checks

- `node --experimental-strip-types --test tests/talk.test.ts tests/talk-database.test.ts tests/talk-replies-database.test.ts` (contract, emoji, mention text; 101 database assertions on spaces, privacy, carry over, unread, files, live signal and its policy, retention, receipts; 65 more on replies one level deep, following, for you counts, @leaders and @everyone, closing, mute, 24 hour edits, 5 pins, removed messages with replies, the newest 500 replies of a long thread and the 90 day clean up).
- `npx playwright test tests/browser/talk.spec.ts tests/browser/group-goals.spec.ts` (header button, inbox, posting, pin, links, a picture, any emoji, unread New line, edit rules, a member of another group refused; the @ picker, a reply in the side sheet, for you counts, @everyone for a leader, closed replies; Our Group's tab and lost receipt retry).
- Fictional data only. Not yet checked: the hosted migration, a real Realtime connection, a real upload to the bucket, a physical phone.
