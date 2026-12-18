# Replies to Our Group prayers

The pending migration `20261221150000_talk_prayer_replies` adds the backend for one-level text replies. It requires Talk replies and maintenance (`20261218200100`) and the current Care appointment rules (`20261220140100`). The prayer remains in Our Group Care. Its canonical Talk board is derived from the prayer's group on each read and write.

- Read with `talk_prayer_thread(prayer_id, before_reply_id)`. The second argument is optional. The latest 50 replies come first. Use the last reply ID to request an older page. The count covers visible replies in the current audience and time window.
- Write with `talk_prayer_command` and `requestId`, `prayerId`, and `op`. Use `reply.post` with `body`, `reply.edit` with `replyId` and `body`, `reply.remove` with `replyId`, and `thread.close` with `closed`. Request retries return their original result only while the same prayer audience is authorized. Authors can edit within 24 hours. Authors and current board moderators can remove replies. Current board moderators can close a thread.
- Answered prayers keep accepting replies while they remain visible in Care. After the Done window, an authorized reopening restores access to replies still within Talk's 90-day read window. A separate moderator closure follows Talk rules. Changing audience or moving the prayer out of the eligible scope hides the previous thread. If it later becomes group-visible, replies start again without prior audience content.
- Unauthorized calls produce a uniform denial. The backend creates no ordinary Talk messages, attachments, notification payloads, Realtime events, or public projections. Future surfaces must use the same current source and Talk authorization checks.

The existing service-only Talk maintenance call deletes prayer replies older than 90 days, including hidden audiences and removed replies, and retry receipts older than 30 days. This uses the existing maintenance entry point with no additional job.

Before applying to a hosted database, get release approval after interface approval. Verify the grants, both access paths, and the existing maintenance invocation using fictional data in an approved preview. To disable the backend after an apply, revoke both prayer RPC grants from authenticated users and leave the existing retention call in place.
