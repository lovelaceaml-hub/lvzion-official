# Little Assistant: switches, data and turning it off

Little Assistant is the chat helper across lvz.app ("Always here to lend a little help."). It has been on for every signed-in member since December 18, 2026, at Anthony's direction. The member's own app permissions apply, and every save waits for their Yes. API: [assistant-api.md](assistant-api.md).

All assistant migrations are applied and recorded in the [ledger](HOSTED-MIGRATION-LEDGER.json). An owner pilot with live fictional checks and an independent privacy review came first. Those steps are in this file's Git history.

## Settings (Vercel, Production)

| Name | Value | Notes |
|---|---|---|
| `OPENAI_API_KEY` | project secret | Check that it is configured without reading or printing it. |
| `LVZ_ASSISTANT_ENABLED` | `true` | Anything else answers "not turned on yet" (503). |
| `LVZ_ASSISTANT_ACCESS_MODE` | `full` | The default is `pilot`, which allows one membership and no saves. |
| `LVZ_ASSISTANT_PILOT_MEMBER_ID` | a membership UUID | Used only in pilot mode. Never commit it. |
| `LVZ_ASSISTANT_MODEL` | empty | Optional. The default is GPT-6 Luna (`gpt-6-luna`). |

Changes take effect on the next deployment. Little also needs `SUPABASE_SECRET_KEY` and `LVZ_RATE_LIMIT_SECRET` for its own proposal records. Reads and saves use the signed-in member's session. The daily allowance is 30 counted questions per member, with up to 3 returned reservations per Las Vegas day. Little offers only the apps that are switched on.

Rehearse changes with fictional members, a disposable database and the fake model adapter. A Vercel preview must not use the production database.

## Model data

The [area field lists](../lib/assistant/field-lists.ts) cover both the current page and every read requested during a chat. Only listed fields of the expected shape are sent. The authenticated module still decides which records the member may open, and the server keeps the original result for its confirmation checks.

In full mode, Study Rooms sends times, resources, and the member's own reservation references. Room notes and reasons stay in Study Rooms. Worship Duty sends the schedule, eligible planning information, song metadata, and feedback status. Feedback text stays in Worship Duty. Contacts sends a nameless agenda from its dedicated owner-scoped read. Stored email addresses and phone numbers stay in their modules. A member's prompt and recent chat messages are also sent when needed for the conversation.

## Images and files

Use **Attach image or file** in the composer’s plus menu. Little accepts one PNG, JPEG, WebP, PDF, TXT, CSV, DOCX, XLSX or PPTX up to 3 MB per message. Larger photos (up to 30 MB) are resized on the device; HEIC is converted when the browser can decode it. If a HEIC photo cannot be read, use a screenshot or export as JPEG. For a schedule screenshot, ask Little to transcribe or summarize it, then review the result in the app. Use PDF to preserve diagrams and page layout from Office documents.

The attachment goes directly to OpenAI’s Responses API with response storage disabled. The original file and its name stay out of LVZ chat history. The question and answer are kept. In full mode they may be used as context in later questions, including text the answer extracted from the file. Attachment turns have no app tools or save proposals. Upload only material you can share with OpenAI.

## Checking a release

1. Signed out, `GET /api/assistant/chats` returns 401.
2. Signed in, ask "When am I serving?". The answer appears and the questions left drop by one.
3. Ask for a small change you may make. Tap **No** and confirm nothing changed.
4. Ask as a member for a change only a leader can make. No Yes or No card appears.

## Contacts in full mode

Little can count the nameless agenda and propose a new contact. Make changes to existing contacts, notes and follow-ups in Contacts. The new contact card shows the name, any optional details, and the preferred contact method before Yes.

A phone number, note, or other detail typed into chat can be saved in the member's chat history and included in later model requests for that chat. The three-day recent window moves older chats into the archive. Chats remain readable in the archive until removed under the app’s data retention process. Use Contacts for information that should stay within the contact record.

A repeated confirmation can check for a matching Contacts receipt if the original response was interrupted. Check the affected app if Little cannot verify the result.

## Turning it off

Restore the verified previous deployment if needed. Set `LVZ_ASSISTANT_ENABLED=false` in Vercel and deploy with the disabled setting. Check disabled responses and the ability to use Study Rooms and Worship Duty directly. Keep the chat tables and migration history. Only restore a deployment with Little disabled or a deployment compatible with the current schema. Use the module's own workflow and approvals to correct any confirmed change.
