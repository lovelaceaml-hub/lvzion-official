# Media Team hub

Use **Apps → Media Team** to see **This Week**, **My Work** and **In Review**, then open the event. Times are Las Vegas time, like the rest of the app, with the year shown only when it is not this year. The assignment list doubles as the event checklist.

## Set up the team
1. On the empty hub, open **Team roster** and choose a member with confirmed LV Zion sign-in. Add participants and a coordinator who can review cuts. Team access is saved in LVZ without sending an email. The app owner already has coordinator access.
2. Choose **Create first event** and enter the Pacific call time, location and brief. Paste the real project folder link if available and share it with the team in Drive. After saving, use **Project access** to add the people who need this event, then choose **Add first assignment**.
3. Assign a task with a primary owner, an optional backup and a due date. Choose Checklist / coverage for simple preparation or coverage; the owner or backup can complete it without a file. Choose Media deliverable for work that requires a Drive cut and separate approval. Either assigned person can post a cut. Only an event coordinator who did not submit the cut can request changes or approve that exact version. Approved work can then be marked delivered. A requested change requires written feedback and a new submission; old cuts retain their decisions.
4. Write project updates in discussion. Pin production decisions separately from discussion. Brief/decisions are operational records, not temporary chat.

## Boundaries
- Membership is checked for both reads and writes in the database, including direct RPC calls. No direct table grants. The Media Team tile is filtered independently of the existing visible app modules. Removing team access stops reads and writes even while old project assignments are preserved. The workspace checks access before displaying project data, when returning to the tab, and every 30 seconds while visible. An unavailable read hides project details and links. After a successful recheck for the same account and role, unfinished form text and selections return. A denied read or a change of account or role clears drafts and pending retry information. If a save response is lost, retry the same submission in the open workspace so the existing database receipt can confirm it.
- This adds project-scoped updates, not a competing team messaging or DM system. Existing Talk provides group/unit conversations and does not support event membership; no Talk schema or access rule changes. The hub displays the latest 100 discussion posts and keeps decisions separately. This pilot does not add automatic retention, notifications or live push updates. Review lifecycle/retention with the owner before broad rollout; encrypted backups follow the existing policy.
- Drive stores media; lvz.app stores only restricted Drive links and project workflow. No Google login, API, upload, file copy or sharing change. Standard Drive file/folder links only; account-specific parameters and resource keys are not kept. Configure Drive access separately for the right team. Do not use a public sharing setting as a workaround.
- No live roster, project, file, invite, or credentials belong in this public repository.

## Release and checks

Apply pending migration `20261225003400_media_team_setup` before verifying roster setup. It adds eligibility and project roles to the existing gated read. Verify roster, event, Drive access and review with real authorized participants during the owner-led rollout.

The [#354 follow-up](https://github.com/lovelaceaml-hub/lvzion-official/pull/354) shipped on December 21 UTC with `20261223190000_media_team_availability.sql` for direct database enforcement. Its hosted version is `20261221064331`. A paused or retired module must reject both reads and commands, even for a rostered member with an earlier request receipt. The existing projects and access records stay intact.

This restoration brings back the application code for the existing Media Team workspace. The [migration ledger](../HOSTED-MIGRATION-LEDGER.json) records the historical schema at hosted version `20261218044410` and the verified SHA-256 of the exact SQL restored in the repository. Do not replay the migration, reseed the module, add grants, or widen access as part of this change.

The December 18 application release restored the workspace. A signed-in browser verified This Week, My Work and In Review. Role-specific live writes and real Drive sharing were not tested. If the application release is rolled back, preserve the schema, project records and access grants. Any change to tile visibility is a separate decision.

Focused checks: `node --experimental-strip-types --test tests/media-team-model.test.ts tests/media-team-database.test.ts tests/sign-in-return.test.ts tests/migration-versions.test.ts`. The role and lifecycle exercise uses the restored Media Team schema in disposable PGlite with fictional identities. A hosted signed-in phone test is a separate step.
