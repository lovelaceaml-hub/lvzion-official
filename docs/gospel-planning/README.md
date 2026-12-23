# Groups & Gospel Planning (retired)

This app closed on December 18, 2026. `/modules/gospel-planning` sends members to Our Group.

| Part | Where it is now |
|---|---|
| Gospel Review, Gospel Plan, Request for Overseer | **Gospel plan** in [Our Group](../group-goals/README.md#group-merge-one-app-plan-build-thread-b1-december-18-2026) |
| Publisher and Overseer roles | **Gospel roles** in Our Group |
| Member Updates | Leaders-only follow-ups in Our Group's Care |
| Sessions, availability, places and results | [Preaching](../preaching/README.md) |

The plan, request and role commands still run in the private schema `gp_private` through `app/api/gospel-planning` and `lib/gospel-planning/`, so keep that code. Commands for the parts that moved are refused with `GP_MOVED`. The old tables stay, and nothing was deleted. The Scheduler role is no longer used.

A group leader needs the Publisher role to publish the group's plan. An overseer reads and answers only the requests assigned to them.

## Checks

```bash
node --experimental-strip-types --test tests/gospel-planning/gospel-planning.test.ts tests/gospel-planning/gospel-planning-database.test.ts
node scripts/gospel-planning/test-races.mjs
```

The original design and permission table are in this file's Git history.
