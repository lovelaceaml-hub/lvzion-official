# Private receipts for scheduled jobs

Talk maintenance and Concert outreach each keep one private receipt for the latest run. The receipt includes start and finish times, the outcome, counts and the time of the last successful run. Older overlapping runs can update the last-success time without replacing a newer summary. The service role writes receipts. The existing job responses and schedules stay in place.

- **Talk maintenance** records the number of file-queue entries cleared. A storage or acknowledgment problem leaves work waiting. A full page can hide remaining work, so the receipt leaves the waiting count blank and records the run as partial.
- **Concert outreach** records send attempts accepted by the sender and failed attempts. Acceptance does not establish delivery. A deadline reached before the claimable queue drains records a partial run. A closed event is a successful no-op.

## Readback after an approved release

Reconcile migration `20261218180000` and the matching app release against the hosted ledger under the approved operator procedure. Check that receipt RPC execution is granted to the service role and denied to anonymous and authenticated roles. Use the approved database editor with an operator account after the next naturally scheduled run.

```sql
select job, started_at, finished_at, outcome, completed, failed, waiting, last_success_at
from app_private.platform_cron_receipts
order by job;
```

If a receipt is missing or stale, review the counts-only receipt warning and the existing run status. Hard termination can prevent a receipt from being saved. Wait for the next scheduled run and use the existing job records to resolve any uncertain outreach attempt.

## Rollback

With approval, redeploy the prior compatible application version to stop receipt writes. Keep the private table and prior receipts. Confirm the existing routes and schedules against the release record, then check the next naturally scheduled run through the existing run status. A send replay or cleanup replay requires its own approval.

## Concert resume and reconciliation

- An authorized run claims one recipient immediately before attempting delivery. Another run cannot claim the same row while it is `sending`. A stopped run's unclaimed recipients remain `pending` and can continue on the existing, permitted catch-up day. No cron or message window changes: the second nudge still has no next-day catch-up. A large campaign that uses up the final permitted window needs a separate operator decision, not an automatic extra send.
- Only an explicit SMTP 4xx rejection at RCPT TO or DATA is eligible to retry later (at least an hour later, at most three attempts total). SMTP 5xx rejection at those steps is terminal. A missing reply, lost connection, or missing post-send database acknowledgment may mean the provider already accepted the message. Leave that row held in `sending`; do not replay it based on age or failure alone. A legacy `failed` row likewise has no retry proof and is held by default.
- The Concert receipt's `waiting` counts all unsettled rows for the kinds due that run, including held, terminal and delayed rows; it is not the number eligible to retry. Use operator-only counts first. For an explicitly approved reconciliation, compare the provider's accepted/delivery events with the exact intended message and time. No provider result found is not proof of rejection. Do not manually reset or replay a row without affirmative evidence and separate approval.
- Apply the checked-in safe-resume migration and verify its service-only RPC grants before promoting the route. Coordinate away from the live outreach window; do not trigger a run to verify. Reassess stale held rows read-only before promotion; do not migrate them into retry eligibility. Confirm the next naturally eligible run's counts against provider acceptance and keep the existing route schedule. If reverting the app release, retain the safe-claim SQL; restoring the earlier rule would replay ambiguous sends. Retain the prior receipts and do not revert the database migration during an in-flight run.
