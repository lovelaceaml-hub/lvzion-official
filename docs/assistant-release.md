# Little Assistant: release steps for Anthony

Little Assistant is the chat helper across lvz.app ("Always here to lend a little help."). The server and its screens shipped with PR #125 on December 11, 2026, switched off. Check the [production handoff](HANDOFF.md) and [migration ledger](HOSTED-MIGRATION-LEDGER.json) for current rollout state.

Before the Worship Duty switch, have an independent reviewer sign off on Little's privacy and activation using fictional data. Give the reviewer the release commit, the enabled areas and their approved field lists, and evidence for confirmation, retry behavior, and chat retention. Keep the assistant disabled until the review passes and the hosted steps are approved.

## Current production

Little Assistant is enabled for all signed-in LVZ members at Anthony’s direction. Production uses `LVZ_ASSISTANT_ACCESS_MODE=full`. The member’s module permissions and Yes/No confirmation apply to actions. The pilot runbook below records the earlier rollout and can be used for a deliberate rollback.

## Initial pilot: rehearsal and activation

- Rehearse with the fictional loopback setup, a disposable database, and a fake OpenAI adapter. Use fictional members, duties, bookings, and chats throughout the rehearsal. A protected Vercel Preview must not use production Supabase. Do not create a paid preview database or attach the production database to Preview.
- The default access mode is `pilot`: set `LVZ_ASSISTANT_PILOT_MEMBER_ID` to one approved LVZ **membership ID**, not the Auth user's ID. Missing or invalid configuration and all other memberships are denied. Never commit the member ID or key. Setting `LVZ_ASSISTANT_ACCESS_MODE=full` is a separate rollout, not a test.
- The pilot’s app reads cover the approved member’s published duties and Study Room availability. The member can also submit an image or file for isolated analysis. No module writes or confirmed proposals. The server writes the answer from verified reads. The duty catalog and earlier chat turns stay out of OpenAI requests. The submitted prompt and the resulting response still use the app’s chat records; do not enter names, numbers, or private details in a rehearsal.
- Keep the Production flag off while rehearsing. Use an isolated database or provider-only fictional fixtures for the first real model smoke test. A real OpenAI smoke call requires separate approval. The Vercel production project key was verified with a fictional tool result, PNG, TXT and PDF without a database connection. A synthetic prompt against a real account can still send that account's projected duty schedule. Never add live credentials to Git or chat.
- Get separate review and approval for the exact hosted migration and deployment before activating any hosted pilot.
- The membership allowlist gates Little's HTTP routes. The existing authenticated database functions still allow members to begin and read their own chats within the database ownership rules. Confirm whether the hosted approval covers HTTP-only gating before applying the pending migrations. A database-wide one-member pilot needs a separate database change.
- For Rooms, verify the same results when opening Little from Rooms and asking it to check another date. Rehearse booking pause, missing switch guards, dates before opening, the advance window, the start grace boundary, and unavailable rooms. The server calculates ordinary availability and writes the Rooms answer. The model receives only the date and status. It receives no Rooms resource labels, booking rows or member details. Little refers members to Study Rooms to verify the latest times and reserve there.

## Model data

The [area field lists](../lib/assistant/field-lists.ts) cover both the current page and every read requested during a chat. Only listed fields of the expected shape are sent. The authenticated module still decides which records the member may open, and the server keeps the original result for its confirmation checks.

In full mode, Study Rooms sends times, resources, and the member's own reservation references. Room notes and reasons stay in Study Rooms. Worship Duty sends the schedule, eligible planning information, song metadata, and feedback status. Feedback text stays in Worship Duty. Contacts sends a nameless agenda from its dedicated owner-scoped read. Stored email addresses and phone numbers stay in their modules. A member's prompt and recent chat messages are also sent when needed for the conversation.

## Images and files

Use **Attach image or file** in the composer’s plus menu. Little accepts one PNG, JPEG, WebP, PDF, TXT, CSV, DOCX, XLSX or PPTX up to 3 MB per message. Larger photos (up to 30 MB) are resized on the device; HEIC is converted when the browser can decode it. If a HEIC photo cannot be read, use a screenshot or export as JPEG. For a schedule screenshot, ask Little to transcribe or summarize it, then review the result in the app. Use PDF to preserve diagrams and page layout from Office documents.

The attachment goes directly to OpenAI’s Responses API with response storage disabled. The original file and its name stay out of LVZ chat history. The question and answer are kept. In full mode they may be used as context in later questions, including text the answer extracted from the file. Attachment turns have no app tools or save proposals. Upload only material you can share with OpenAI.

## Before you start

- Done: PR #125 is merged into `main` and deployed (December 11, 2026).
- An OpenAI API key for the lvz.app project. Review the provider settings and cost before enabling it. The default model is GPT-6 Luna. The daily allowance is 30 counted questions per member, with up to 3 returned reservations per Las Vegas day under the current migrations.

## 1. Apply the database change

The base migration adds four private tables for chats, messages, proposals, and daily question counts. Two follow-up migrations add the refund cap and bind confirmation to the current question.

1. After approval for the hosted migration step, check the migration ledger and hosted migration history together. If none of the three migrations has been applied, the following read-only check should return 0 rows:
   ```sql
   select relname from pg_class where relname like 'assistant_%';
   ```
2. With Little disabled, apply the reviewed migrations through the project's tracked migration process. Apply `20261211120000_duty_assistant.sql` first, followed immediately by `20261216120000_assistant_release_cap.sql` (PR #131). Apply `20261220120000_assistant_confirm_binding.sql` third. If any step is already recorded, reconcile its objects before continuing. Stop on an unexpected ledger or schema result.
3. Read back. Expect 4 tables, all `t`, and the cap column (`select column_name from information_schema.columns where table_schema='app_private' and table_name='assistant_daily_usage' and column_name='released';` returns one row):
   ```sql
   select relname, relrowsecurity from pg_class where relname like 'assistant_%' and relkind='r' order by 1;
   ```
4. Contacts is outside the pilot. Before a full release, verify the recorded Contacts scope and receipt migrations against the hosted ledger and check the agenda, command and receipt functions. Never replay recorded migrations.
5. Record each applied migration in `docs/HOSTED-MIGRATION-LEDGER.json` (move them from `unapplied_repository_migrations` into `entries` with the hosted version and date).

## 2. Add the settings in Vercel (project `lvzion-official`, Production)

| Name | Value | Notes |
|---|---|---|
| `OPENAI_API_KEY` | existing project secret | Verify that it is configured without reading or printing it. |
| `LVZ_ASSISTANT_ACCESS_MODE` | `full` | Production uses full membership access. Use `pilot` for a deliberately limited deployment. |
| `LVZ_ASSISTANT_PILOT_MEMBER_ID` | approved membership UUID | Used only in pilot mode. |
| `LVZ_ASSISTANT_ENABLED` | `true` | Follow Anthony’s requested audience. Changes take effect on deployment. |
| `LVZ_ASSISTANT_MODEL` | leave empty | Optional. The default is `gpt-6-luna`. |

Verify the existing trusted server configuration (`SUPABASE_SECRET_KEY` and `LVZ_RATE_LIMIT_SECRET`) is present on the deployment. Little uses it for its own proposal records. Reads and module commands use the signed-in member's session.

Worship Duty still follows its own switch (`LVZ_WORSHIP_DUTY_ENABLED`); Contacts follows its module status in the app. Little Assistant only offers the apps that are switched on.

## 3. Deploy

Deploy the merged `main` to production in the usual way (automatic deploys stay off). Keep the current deployment as the rollback.

## 4. Pilot rehearsal and smoke test

Run these steps against an isolated fictional database with the fake adapter first. Use your isolated deployment address in place of the production address throughout this rehearsal.

1. With Little disabled, `GET /api/assistant/chats` returns 503 with code `disabled`. In the isolated rehearsal with the pilot enabled, verify that a signed-out request returns 401 and an unlisted member receives 503 with code `disabled`. Neither should reach the model.
2. Signed in with the approved pilot membership, open Little Assistant. The welcome screen shows "What can I help with?".
3. Ask "When am I serving?". You get an answer, and the count of questions left drops by 1. The daily allowance counts questions, while a question can use several provider turns.
4. In the pilot, ask for a change and verify it explains the limit with no proposal. Only after a separately approved full-mode release, ask for a small change you are allowed to make, for example "Mark me unavailable next Tuesday". A Yes/No card appears. Tap **No**: "Okay, I did not save it." and nothing changes in the app.
5. Full mode only: Ask again and tap **Yes**: "Done: …". Check the change in the app, then undo it there.
6. Open the history. Today's chat is under recent.
7. In full mode only, use a fictional ordinary member to request a change only a leader can make. Expect no Yes/No card.

## Contacts in full mode

Little can count the nameless agenda and propose a new contact. Make changes to existing contacts, notes and follow-ups in Contacts. The new contact card shows the name, any optional details, and the preferred contact method before Yes.

A phone number, note, or other detail typed into chat can be saved in the member's chat history and included in later model requests for that chat. The three-day recent window moves older chats into the archive. Chats remain readable in the archive until removed under the app’s data retention process. Use Contacts for information that should stay within the contact record.

A repeated confirmation can check for a matching Contacts receipt if the original response was interrupted. Check the affected app if Little cannot verify the result.

## Turning it off

Restore the verified previous deployment if needed. Set `LVZ_ASSISTANT_ENABLED=false` in Vercel and deploy with the disabled setting. Check disabled responses and the ability to use Study Rooms and Worship Duty directly. Keep the chat tables and migration history. Only restore a deployment with Little disabled or a deployment compatible with the current schema. Use the module's own workflow and approvals to correct any confirmed change.

## Earlier checks before the pilot

- Unit and database tests with fictional data:
  - permissions for every app area (outsider, member, and a role that is not allowed)
  - Yes/No: nothing runs before Yes, and No runs nothing
  - the 30-a-day limit and its reset at midnight Los Angeles time
  - the 3-day recent list and the archive
- The migration applied cleanly to a fresh PostgreSQL 16 database after every earlier repository migration.
- Typecheck and production build.
- The earlier full suite passed 590 unit tests and 218 browser checks. Those results predate the pilot.
## December 18 activation readback

The three migrations and confirmation binding grants are recorded in the [hosted ledger](HOSTED-MIGRATION-LEDGER.json). The production owner pilot passed the independent privacy and activation review. Live GPT-6 Luna used the configured project key with fictional tool, PNG, TXT and PDF inputs. The owner’s signed-in TXT upload returned the expected verification phrase on lvz.app. The pilot remained read-only for member apps.

