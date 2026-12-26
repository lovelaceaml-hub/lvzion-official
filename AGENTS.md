# LV Zion Official

Shared defaults: `~/.claude/INSTRUCTIONS.md`

## Authoritative product scope (October 16, 2026)

LV Zion Official is a fresh-start standalone application across every module, superseding conflicting historical documents, handoffs, tests, and implementation assumptions.

- Build requirements scoped for LV Zion Official. Design references guide appearance and interaction while data, schedules, operational policies, and dependencies are configured for this app.
- Keep the product self-contained, with its own routes, imports, endpoints, and data model independent of separate applications.
- Source production schedules, service settings, assignments, and events from records configured for this application, starting empty rather than populating from historical examples.
- Empty schedules and configuration are valid and render useful neutral empty states. Keep test fixtures isolated from production handlers.
- Roll out modules based on this application's own configuration, authorization, data integrity, and verification.
- Preserve existing accounts, permissions, member history, and intentionally entered records. Remove positively identified unintended defaults and log any production correction.
- Design rules: see "December 2026 redesign" below.

## Compact core apps (Anthony, December 21, 2026)

Use the approved [LVZ Compact pattern](docs/design/redesign-2026-12/LVZ-APP.md#compact-core-apps) from #382 across core apps. It supersedes earlier oversized tiles, stacked cards and repeated instructions. Keep Mother’s Love, Concert including RSVP and ticketing, QR check-in and TV output in their existing designs. The member tools used to manage ordinary Church Display screens are core.

Start with the main task on a crowded phone. Use compact rows, one clear action, the shared picker and short labels. Cut filler, oversized tiles, nested cards and repeated messages. Show a common status once and mark exceptions. Preserve meaningful warnings, accessible descriptions and comfortable touch targets.

Use authorized real data in the live interface, private previews and verification. If data or access is missing, show the appropriate empty or unavailable state. Keep personal details out of screenshots, Git, logs and public artifacts. Use isolated synthetic inputs only when real records cannot be used safely or permissibly.

On an open Duo, put related work on opposite sides and keep the hinge clear. When Little occupies one side, the app fits the other. Keep the selected item, draft, focus and scroll position when folding, rotating or opening the keyboard. Check closed, partly open and open in the simulator when available. See the [Duo guide](docs/design/iphone-duo/README.md).

[LVZ Studio](docs/PLATFORM.md#lvz-studio) is an owner tool. Include new and moved pages, actions, access checks, API routes and module guides in its private catalog. Keep owner counts and real previews behind the LVZ owner check. Do not embed the production website or copy private records into Studio drafts.

## December 2026 redesign (Anthony, 2026-12-10 and 2026-12-11)

Anthony's words on 2026-12-11: "Yes whole app same pr EXCEPT concert" and, on the bottom bar and Apps button, "completely new design rules." On the assistant: "everywhere, duty topic and study rooms for now. I will continue to add it more and more. the end goal is to be comprehensively knowledgable and helpful for the entire app".

- One near-colorless look for every app (Concert pages and the Concert QR check-in desk keep their own; Worship Duty follows the dated exception under "One app plan" below). Light and dark follow the phone. Color only for meaning. Tokens in `styles/lvz-tokens.css`; shared pieces in `styles/lvz-ui.css`.
- Frame (after the Claude mobile app sample, `docs/design/redesign-2026-12/references/claude-mobile/`): round glass header buttons (menu on the left; search and Apps in one pill on the right), the page's own large bold title below; a left drawer (Home, Apps, recent Little Assistant chats, settings, search, new chat) that slides the page right; an icon-only 4-tab bottom bar with one grey pill; no center Apps button.
- Sections are a small grey label then content; rows have no dividers; empty states are a short line with a useful action when needed; selectors use the popover picker (`components/picker.tsx`); a list page's main action is a black pill pinned above the bottom bar (`ui-primary-dock`).
- The sheep button and Little Assistant ("Always here to lend a little help.", Little for short; formerly Duty Assistant) are on every member page. It works in [every app area](docs/assistant-api.md#app-areas) the member can use. When an app gains something a member can read or do, add it to Little. Every save waits for the member's Yes.
- Little stays visible as a round button. Scrolling up or stopping opens an "Ask me" chat bubble beside it (Anthony, 2026-12-24).
- Motion is small, CSS only, and off under Reduce Motion. Notes: `docs/design/redesign-2026-12/LVZ-APP.md`.
- iPhone Duo (Anthony, 2026-12-17: "start designing for iphone duo since I use that"): every page fits both screens. Short or sideways touch screens, and the closed Duo, put the four tabs in a floating bar on the right with Little under it (Anthony, 2026-12-24); the inner screen upright keeps the bottom bar; nothing important sits in the fold; even column counts. On the open screen use both sides for related work, such as a list and its selected item. Keep edits, selections and keyboard focus through resizing. If Little uses one side, return the app to one usable pane. See [the Duo layout guide](docs/design/iphone-duo/README.md#compact-layout-december-21).

## One app plan: dated exceptions (Anthony, 2026-12-17)

Anthony chose these on 2026-12-17 (decisions ov-d01, wd-d02, wd-d09 and feature wd-f49). All his plan choices are kept in the private command app, under Your choices. They narrow the fresh-start rule and the December 2026 look rule above for the merge of the separate apps into lvz.app, and nothing else.

- **One-time data moves** (ov-d01, "Yes, one-time moves as listed"; wd-d09, "All past assignments as history, plus all song history"). Allowed once each, at that module's switch: Worship Duty roster, the duties each member can take, availability, every past assignment as read-only history, upcoming services, pairs, exceptions, defaults, manual-only settings, the song catalog, setlists and song history, and notification preferences; Mother's Love recognitions, picks, hearts, totals and moderation history. Study Rooms moves nothing. Rules: a move is a script that reads the live source, never a database migration and never runtime code under `app/`, `components/` or `lib/` (so `tests/fresh-start.test.ts` stays as it is); no real names, emails or other member details in Git, fixtures or logs; record every run and its reconciliation in the module guide. Each run on the hosted database still needs Anthony's yes for that run, like any release or hosted migration. Everything not listed here still starts empty.
- **Guidance Teacher** (Anthony, 2026-12-21) means sitting with the children during worship. Use the existing Worship Duty roster, two positions in each sanctuary. Keep one service, one schedule and the normal leader, cover and swap rules. Never add a separate app or teaching calendar.
- **Worship Duty look** (Anthony's plan choices, 2026-12-17: wd-d02 "Duty app layout, color only for meaning", then feature wd-f49 "Personal pastel color" changed from Later to Keep, and his note on the Worship Duty tab: "The design was updated and completed by Codex"). The design target for Worship Duty inside lvz.app is the compact design approved and released in worship-duty-app PRs #103 and #104 on 2026-12-17 (that repo's `DESIGN-LOCK.md`, comparison `7fe746c67458`, After pane): its compact layouts (timeline, Tasks, slider, song circles, swipe, compact month grid, single-line song picker), the personal pastel choices, glass surfaces, light and dark, and Little's artwork, rebuilt inside the lvz.app frame (header, drawer, bottom bar, sheep button). The rest of lvz.app stays on the December 2026 look.

## Mother's Love: dated exceptions (Anthony, 2026-12-17)

Anthony chose these on 2026-12-17 (Mother's Love decisions ml-d01, ml-d02, ml-d08, ml-d09; kept in the private command app, under Your choices). Guide: docs/mothers-love/README.md.

- **Look** (ml-d02, "Warm campaign look outside, normal look in Manage"): the public pages under `/mothers-love` and the Mother's Love TV slide keep the warm campaign look (cream, plum headings, the nine expression colors), like Concert. Inside the app frame, the member page and Manage follow the December 2026 look, with the expression colors only as markers.
- **Public pages without sign-in** (ml-d01 c, "Anyone, members named automatically"): anyone may send a recognition and heart one from `/mothers-love` (ml-d08) through the public-page kit (bot check, keyed-hash limits, bad-language hold that never blocks). A signed-in member is named with their member name. Reviewers are every group leader and pastoral staff plus a manager grant and the owner (ml-d09). No AI reads or judges recognitions.
- **TV inside Church Display** (ml-d03 and ml-d07). All 11 screens use the native viewer under `/mothers-love/tv`. The campaign accepts new recognitions at LVZ. The TV reads published content only and plays the private campaign song during its own turn. Keep sender identity out of the public feed and TV. Preserve same-origin framing for the viewer and renderer.

## Church Display: approved outside sources (Anthony, 2026-11-13)

Church Display reads the public [Study Rooms lobby feed](https://lvrooms.web.app/api/lobby-schedule) for times and room availability until the booking handover. Do not expose member names or write back to the feed. If it fails, show availability as unavailable. Mother’s Love now reads LVZ directly. Store display assets in the private `display-media` bucket. See the [display guide](docs/continuous-display/README.md).

## Nightly backup export (Anthony, 2026-12-17; recorded 2026-12-18)

Anthony chose "Nightly cloud backup, encrypted, to Google Drive" (one app plan, decision ov-d05). This is the one approved exception to keeping member records and Auth data out of exports: the nightly job copies the whole database (including `auth`), migration history and stored files into his own Google Drive, encrypted with a passphrase held only in the GitHub secret and his Mac Keychain. Nothing else may export member data. The job's log stays free of member data because this repository is public, and it never uploads workflow artifacts. A restore into production or into a new project needs his yes each time. Details: docs/BACKUP.md.

## Access and placement decisions (October 24, 2026)

Anthony's 2026-10-24 decisions supersede the earlier "module access only by explicit grant" rule and the rule that leadership follows the leader's own placement. Migration `20261024170000_open_access_group_placement.sql` put them in place that day.

- **Open apps.** Every approved app is open to every signed-in member: a confirmed account with an enabled account link, including Unassigned (intake) members. They get ordinary use ("viewer") access. Managing uses an explicit `manager` grant. Each module's own privacy rules apply: members see their own private records (contacts, bookings, duties) and what their group or role allows. Use `app_private.module_allowed` for use and `app_private.module_manager` for management in every module, including new ones. Proposed exception, held for Anthony's answer since 2026-12-24 and not in force: reserving a Study Rooms time would also need a group ([Study Rooms guide](docs/study-rooms/README.md#who-can-do-what)). Do not apply its migration without his yes.
- **Owner everywhere.** The bootstrap owner (`bootstrap_receipts` plus a current member/technical/department administrator appointment) is manager on every approved app, including future ones, with no grant rows.
- **Group-only placement.** Placement is Age category → Group → (optional) Unit. Group leaders see and place their group-only members; unit leaders see their unit. Unit-scoped features (for example Gospel Planning Member Updates) apply to unit-placed members.
- **Leadership is independent of placement.** A member has one primary placement and may also lead other groups or units. A `group_leader` or `unit_leader` appointment gives authority over the group or unit it names, independent of the leader's own placement group. The member's own group view (directory, My Group) still follows their placement.

## Read first

Before planning or changing a feature, look up **LV Zion | Site and app manual** in the project owner's Google Drive (AI - ChatGPT folder). Use the contents to check the purpose of the feature, which app owns it, who uses it and the recorded decisions. For example, Guidance Teacher is an existing Worship Duty position. Check the current production handoff for release status. If Drive is unavailable, use the [member guide](docs/USER-MANUAL.md) and the [app guides](docs/README.md). Check these references before asking the owner to repeat a decision.

When a decision changes a workflow or a release changes availability, update the relevant manual page and its dated status, along with the project guide. Keep private links, records and credentials out of this repository.

Start with README.md, docs/README.md and docs/HANDOFF.md, then docs/PLATFORM.md for setup, release and checks, and the guide for the module you are changing. For Contacts, use docs/contacts/README.md; for Organization, use docs/ORGANIZATION-WORKFLOW.md; member-facing content is in docs/USER-MANUAL.md. Read docs/HOSTED-MIGRATION-LEDGER.json before applying SQL: apply only pending, tested migrations, record them there, and never replay applied `CREATE` statements. Check current GitHub or production state when the requested change touches it, and preserve concurrent development.

For Work Mission changes, use docs/morning-prayer/README.md. Morning Prayer Gathering (the old lv-wm-prayer app) is rebuilt in this module, with no runtime link to the old app (Anthony, 2026-12-16; plan choice ov-d08 on 2026-12-17). Until he answers mp-d03 to mp-d07, the recommended options stand: any placed member may ask to host, switch on Monday 2027-01-04 if ready. Anthony specified on December 21 that 2027 starts fresh in LVZ with separate Brothers and Sisters schedules, leader permissions and Zoom links. Do not carry over the old meeting or import the old schedule. Loading real dates into the hosted database is an owner or manager action in the app, never a migration or a committed file. Real dates, materials, links and grants are owner-sourced. Choose the relevant focused checks, including `npm run test:morning-prayer:browser` and `npm run test:morning-prayer:races` when they cover the change. The races test uses local PostgreSQL binaries.

For Talk (group boards and unit chats, the header Talk button), use docs/talk/README.md. Anthony's Talk choices of 2026-12-18 (any emoji, 90 days, pictures and files, no private messages) are recorded there.

For Study Rooms, use docs/study-rooms/README.md.

For concert invitation, registration, and ticket work, follow [the concert guide](docs/concert/README.md) and its focused check instructions. Treat the current concert release and device checks in that guide as the handoff for this feature.

For Healing Concert registration (Anthony, 2026-11-21), keep the original leaf sweep and vary it only a little. Use no generated images. Show playable examples before publishing.

## Verification

Use Node 24. For application code changes, run the checks relevant to the change, typically `npm ci --ignore-scripts` when dependencies need installation and `npm run build`; run the affected browser specs (`npm run test:browser -- tests/browser/<file>.spec.ts`). A full suite needs Anthony's explicit approval for that run. Browser tests use a loopback-only server with activation disabled. For local Auth signup changes, use the integration scripts documented in docs/PLATFORM.md with a new disposable directory, fictional identities and ephemeral test credentials, kept local and out of Git, with local SMTP receiving fictional test addresses only.

## Release and security conventions

- Target the production application at https://lvz.app. A request to publish a preview or release includes that step and its normal validation.
- When Anthony explicitly asks to enable a feature for an audience, carry out that activation for the specified audience. Use the existing release checks and avoid adding a pilot, another approval gate, or a repeat confirmation. Keep the status and handoff concise.
- Automatic Git deployments are disabled in `vercel.json`; release deliberately after validation.
- **Release lock (since December 26, 2026 UTC).** Before a production release, a hosted migration or a rollback, take the release lock: an open issue labelled `release-lock` in the private `projects-index` repository means another AI is releasing, so wait. Close it after the live check. If you cannot open that repository, do not release. Steps: [shared operations](https://github.com/lovelaceaml-hub/projects-index/blob/main/docs/SHARED-OPERATIONS.md#6-releasing-from-the-cloud).
- Merging and records (Anthony, 2026-12-16: "You should automatically work and merge what is ready on your own. You need to conintinously update, record, save, instructions, guideline, info, all documentation, github, local, everything needs to be always updated and matched"): merge a pull request yourself once its checks pass and it needs nothing from him, and keep `docs/HANDOFF.md`, the migration ledger, module guides and project notes matching what is live after every change. Since 2026-12-18 the project coordinator decides whether a production release or a hosted migration goes out (Anthony: "They should communicate with you, and you determine whether or not it should be released."). Threads report release-ready work to the coordinator. An explicit no from Anthony stands until he changes it. Since December 25, 2026 (Las Vegas time) Claude, Codex and Antigravity (agy) always have the same permissions, as one unit (Anthony: "Claude, Codex, and AGY should always have the same permissions as if they are one unit"): each may merge and may decide releases and hosted migrations, with the release lock and the same limits. Data moves, restores, deletions and full suites keep their own approval rules.
- Self-service signup is enabled. New accounts start Unassigned to age category, group, and unit; authorized leaders assign placement (a group, with an optional unit).
- Target Supabase project `otecqlkqirncotytbfns` and validate the `https://lvz.app` origin.
- Keep private emails, member records, credentials, Auth tokens, and secrets out of Git, logs, screenshots, and exports (the encrypted nightly backup above is the one exception). The owner chooses his password, and account activation uses real organizational labels.
- Store production credentials in provider stores and personal credentials in Apple Passwords or macOS Keychain.
- Prefer included plans; share an estimate if a requested change introduces new paid services.
- Report which tests ran and which deployment was verified, noting when checks are synthetic versus real hosted member transactions.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
