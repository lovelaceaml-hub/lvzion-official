# Media Team hub

Use **Apps → Media Team** to see **This Week**, **My Work** and **In Review**, then open the event. Times display in Pacific time including PST/PDT. The assignment list doubles as the event checklist.

## Pilot
1. The owner grants Media Team access from the roster picker. Only a confirmed, usable LV Zion account can enter; roles are Owner, Coordinator and Participant. This does not send an email or create an account.
2. A coordinator creates an event, records the Pacific call time, location, brief and optional Drive folder, and adds only members assigned to that event. Existing team access alone does not grant access to another event.
3. Assign a task with a primary owner, an optional backup and a due date. Choose Checklist / coverage for simple preparation or coverage; the owner or backup can complete it without a file. Choose Media deliverable for work that requires a Drive cut and separate approval. Either assigned person can post a cut. Only an event coordinator who did not submit the cut can request changes or approve that exact version. Approved work can then be marked delivered. A requested change requires written feedback and a new submission; old cuts retain their decisions.
4. Write project updates in discussion. Pin production decisions separately from discussion. Brief/decisions are operational records, not temporary chat.

## Boundaries
- Membership is checked for both reads and writes in the database, including direct RPC calls. No direct table grants. The Media Team tile is filtered independently of the existing visible app modules. Removing team access stops reads and writes even while old project assignments are preserved.
- This adds project-scoped updates, not a competing team messaging or DM system. Existing Talk provides group/unit conversations and does not support event membership; no Talk schema or access rule changes. The hub displays the latest 100 discussion posts and keeps decisions separately. This pilot does not add automatic retention, notifications or live push updates. Review lifecycle/retention with the owner before broad rollout; encrypted backups follow the existing policy.
- Drive stores media; lvz.app stores only restricted Drive links and project workflow. No Google login, API, upload, file copy or sharing change. Standard Drive file/folder links only; account-specific parameters and resource keys are not kept. Configure Drive access separately for the right team. Do not use a public sharing setting as a workaround.
- No live roster, project, file, invite, or credentials belong in this public repository.

## Release and checks
Prefer staging the matching production build before applying the ledger-listed additive migration and promoting. If per-deployment staging is unavailable, the matching build can release first: the catalog tile is absent and calls fail closed while the schema is absent. Check ordinary routes, then apply only the approved migration to activate the owner-first hub. Nothing is seeded beyond the route's catalog tile, and initially only the application owner sees it. For a pilot, confirm one real coordinator, one contributor and an outside signed-in account, then test outside denial before asking anyone to post media. If code rolls back, hide the Media Team tile by retiring only that catalog entry after approval; do not drop project records. Preserve ordinary modules and Talk.

Focused checks: `node --experimental-strip-types --test tests/media-team-model.test.ts tests/media-team-database.test.ts tests/sign-in-return.test.ts tests/migration-versions.test.ts`. The role and lifecycle exercise uses the real schema built in disposable PGlite with fictional identities. A hosted signed-in phone test is a separate step.
