# Platform observability

Use the existing LV Zion Vercel project and Supabase database. The app already uses Supabase Auth, Postgres and Storage through its configured server/client SDKs; neither a new database nor a Marketplace integration is required for this change. Do not synchronize or replace existing environment variables as part of rollout.

## Safe rollout

1. Run focused fixture checks first: `node --experimental-strip-types --test tests/public-page-analytics.test.ts tests/platform-cron-receipts.test.ts tests/platform-cron-receipts-database.test.ts`. Verify the production release excludes unrelated merged work. No live emails, retention sweeps or member records are needed for testing.
2. With separate production approval, verify the target and ledger; apply only `20261218180000_platform_cron_receipts.sql`, record applied status and check that the new table/function exist and the RPC grants are service-only. Then deploy matching code without changing schedules, secrets, provider, budget, or unrelated database settings. An older release can ignore the additive receipt table; do not delete it to roll back code.
3. Analytics is off unless the production deployment sets `LVZ_PUBLIC_ANALYTICS_ENABLED=true`. Verify the dashboard toggle and current included event allowance first. The pilot loads Vercel Analytics only on public `/install` and accepts only direct clean page views with no referrer, parameters or fragment. No member pages, sign-in/return, Concert links, queries, or custom events. In a clean browser, type the public install URL and check the Network panel for a successful analytics **view** request, then look for the route in the Vercel dashboard. Fixture checks do not prove hosted ingestion. Do not add other routes or events without review; disabling the flag and releasing again stops collection.

## Reading the latest scheduled receipts

After each schedule next runs naturally, the operator can use this read-only query in Supabase SQL Editor:

```sql
select job, started_at, finished_at, outcome, completed, failed, waiting, last_success_at
from app_private.platform_cron_receipts
order by job;
```

- There is at most one row for each of the two jobs. `last_success_at` stores the start timestamp of the latest fully successful invocation. An older overlap cannot displace the newest run's summary.
- Concert counts processed send attempts accepted by the sender and failed attempts, not delivered mail. No scheduled event is a successful no-op. A database outage, failed attempts or a deadline reached before the available queue drained is not success; null waiting is unknown. A claimable queue can be empty while an existing lease is still in flight; use the existing outreach records to reconcile an ambiguous send before any separately approved retry.
- Talk counts cleared file-queue entries. A failed storage batch, nonempty remainder, or a full 500-entry page with possible remaining backlog is partial; waiting is null if the RPC's batch cap prevents a precise total. The route response also has counts for removed messages and abandoned uploads, but these do not populate the generic completed count.
- A missing or stale receipt after the expected schedule plus a margin, or a 503 in Vercel Runtime Logs, needs review. Logs may show a sanitized `lvz-cron-receipt-write-failed` if even the receipt could not be saved. Check logs and next scheduled activity without calling either work route. This does not configure a push alert or authorize a replay; hard termination can prevent a receipt from being written at all.

Source: [Vercel Cron management](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs) and [Vercel Web Analytics setup](https://vercel.com/docs/analytics/quickstart).
