# Media Department hub

Use **Apps → Media Department** (`/modules/media-team`) to manage projects, assignments, viewable creative assets, per-project Slack channels, and `@model` AI dispatch. Times are Las Vegas time, like the rest of the app, with the year shown only when it is not this year.

## Hub & Project structure
- **Home hub**: Switch between **This Week**, **My Work**, **In Review**, and **Updates**, or open any project from **Projects** (each row shows task completion, asset count, linked Resolve project, `#slack` channel, and active AI jobs). Under **Studio & Resolve servers**, links directly to **Blackmagic Cloud** (`cloud.blackmagicdesign.com`) and **Mac mini Remote** (`mini.lvz.app`).
- **Project tabs** (`Guide` · `Tasks` · `Visuals & Assets` · `Updates` · `Setup`):
  - **Guide**: [Production guide publication](#production-guide-in-media-department), a private, mobile-readable snapshot of the current working source; live since December 29, 2026 UTC. A populated project and verified audience are required before publication.
  1. **Tasks**: Assignments & checklist with primary owner, optional backup, Pacific due time, and versioned review cuts (coordinators who did not submit a cut approve or request changes).
  2. **Visuals & Assets**: Editorial visual guide and production asset board across **Planning**, **Outline**, **Script & Story**, **Brand Design**, **Coloring**, **Storyboard**, **Images & Video**, and **Exports**. Includes:
     - **Breakdown view (default)**: Project specs bar (`Resolution / Frame rate / Server / Proxy mode`), numbered sequence contact sheets (`01 / ...`, `02 / ...`) with 16:9 frame thumbnails, tabular frame/timecode stamps, and structured breakdown callouts.
     - **Compare view**: Side-by-side Before & After frame comparison with saved comparison groups and synchronized breakdown notes.
     - **Direct uploads** (images, videos, audio, PDFs up to 250 MB) stored in private Supabase Storage (`media-dept-assets`) and streamed via authenticated signed redirects (`/api/media-team/assets/[id]`).
     - **Google Drive links** (`drive.google.com/file/d/...` or `drive/folders/...`) with live inline Drive `/preview` embeds for real images, videos, and documents.
     - **Inline docs, Brand Color palettes** (tap-to-copy `#HEX` swatches), and **Storyboard frames** (`Scene`, `Shot`, `Frame/TC`, `Breakdown cue`, `Compare group/label`).
  3. **Updates**: Pinned production decisions, project discussion, linked Slack `#channel` bar, and the **AI work queue**. Typing `@claude`, `@gemini`, `@codex`, `@gpt`, `@resolve`, or `@little` in an update (or in the linked Slack channel) automatically queues an AI job for that project.
  4. **Setup**: Project brief, target time, Drive folder, **DaVinci Resolve & Blackmagic Cloud** binding (server type, Blackmagic Cloud URL, library/project name, resolution, frame rate, proxy mode, `.drp` Drive archive, path-mapping notes), **Slack project channel**, and **Project access**.

## Optional server environment variables
- `LVZ_MEDIA_SLACK_ENABLED=true` and `SLACK_BOT_TOKEN`: Opt in to private channel creation (`POST /api/media-team/slack`); off by default. Creating a private channel does not enable live sync.
- `LVZ_MEDIA_SLACK_CHANNEL_IDS`: Comma-separated channel IDs whose audience has been approved by the owner. Inbound and outbound live sync require this allowlist, per-project sync enabled, and a fresh successful Slack verification that the bot is a member of a private non-shared channel. The token needs `groups:read` for verification, in addition to its applicable creation/posting permissions.
- `SLACK_SIGNING_SECRET`: Verifies inbound Slack Events API webhooks (`POST /api/media-team/slack/events`) so `@model` mentions in project Slack channels queue AI jobs in LVZ.
- `OPENAI_API_KEY` (and optional `LVZ_MEDIA_AI_MODEL`): Enables immediate server-side execution of queued `@model` jobs via **Run now** for coordinators, only for `@gpt` and only after explicitly opting in via `LVZ_MEDIA_AI_ENABLED=true`. Paid execution is off by default; other handles remain queued for their matching external worker. A failed API attempt is not automatically retried.

## Boundaries
- Membership is checked for every read, write, upload URL, and asset download in Postgres (`app_private` tables with RLS enabled and no direct table grants).
- Drive links are validated without public share/resource keys. Uploaded files live in the private `media-dept-assets` bucket and never use public URLs.
- No live roster, project, file, invite, or credentials belong in this public repository.

## Release and checks
- Migration `20261228123000_media_department_hub.sql` adds `media_team_assets`, `media_team_ai_jobs`, Slack channel columns on `media_team_events`, private bucket `media-dept-assets`, and renames the module display label to **Media Department** (keeping `module_key = 'media-team'` and `/modules/media-team` unchanged).
- Focused checks: `node --experimental-strip-types --test tests/media-team-model.test.ts tests/media-team-database.test.ts tests/sign-in-return.test.ts tests/migration-versions.test.ts`.

## Production guide in Media Department

The existing project workspace has a Guide tab. The original working HTML remains in the project's restricted Drive folder. The app displays a **published read-only snapshot**, with a current revision and earlier revisions, not an executable HTML iframe. Tasks and Updates still use their existing shared workflows.

### Publish the current source

1. A project coordinator opens the matching project in `/modules/media-team` and selects **Guide → Publish current guide revision** on desktop.
2. Select the canonical current HTML, paste its exact restricted Drive file link (not an archive), and enter its current revision. Confirm that all content is authorized for the selected project's existing members. Verify the Drive audience against the app project audience before publishing; do not add/change access as part of import.
3. The browser reads only known literal data from the two supported guide formats, never executes source scripts, and reduces raster references to 640×360-fit JPEG previews, with adaptive 480×270 or 360×202 fallback when necessary. A compact text snapshot (maximum 5 MiB) uploads directly to the existing private bucket, avoiding application request-size limits. Existing private links retain their original Drive permissions. The original HTML stays unchanged and is never uploaded by this flow.
4. Check **Open in app** using an authorized participant login and a narrow mobile layout. Verify the storyboard, current visuals or private review links, directions, current assignments/handoff and history against the source. In a separate synthetic ordinary account check that the project and asset route deny access. Do not use a public or broad share link to solve access.
5. A coordinator publishes an updated snapshot when the canonical Drive guide changes. The selected latest publication is current and older ones remain in the revision selector. Identical source-byte digests are refused, and the reader verifies the published snapshot digest; published records are immutable. The UI reports the last published time and warns it is not a live Drive read. A failed new revision must not replace the previous current version.

The source remains authoritative. A future scheduled Dot/agent publisher may use the same authenticated coordinator workflow after checking the source file's version/checksum and matching the existing project. It should publish only when changed, verify read-back, and surface failures rather than claiming synchronization. No server-side Drive token, additional access grant, background process, or live Drive polling is included in this change. Do not add a credential, actual project identifiers or populated snapshots to Git. Authorization for an automated Drive connection and a verified project audience is required before activating unattended import.

### Verification and release

Migration `20261229233000_media_production_guide.sql` gates guide publication and enforces manager/project scope, immutable guide metadata, bounded snapshot size and one digest per project. The existing signed asset endpoint rechecks project access. Existing project roles and public visibility remain unchanged. Migration applied on December 29, 2026 UTC with owner's explicit approval and release lock (hosted version 20261229233646), verified readiness RPC, guard trigger and unique digest index. App-first publication fails closed. The app code is released; real snapshot data has not yet been published. Staged and then production validation must check the real authorized participant flow and private storage CORS; the live project import requires separate confirmation that its actual content is approved for the app audience. Rollback app first, then `scripts/rollback/media-production-guide.sql`; retained snapshots are private and are not deleted.

Targeted tests: `node --experimental-strip-types --test tests/media-production-guide.test.mjs tests/media-team-database.test.ts` and project typecheck. A complete suite is not authorized by this feature request.
