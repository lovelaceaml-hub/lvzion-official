# Media Department hub

Use **Apps → Media Department** (`/modules/media-team`) to manage projects, assignments, viewable creative assets, per-project Slack channels, and `@model` AI dispatch. Times are Las Vegas time, like the rest of the app, with the year shown only when it is not this year.

## Hub & Project structure
- **Home hub**: Switch between **This Week**, **My Work**, **In Review**, and **Updates**, or open any project from **Projects** (each row shows task completion, asset count, linked `#slack` channel, and active AI jobs). Includes a quick link to **Mac mini Remote** (`mini.lvz.app`).
- **Project tabs** (`Tasks` · `Assets` · `Updates` · `Setup`):
  1. **Tasks**: Assignments & checklist with primary owner, optional backup, Pacific due time, and versioned review cuts (coordinators who did not submit a cut approve or request changes).
  2. **Assets**: Viewable creative production board across **Planning**, **Outline**, **Script & Story**, **Brand Design**, **Coloring**, **Storyboard**, **Images & Video**, and **Exports**. Supports:
     - **Direct uploads** (images, videos, audio, PDFs up to 250 MB) stored in private Supabase Storage (`media-dept-assets`) and streamed via authenticated signed redirects (`/api/media-team/assets/[id]`).
     - **Google Drive links** (`drive.google.com/file/d/...` or `drive/folders/...`) with live inline Drive `/preview` embeds for real images, videos, and documents.
     - **Inline docs, Brand Color palettes** (tap-to-copy `#HEX` swatches), and **Storyboard frames** (`Scene`, `Shot`, `Duration`, notes).
  3. **Updates**: Pinned production decisions, project discussion, linked Slack `#channel` bar, and the **AI work queue**. Typing `@claude`, `@gemini`, `@codex`, `@gpt`, `@resolve`, or `@little` in an update (or in the linked Slack channel) automatically queues an AI job for that project.
  4. **Setup**: Project brief, target time, Drive folder, **Slack project channel** (manual link or optional private channel creation), and **Project access**.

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
