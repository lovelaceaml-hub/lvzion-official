# Talk moderation API

The [December 18 release](../HANDOFF.md#release-history) applied the Talk reporting RPCs and enabled `LVZ_TALK_MODERATION_ENABLED=true` in production. The existing Talk conversation, file and Seen by APIs use their own permissions.

| Request | Input | Response |
|---|---|---|
| `POST /api/talk/reports` | `messageId`, `reason` | `id` |
| `GET /api/talk/reports/count` | None | `openCount` |
| `GET /api/talk/reports` | None | `openCount`, `cases` |
| `GET /api/talk/reports/<id>` | Case ID | Case metadata and `reporter`. Open cases also include `text`, `reason`, and `canRemove`. |
| `POST /api/talk/reports/<id>` | Case ID, `outcome` (`dismissed` or `removed`), `confirmed: true` | `id`, `outcome` |

Case metadata contains `id`, `createdAt`, `closedAt`, and `outcome`. The last two fields are null while the case is open. Cleanup can return `expired` for a closed case. Members cannot submit `expired` as a resolution. Reporter identity contains `id` and `name`. The count contains only the current reviewer's open cases, and can be used for a generic Needs you count. Each request uses the current member session and delegates authorization to the case-scoped RPC. Resolving sends `p_confirm: true`. On retry, the database owns report and resolution deduplication.

The reported author is excluded from review and resolution even when they are the owner. The owner can act on exactly the reported post through the case. Ordinary room and file access use their existing rules. Closed records retain their outcome, dates and reporter identity for 90 days under the reporting migration's retention rules.

Turn off `LVZ_TALK_MODERATION_ENABLED` to close the API. Preserve the case history and retention checks during rollback.
