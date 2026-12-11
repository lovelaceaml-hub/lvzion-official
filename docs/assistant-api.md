# Duty Assistant API

The Duty Assistant is the chat helper inside Worship Duty. This page is the contract between the server (`app/api/assistant/...`) and the chat interface. Keep it backward compatible: add fields, never rename or remove them.

All four routes:

- need a signed-in member (the existing lvz.app session cookie); otherwise `401`.
- are off unless Worship Duty is active (`LVZ_WORSHIP_DUTY_ENABLED`, same rule as `/api/worship-duty`) **and** the assistant is configured (`LVZ_ASSISTANT_ENABLED=true` plus an `ANTHROPIC_API_KEY` server secret; the model is `LVZ_ASSISTANT_MODEL`, default `claude-haiku-5-5`); otherwise `503` with `code: "disabled"`.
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
| 503 | `disabled` / `unavailable` | Assistant off, or the AI or database is unavailable. Nothing was saved. |

## Daily limit

Each member may ask **30 questions per day**. The day is the church's day: it resets at midnight **America/Los_Angeles**. Only `POST /api/assistant/ask` uses a question (a refused question does not). Confirming, listing and opening chats are free. `remaining` is the number left today after the call.

## POST /api/assistant/ask

```json
{ "chatId": "optional uuid", "message": "Can I be taken off usher on Saturday?" }
```

- `message`: 1 to 500 characters.
- `chatId`: omit to start a new chat. An archived chat may be continued; it becomes recent again.

Response `200`:

```json
{
  "chatId": "6f1c...",
  "reply": "I will ask your leader to find someone else for Usher Door at the Morning service on Sat, Dec 19.\n\nDo you want to confirm this action?",
  "proposal": {
    "id": "a1b2...",
    "summary": "Ask your leader to replace you as Usher Door, Sat Dec 19 Morning",
    "changes": [
      { "kind": "request", "label": "Request a change: Usher Door, Sat Dec 19, Morning", "serviceId": "...", "dutyId": "usher_door" }
    ]
  },
  "remaining": 27
}
```

`proposal` is present only when the assistant wants to save something. **Nothing is saved yet.** Show Yes and No buttons and call `/confirm`. A new question in the same chat cancels any earlier unanswered proposal in that chat.

`changes[].kind` is one of:

| kind | What Yes does | Who may |
|---|---|---|
| `request` | Asks the department leader to replace the member on one of their own duties. | The member on that duty. |
| `withdraw` | Withdraws the member's own pending change request. | That member. |
| `availability` | Marks a day unavailable (`unavailable: true`) or available again. Fields: `day` (YYYY-MM-DD), `unavailable`. | The member, for themself. |
| `assign` | Puts a member on a duty, or clears it (`memberId: null`). Fields: `serviceId`, `dutyId`, `memberId`, `memberName`. | A leader of that duty's department. |

Every change also has a human `label`. Show `summary` and the labels; ignore fields you do not use.

## POST /api/assistant/confirm

```json
{ "proposalId": "a1b2...", "answer": "yes" }
```

- `answer: "yes"` saves the change through the same Worship Duty rules the app uses (the database checks the member's permission again at save time). 
- `answer: "no"` discards it; nothing is written.

Response `200`:

```json
{ "reply": "Done. Your leader has your request.", "saved": true, "remaining": 27 }
```

`saved` is `false` for No, and also when the save was refused (for example the schedule changed); `reply` then says why. A proposal can be answered once; a second answer returns `409`. Proposals expire after 24 hours.

## GET /api/assistant/chats

```json
{
  "recent":   [{ "id": "...", "title": "Usher on Saturday", "updatedAt": "2026-12-11T18:02:11.000Z" }],
  "archived": [{ "id": "...", "title": "Song ideas", "updatedAt": "2026-12-02T03:10:00.000Z" }],
  "remaining": 27
}
```

- `recent`: chats with activity in the last 3 days, newest first.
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
- `proposal.status`: `pending`, `accepted`, `declined`, `expired` or `failed`. Show Yes/No only for `pending`.
- Up to the last 200 messages, oldest first.

## Privacy and permissions

- The assistant sees only what the member's own Worship Duty view shows (the same `worship_workspace_v2` the app uses). Other members' names stay hidden where the app hides them.
- Chats, messages, proposals and usage rows are private to their member (row-level security), and readable only through these routes.
- Saving always goes through `worship_command` as the signed-in member, so the database refuses anything the member could not do by hand.
