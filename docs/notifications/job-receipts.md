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
