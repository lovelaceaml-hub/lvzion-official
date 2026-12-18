# Little Assistant API

**Little Assistant** ("Always here to lend a little help."; personal name **Little**; formerly "Duty Assistant") is the chat helper for **all of lvz.app**: it can read and propose changes in every app area the signed-in member can use under their existing role. This page is the contract between the server (`app/api/assistant/...`) and the chat interface. Keep it backward compatible: add fields, never rename or remove them.

All four routes:

- need a signed-in member (the existing lvz.app session cookie); otherwise `401`.
- are off unless Little Assistant is configured (`LVZ_ASSISTANT_ENABLED=true` plus an `OPENAI_API_KEY` server secret; the model is `LVZ_ASSISTANT_MODEL`, default `gpt-6-luna`); otherwise `503` with `code: "disabled"`.
- answer JSON with `Cache-Control: private, no-store`.
- `POST` bodies must be same-origin `application/json`, at most 8 KB.

Every error has the same shape:

```json
{ "error": "Plain sentence for the member.", "code": "limit" }
```

| Status | code | Meaning |
|---|---|---|
| 400 | `invalid` | Bad or missing field. |
| 401 | `session` | Not signed in. |
| 403 | `access` | The member may not do this (also: another member's chat or proposal). |
| 404 | `missing` | Chat or proposal not found (or not theirs; the server never says which). |
| 409 | `stale` | The proposal was already answered, expired, or the schedule changed since it was made. |
| 429 | `limit` | Today's 30 questions are used. Body also has `remaining: 0`. |
| 503 | `disabled` / `unavailable` | Little Assistant is off, or the AI or database is unavailable. Nothing was saved. |

## App areas

Little Assistant reads each area with that module's own database function, as the signed-in member, so it sees only what the member's own screens show. It proposes changes as that module's own command, checked by the module's own parser. On Yes, the member's own session runs that command, so the module's permission checks decide again.

| area | Reads | Can propose |
|---|---|---|
| `apps` | Apps home and notices | (read only) |
| `members` | Own profile, directory, departments, groups, units, managed members | Members app commands (e.g. own contact details; leader actions where their role allows) |
| `worship-duty` | Services, duties, requests, days off | Request a change, withdraw, availability; leaders: assign or clear |
| `study-rooms` | One day's rooms and bookings | Reserve, cancel and the other booking actions |
| `group-goals` | Goals and progress | Log progress, goals |
| `group-hub` | Students, care, calendar, talk | Our Group hub commands |
| `gospel-planning` | The week's plan, sessions, updates | Gospel Planning commands |
| `guidance-teachers` | One date's services and positions | Guidance Teachers commands |
| `morning-prayer` | The next two weeks of prayer meetings | Work Mission Prayer commands |
| `contacts` | Own private contacts and agenda | Contacts commands |
| `concert` | Own event invitations and tickets | (read only) |
| `display` | Church Display screens and playlists | (read only) |
| `talk` | Your Talk spaces with what is new, and one space's new messages (or the last 30) in plain text, for summaries | (read only: Little never posts or marks read) |

An area whose module is switched off for the deployment (Worship Duty: `LVZ_WORSHIP_DUTY_ENABLED`; Contacts: its release switch) is not offered.

## Daily limit

Each member may ask **30 questions per day**. The day is the church's day: it resets at midnight **America/Los_Angeles**. Only `POST /api/assistant/ask` uses a question (a refused question does not). Confirming, listing and opening chats are free. `remaining` is the number left today after the call.

## POST /api/assistant/ask

```json
{ "chatId": "optional uuid", "message": "Can I be taken off usher on Saturday?", "page": "/modules/worship-duty" }
```

- `message`: 1 to 500 characters.
- `chatId`: omit to start a new chat. An archived chat may be continued; it becomes recent again.
- `page` (optional): the route the member is on, starting with `/`, at most 200 characters (for example `/modules/study-rooms`). Little Assistant reads that screen's area first so answers can refer to it. It never grants access; an unknown route is simply ignored.

Response `200`:

```json
{
  "chatId": "6f1c...",
  "reply": "I will ask your leader to find someone else for Usher Door at the Morning service on Sat, Dec 19.\n\nDo you want to confirm this action?",
  "proposal": {
    "id": "a1b2...",
    "summary": "Ask your leader to replace you as Usher Door, Sat Dec 19 Morning",
    "changes": [
      { "kind": "request", "area": "worship-duty", "label": "Request a change: Usher Door, Sat Dec 19, Morning", "serviceId": "...", "dutyId": "usher_door" }
    ]
  },
  "remaining": 27
}
```

`proposal` is present only when Little Assistant wants to save something. **Nothing is saved yet.** Show Yes and No buttons and call `/confirm`. A new question in the same chat cancels any earlier unanswered proposal in that chat.

Every change has `area` (from the table above), `kind` and a human `label`. Outside Worship Duty, `kind` is `"change"` and the label says what will happen. Worship Duty changes use these kinds:

| kind | What Yes does | Who may |
|---|---|---|
| `request` | Asks the department leader to replace the member on one of their own duties. | The member on that duty. |
| `withdraw` | Withdraws the member's own pending change request. | That member. |
| `availability` | Marks a day unavailable (`unavailable: true`) or available again. Fields: `day` (YYYY-MM-DD), `unavailable`. | The member, for themself. |
| `assign` | Puts a member on a duty, or clears it (`memberId: null`). Fields: `serviceId`, `dutyId`, `memberId`. | A leader of that duty's department. |

Show `summary` and the labels; ignore fields you do not use. At most one proposal per question.

## POST /api/assistant/confirm

```json
{ "proposalId": "a1b2...", "answer": "yes" }
```

- `answer: "yes"` saves the change through the same rules that module's own screens use (its database checks the member's permission again at save time).
- `answer: "no"` discards it; nothing is written.

Response `200`:

```json
{ "reply": "Sent. Your leader will see the request in Manage.", "saved": true, "remaining": 27 }
```

`reply` is ready to show under the Yes/No card. For a Worship Duty change request it is "Sent. Your leader will see the request in Manage." (Yes) or "Okay, I did not send it." (No). For other changes it is "Done: <summary>." or "Okay, I did not save it.".

`saved` is `false` for No, and also when the save was refused (for example the schedule changed); `reply` then says why. A proposal can be answered once; a second answer returns `409`. Proposals expire after 24 hours.

## GET /api/assistant/chats

```json
{
  "recent":   [{ "id": "...", "title": "Usher on Saturday", "updatedAt": "2026-12-11T18:02:11.000Z" }],
  "archived": [{ "id": "...", "title": "Song ideas", "updatedAt": "2026-12-02T03:10:00.000Z" }],
  "remaining": 27,
  "topics": [
    { "kind": "reminder", "title": "Change request waiting", "flag": "Needs you", "detail": "A member asked off Usher Door, Sat, Dec 12.", "ask": "Show the change request for Usher Door on Sat, Dec 12." },
    { "kind": "reminder", "title": "You serve Saturday", "flag": "", "detail": "Usher Door, 9:00 AM morning service.", "ask": "Tell me about my Usher Door duty on Sat, Dec 12." }
  ]
}
```

- `recent`: chats with activity in the last 3 days, newest first.
- `topics` (for the panel that opens from the sheep): up to 5 items, each with a `kind` (see Naming), from the member's own Worship Duty view: change requests waiting for their decision (`flag: "Needs you"`), their own waiting requests and their next duties. `flag` is empty when there is nothing to flag. Tapping one can send `ask` as the next question. Empty when Worship Duty is off or the member has no access. No names are included.
- `archived`: older chats, newest first (up to 100). They are kept, not deleted, and can be opened and continued.

## GET /api/assistant/chats/[id]

```json
{
  "id": "...",
  "title": "Usher on Saturday",
  "archived": false,
  "messages": [
    { "role": "member", "text": "Can I be taken off usher on Saturday?", "at": "2026-12-11T18:02:09.000Z" },
    { "role": "assistant", "text": "I will ask your leader ...", "at": "2026-12-11T18:02:11.000Z",
      "proposal": { "id": "...", "summary": "...", "changes": [], "status": "pending" } }
  ]
}
```

- `role`: `"member"` or `"assistant"`.
- `proposal.status`: `pending`, `running` (Yes given, save in progress), `accepted`, `declined`, `expired` or `failed`. Show Yes/No only for `pending`.
- Up to the last 200 messages, oldest first.

## Naming

Server-written text (replies, errors) calls it **Little Assistant**, or **Little** in friendly copy. Route paths and response shapes keep the `assistant` name.

Items the server offers on its own (today: `topics`) carry a `kind` so the interface shows the right label:

| kind | Label |
|---|---|
| `reminder` | A little reminder |
| `insight` | A little insight |
| `update` | A little update |

Waiting decisions and coming duties are `reminder`; the member's own waiting request is `update`. `insight` is reserved for proactive suggestions. While a question is being answered the interface shows "Little is on it!"; the server sends no separate status text.

## Attachment requests

`POST /api/assistant/ask` accepts one optional `attachment` object with `name` and base64 `data`. The decoded file may be up to 2 MB. The server validates the bytes against the filename extension and sends a generic filename to OpenAI. Accepted types are PNG, JPEG, WebP, PDF, TXT, CSV, DOCX, XLSX and PPTX. A file-only UI submission sends a default prompt. The same question allowance applies.

Little analyzes the supplied file and prompt without module tools, earlier messages, or save proposals on that turn. LVZ keeps the text question and reply. In full mode those may become context in later turns. Raw attachment bytes and the filename stay out of chat history.

## Privacy and permissions

- Little Assistant sees only what the member's own screens show, read through each module's own functions as that member. Other members' names stay hidden where the app hides them.
- Some fields never reach Little at all, even though the member's own screen shows them. An area lists them in `neverRead` (`lib/assistant/areas.ts`), and `lib/assistant/redact.ts` removes them from every read before the model sees it ("care.details" for a key under the top-level `care` list, "**.note" for that key at any depth). Today: Group care items (title and details), student notes, personal log notes and overseer request text; Preaching availability, free or busy hints, day-of answers, change and reject reasons, report notes and counts, place suggestion notes and decline reasons, and favorite places and regions. A module that keeps something from the assistant adds its fields to its area's list and a test, as `tests/assistant/assistant-redact.test.ts` does. Little can still add a new note through the module's command; it just never reads one back. Because a save replaces the whole record, Little may not propose an edit that would overwrite something it never saw (an existing log entry, student or care item, Preaching availability, a report correction): the area's `blind` check refuses it, at proposal and again on Yes, and Little sends the member to the app.
- Chats, messages, proposals and usage rows are private to their member (row-level security), and readable only through these routes.
- Saving always goes through the module's own command function as the signed-in member, so the database refuses anything the member could not do by hand. A stored proposal is re-checked by the module's parser before it runs.
