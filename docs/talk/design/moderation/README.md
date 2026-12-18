# Talk moderation design review

Revision 1 is pending design approval. Open [the offline preview](index.html). The first task is to find **Report post** in Message actions, understand who can see your identity, and submit a reason. Switch to **Compare** to see the same fictional conversation and Home fixture before and after. Follow the existing [Talk v2 design](../README.md).

| Review page | What to try |
|---|---|
| Talk and report | Choose a reason or give details for Something else. The sheet names what authorized reviewers see and explains that the post stays visible during review. Try a failed submission, retry with the same draft, or simulate access loss. |
| Home and Needs you | Load the pending case. A current moderator or eligible owner sees a generic Talk reports row and open count. The row carries no reporter, reason, source title, or post text. After resolution the open count disappears. |
| Review case | Open the case as a moderator and as an owner outside the room. Try canceling removal, losing eligibility before confirmation, dismissing, and confirming removal. An author who is also a moderator or owner sees the unavailable state. Try **Simulate manual author deletion** for Removed and **Simulate automatic post expiry** for Expired. Closed details contain the outcome, reporter identity and dates through the 90-day retention period. |

## Case contract for implementation

The offline fixture models the approved field projection. Runtime integration should use the matching authenticated RPCs and server-side rules.

| Surface | Fields |
|---|---|
| Queue case | `id`, `createdAt`, `closedAt`, `outcome`. Use the count of open authorized cases on Needs you. |
| Open case detail | Queue case fields plus `reporter: {id, name}`, `text`, `reason`, `canRemove`. |
| Closed case detail | Queue case fields plus `reporter: {id, name}`. Outcomes shown in the preview are `dismissed`, `removed`, and `expired`. Use `closedAt` for the retention clock. |
| Resolve | `talk_report_resolve(p_report_id, p_outcome, p_confirm default false)`. A `removed` action requires the literal boolean `p_confirm: true` after the user confirms. Dismissal leaves the post visible. Manual author deletion closes an open case as `removed`. Automatic post cleanup closes it as `expired`. |

Authorize report submission against current read access. Check the current reviewer, author exclusion, case state and exact reported post again during resolution. The owner can remove that post through its open case even without room access, and current moderators act within their ordinary scope. The case detail carries neither surrounding conversation nor attachments. It confers access only to that case and the specified resolution. The author remains excluded even when they are an owner or moderator. Closed case projections drop `text`, `reason` and `canRemove`. At 90 days the closed record is removed. The browser prototype follows one fictional report at a time. The example reason labels and 280-character details limit are design proposals.

Feedback uses local browser storage. Export it from **Review this page** to share a decision. Design approval, production implementation and rollout are separate.

## Verification

Node 24 checked the offline fixture's exact queue and case fields, author exclusion, outside-owner scope, fresh eligibility, and boolean confirmation. In Chrome the submit, retry, revoke, dismiss, remove, automatic expiry, manual deletion and 90-day purge journeys passed. Keyboard checks covered opening and closing sheets, confirming an action, and restoring focus. The layout sweep checked ten CSS widths from 320 to 1440 in light mode at 100% text and dark mode at 200%, plus three enlarged phone and Duo dialog placements. Four automated accessibility scans passed. The prototype made zero external requests. Physical Duo hardware and screen readers still need a pass during implementation.
