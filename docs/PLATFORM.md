# Platform: setup, release and checks

How LV Zion Official is hosted, released, signed into and tested. Module details live in each module's guide (see the [documentation index](README.md)); owner decisions are in [PRODUCT-DECISIONS.md](PRODUCT-DECISIONS.md).

## Targets

| What | Value |
|---|---|
| Website | https://lvz.app (`www.lvz.app` redirects to it). Domain, DNS and TLS were set up on 2026-10-14; do not register the domain again. |
| Vercel | team `lvzion`, project `lvzion-official` (`prj_4icc6S1jw8OVKWD9AOI1oiB5fwYe`) |
| Supabase | project `otecqlkqirncotytbfns` (Las Vegas Zion) |
| Code | `lovelaceaml-hub/lvzion-official`, Next.js 16 on Node 24 |

The app is self-contained (AGENTS.md, Anthony 2026-10-16): its own routes, data and schedules, starting empty. Older LV Zion apps and their databases are separate and untouched; the only approved outside read is the Study Rooms lobby feed for Church Display, described in AGENTS.md.

## Releasing

- Automatic Git deployments are off (`vercel.json`). No previews unless asked for. Use the [staged production release gate](#staged-production-release-gate) for approved releases.
- `vercel.json` also schedules two daily jobs, both authorized by `CRON_SECRET`: `/api/talk/maintenance` at 10:30 UTC and `/api/concert/outreach` at 17:00 UTC. The database runs its own scheduled jobs: Talk scheduled posts (every minute), the phone notification sender, Worship Duty cover requests and concert emails still waiting (every five minutes), Mother's Love notices and the Talk weekly post (hourly).
- Schema: hosted and repository migration versions differ. Before any SQL, read the [migration ledger](HOSTED-MIGRATION-LEDGER.json), apply only pending, tested migrations, then record them there. Never replay applied `CREATE` statements, never run a blind `db push`.
- Concert invitation notes, Media Team, and platform cron receipts have historical hosted versions recorded in the ledger. Their restored SQL files are for clean schema construction and recovery. On an existing database, use the original hosted versions to identify them as applied.
- Backup: an encrypted copy of the database, sign-in records and stored files goes to Anthony's Google Drive every night and is restored into a throwaway database as a check ([BACKUP.md](BACKUP.md)).
- Rollback: redeploy a verified earlier build that matches the current schema, or switch a module off with its flag. Keep member, account, grant and audit history; never drop tables or restore unapproved defaults as a shortcut. To pause enrollment, use the app's enrollment controls and the production signup and email switches; never erase enrolled members or audit data. Recheck sign-in, signup and the affected routes afterwards.
- Report synthetic checks, real signed-in hosted transactions and physical-device checks separately. A passing build is not a physical-device or real-member check.
- No purchases, paid overages, roster imports or widened grants without Anthony's approval. External security review was waived by Anthony on 2026-10-14; tests and access controls were not.

### Staged production release gate

Before step 1, take the [release lock](https://github.com/lovelaceaml-hub/projects-index/blob/main/docs/SHARED-OPERATIONS.md#6-releasing-from-the-cloud), an issue in the private `projects-index` repository. One release runs at a time, whichever AI does it. Close it after step 5.

1. Under [AGENTS.md](../AGENTS.md), obtain approval for this production release and any hosted migration: the decision of the main chat of Claude, Codex or Antigravity. All three have the same permissions. A merge, build pass, or prior release approval is not an approval. Record the exact clean candidate SHA, previous production deployment ID, and the proposed migrations in the release notes. Check the focused tests, build, [migration ledger](HOSTED-MIGRATION-LEDGER.json), compatibility with the live build and rollback, and included usage before any hosted action.
2. Before building a candidate, search the existing project deployments for the exact source SHA and target environment. If one is already Ready, immutable, verified to have the same source, build inputs, configuration and applicable production environment, and has not been superseded by a required rebuild, reuse that candidate and repeat the same release gates below. A matching SHA alone does not prove matching build inputs. If the deployment is still building, inspect that attempt instead of starting a duplicate. If it failed, inspect the failure and correct its cause before a retry. Record the reused deployment ID or the reason a new build is necessary (changed configuration, stale/incompatible build, failure, or missing identity). Never reuse an unrelated preview, skip a required test, or bypass release approval. If the candidate is already active on both production aliases, confirm and record its status rather than redeploying it. In the existing `lvzion/lvzion-official` project, after approval, when a fresh candidate is justified, use [`vercel deploy --prod --skip-domain`](https://vercel.com/docs/cli/deploy#skip-domain) from that exact clean checkout. Inspect the returned deployment in the signed-in Vercel project: confirm Ready, Production, matching source SHA and immutable deployment ID/URL, and that both live aliases still target the prior release. A branch alias or preview is not this candidate. If identity or compatibility cannot be verified, stop.
3. Run `node scripts/check-release-smoke.mjs --staged <exact-deployment-origin>`. This anonymous GET-only smoke checks /install, /sign-in, public study-room and announcement feeds, and Media Team's logged-out redirect; it logs no response bodies or redirect URLs. It doesn't authenticate a member, exercise mutations, or establish the deployment's identity. A protection screen is not a pass: preserve Vercel protection and verify the same GETs on the exact candidate using authorized Vercel access with no LVZ app login, or hold promotion. Never create a share link, bypass token, or test email for this gate.
4. Complete relevant feature-specific checks for the exact candidate, and document any checks not exercised. Before [promoting the same production deployment ID](https://vercel.com/docs/deployments/promoting-a-deployment), recheck approval and that the production aliases haven't moved since staging. Do not rebuild from Preview or change global project settings. If the tested build fails any required check, do not promote.
5. After promotion, confirm both production aliases belong to that deployment in Vercel. Run `node scripts/check-release-smoke.mjs --production`, including the www-to-canonical redirect, and recheck affected routes. Then start the [Live check](#signed-in-check) for the signed-in pages and phone-size screens. Record SHA, deployment ID, route checks and uncovered cases in [HANDOFF.md](HANDOFF.md) and reconcile the migration ledger. On regression use the verified schema-compatible rollback path above; a code rollback does not undo SQL.

### Cloud release build

The [Staged release build](../.github/workflows/release-staged.yml) workflow does steps 2 and 3 on GitHub instead of Anthony's Mac. Start it by hand on `main` with the full commit. It lists the database changes the commit still needs, builds with `vercel deploy --prod --skip-domain`, confirms lvz.app still serves the same deployment, and runs the staged checks. It never promotes. After the release is approved, promote that deployment ID with the Vercel connector and continue at step 5.

**Working since December 23, 2026.** Anthony approved the access that day. The [first run](https://github.com/lovelaceaml-hub/lvzion-official/actions/runs/51454973471) built `fbe30c48` in under a minute, all 36 staged checks passed, and lvz.app stayed on its earlier deployment. No Vercel key is stored. Two Vercel settings allow it, both limited by exact claims to this one workflow file, on `main`, started by hand:

| Setting | What it allows | How to undo |
|---|---|---|
| OIDC policy `lvz-staged-build` (`pol_c03f80ee-d7fa-49c9-b96e-79fd5bc82bab`) | The `deploy` command on `lvzion-official` only | `vercel oidc-policies delete pol_c03f80ee-d7fa-49c9-b96e-79fd5bc82bab --scope lvzion`, or Team settings, Build and Deployment, OIDC Policies |
| Trusted source "Staged release build checks" | Opening protected production builds of this project with GitHub's short-lived identity | Project settings, Deployment Protection, Trusted Sources, remove it |

- **Treat a change to this workflow like a change to production.** Vercel gives the `deploy` command read and write access to deployments, so the rule alone does not stop a build from going live. `--skip-domain` in the workflow does, and `tests/platform/release-staged.test.ts` fails if it is removed.
- Renaming or moving the workflow file breaks both settings until their `workflow_ref` claim is updated.
- The trusted source is set with `PATCH /v1/projects/{id}/trusted-sources` and a body of `{"trustedSources":{"oidcProviders":{...}}}`. The older project update call answers 404.
- Without these settings, build from the Mac as in step 2.

Database changes already run from the cloud: the Supabase connector's `apply_migration`, one file at a time, after the same approval, then the [ledger](HOSTED-MIGRATION-LEDGER.json). Large files that time out there still go through the Supabase CLI.

### Private details check

This repository is public. [Private details check](../.github/workflows/private-details.yml) reads the lines each pull request adds and fails on emails, phone numbers, Zoom meeting links, Signal group ids, titled names (such as `S. Leah`), secrets, and file types that often hold member data. The log names the file, line and kind, never the text. `worship-duty-app` and `study-room-scheduler` call the same file, so change the patterns only here.

- Read everything: `node scripts/check-private-details.mjs --all`.
- A made-up name in a test: add the first name to `.github/private-check-names.txt`. Never add a real member's name.
- Another wanted match: end the line with `private-check: allow <reason>`.
- Limits: it runs after the push, so a real detail is already public on that branch and must be removed from its history too. It does not read pictures, spreadsheets, commit messages or author addresses, and it cannot know a real name written without a title. A failure does not block a merge by itself.

## Accounts and sign-in

- The front door is sign-in (username or email plus password). Self-service signup is on: it needs a confirmed email and creates exactly one member who is **Unassigned** (no age category, group or unit). Authorized leaders then place the member (group, optional unit) or decline the signup; history is kept.
- After signing in, a member returns to the app they were opening, or lands on Home. `lib/sign-in-return.ts` holds the fixed list of this app's own apps; sign-in accepts a name from that list (`/sign-in?continue=study-rooms`), never an address. A new app with its own page is added to that list.
- **First time here?** (`/sign-up`) asks for first name, last name and email only, and emails a link. The password (6 to 128 characters, Anthony's minimum) is chosen after the link is opened. Existing names are never split automatically. Flow and suggested matches: [accounts guide](accounts/README.md#first-sign-in).
- Each signup uses a single-use, email-bound ticket that expires after five minutes; the Supabase "Before User Created" hook rejects signups without one. Rate buckets and bot protection guard the form; bot protection is BotID Basic only, with paid deep analysis off. Sign-in links are sent by the app through Resend, so the plan's daily limit applies, not the Supabase email rate (30 per hour; do not raise it silently).
- Confirmation tokens stay in the URL fragment and need a deliberate POST, so a page load or an email scanner cannot confirm an account. Supabase's own confirmation template is only a fallback; it is the `mailer_templates_confirmation_content` setting (`scripts/configure-signup-email.mjs` sets it; local tests use the same template).
- Auth email goes through Resend from `auth.lvz.app` on the free plan with overages off (100 emails a UTC day and 3,000 a month in total; the provider refuses everything at 200 a day). Mass email leaves room for sign-in links ([how](concert/README.md#scheduled-guest-messages-and-the-experience-survey)); concert mail can use `events@lvz.app`. There is no receiving mailbox for @lvz.app. Verify DNS, SMTP/TLS and delivery before changing email readiness.
- The owner: one privately designated person confirmed their own email and chose their password. A singleton bootstrap receipt (`scripts/bootstrap-foundation.mjs`, an operator tool with no web endpoint) prevents a second owner. The owner may stay Unassigned. Never put the owner's identity in Git.
- Since 2026-10-24 every signed-in member with an enabled account can open every approved app; see [Organization workflow](ORGANIZATION-WORKFLOW.md) for placement and leadership.

## Members, apps and the frame

- Members are durable person records separate from Auth accounts. Organizational, department, technical and module roles are separate; none implies another. Consequential changes go through audited, idempotent database commands that take the actor from the verified session, never from the browser.
- Private tables live in `app_private` and other private schemas with row level security and no browser table grants; public wrappers are `SECURITY INVOKER`. Do not expose `app_private` through the API.
- Apps are rows in `app_private.app_modules`, draft until approved. Use `app_private.module_allowed` for use and `app_private.module_manager` for management in every module, including new ones; the owner is manager everywhere through `app_private.is_owner()`.
- Home (`/members`) shows the member's week (calendar and activities from approved apps), notifications and up to eight favorite apps. `/modules/<key>` checks access before rendering.
- One shared frame (`components/app-frame.tsx`) draws the header and the dock for every page; modules never draw their own. Design rules: [design contract](design/LVZ-DESIGN-CONTRACT.md).
- **Module sign-up point** (one app plan hm-p02): the frame, the sheep and Little never import a module's code. A module plugs in by writing a `FrameModule` (`lib/frame/registry.ts`) in its own folder, today its sheep alerts, and adding one line to `lib/frame/modules.ts`. Sheep colors and ordering live in `lib/frame/sheep.ts`, window events in `lib/frame/events.ts`, Little's chat client in `lib/assistant/client.ts`. `tests/frame-registry.test.ts` fails if a frame file imports module code.
- **One Apps sheet** (hm-p04): `components/app-switcher.tsx` is the only Apps sheet. The header's Apps button opens it on every page, Home opens it with `openAppsSheet()` (`lib/frame/events.ts`), and an address ending `?apps=1` opens it on arrival. It pins and orders favorites through `/api/members/experience/favorites` and tells Home with `FAVORITES_CHANGED`. The concept preview passes fictional `sample` apps to the same sheet.
- **My Week and the sign-up point** (rest of hm-p02, decided 2026-12-18): a module reaches My Week, Home, the calendar link and reminders by writing `app_private.module_activities` rows (all-day rows allowed); nothing else is needed. The direct Worship Duty, cover, Morning Prayer and Contacts loads in `lib/my-week/use-my-week.ts` stay because they carry actions those modules own.
- **Count on the sheep** (hm-s01): Home publishes only the number of Needs you rows (`lib/frame/needs.ts`, this tab's session storage, shown for 30 minutes); the sheep shows it on every page and reads no app for it.
- **Owner app switches** (hm-p03, Anthony's hm-d03 answer a): `app_modules.status` is draft, approved (Open), paused or retired. Only the owner changes it, in **Settings › Open, pause or retire apps** (`/settings/apps`, `public.module_switch_command`), with a reason of 5 to 300 characters logged as `module.switch` in `app_private.audit_events`. Paused and retired close the module for every member and manager because `module_allowed` and `module_manager` need approved; records stay. Public, signed-out paths (the Church Display TV snapshot, Concert and Mother's Love public pages) do not read `app_modules.status` and keep their own switches; a module that wants its public side to follow the switch checks the status in its own public function. Use this instead of a migration to open, pause or retire a module.
- **Signed-out frame**: every page that is not public or immersive asks `/api/members/avatar` who is signed in. Outside the member pages (an unknown address, for example) the member bar, drawer and Little wait for a confirmed member; a signed-out visitor sees Sign in. `tests/browser/app-frame.spec.ts` covers both cases.
- Fictional preview routes (`/member-preview`, `/roster-preview`, `/enrollment-preview`, `/experience-preview`, `/display-operations-review`) use in-memory examples only and are what the browser tests drive. In production the first four redirect to sign-in (`proxy.ts`) and the display review returns not found. Never treat their content as real.

### Search

The header search covers the whole app (plan choice tk-d19 a, "Yes, everything you can see"). The drawer filters apps and Little chats itself and asks `POST /api/search` for the rest, which calls one database read, `public.app_search` (`supabase/migrations/20261226010000_app_search.sql`, live since December 24, 2026).

- **Finds:** people in the member's own group and, for leaders, the members they manage; the announcements the member's own list shows; messages in the member's Talk spaces; published services from yesterday to 90 days ahead; songs for presiders, song editors and the owner. Each kind uses the same access rule as its own page, inside the database.
- **Never finds:** Contacts, prayer and care requests, student notes, Mother's Love senders, room bookings and lyrics. Add a new kind only with the page's own access rule and a case in `tests/search/app-search-database.test.ts`, which checks that an outsider finds nothing.
- **Privacy:** the words travel in the request body, so they are not in addresses or logs, and nothing is stored.
- **If the read is unavailable** the drawer still searches apps and chats and says so. Undo: `scripts/rollback/app-search.sql`.

## Install and offline

`/install` explains adding the app to a phone's home screen; the manifest and icons are generic. The service worker is opt-in from that page (or from Settings › Notifications, which registers it for phone notifications) and caches only `/offline.html` and three icons. Its `push` handler shows the text it receives and its `notificationclick` handler opens only lvz.app pages. Member pages, API and Auth responses are never cached and are sent private, no-store.

## Settings

Names only; values live in Vercel and Supabase, never in Git. `.env.example` lists the local ones.

| Setting | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | Database connection (the secret key is server only) |
| `LVZ_MEMBER_SYSTEM_ENABLED`, `LVZ_PRODUCTION_ACTIVATED`, `LVZ_DATABASE_ENV`, `LVZ_APP_ORIGIN`, `LVZ_SUPABASE_EXPECTED_REF` | Production activation: all must match lvz.app and the project above, on Vercel production (`lib/runtime-config.ts`) |
| `LVZ_SELF_SERVICE_SIGNUP_ENABLED`, `LVZ_SIGNUP_DELIVERY_VERIFIED`, `LVZ_SIGNUP_CAPTCHA_VERIFIED`, `NEXT_PUBLIC_LVZ_HCAPTCHA_SITE_KEY` (sign-in on hosted test copies only), `LVZ_BOT_PROTECTION_ENABLED`, `LVZ_RATE_LIMIT_SECRET` | Signup and abuse protection |
| `LVZ_EMAIL_DELIVERY_ENABLED`, `LVZ_SMTP_HOST`, `LVZ_SMTP_PORT`, `LVZ_SMTP_FROM`, `LVZ_SMTP_USER`, `LVZ_SMTP_PASSWORD`, `LVZ_TEST_EMAIL_ALLOWLIST` | Mail |
| `LVZ_WORSHIP_DUTY_ENABLED` | Worship Duty on in production |
| `WORSHIP_SONG_INGEST_TOKEN`, `WORSHIP_SHEET_EXPORT_TOKEN` | Let the Signal song tool add songs and the duty Sheet copy the schedule. Each is off when unset; both stay unset until the [Worship Duty switch](worship-duty/SWITCH-RUNBOOK.md) |
| `LVZ_CONCERT_TOKEN_SECRET`, `LVZ_CONCERT_SETUP_PIN`, `LVZ_CONCERT_SMTP_PASSWORD`, `LVZ_CONCERT_SHEET_WEBHOOK`, `LVZ_CONCERT_ATTENDANCE_SHEET`, `LVZ_CONCERT_PROMO_URL`, `LVZ_CONCERT_PROMO_POSTER_URL`, `CRON_SECRET` | Concert tickets, account setup, mail, sheet sync, film and the outreach cron |
| `LVZ_QR_STATION_PIN` | Lobby check-in stations (also needs the concert token secret) |
| `LVZ_PUSH_ENABLED`, `LVZ_VAPID_PUBLIC_KEY`, `LVZ_VAPID_PRIVATE_KEY`, `LVZ_PUSH_DISPATCH_SECRET` | Phone notifications (on in production; off unless all three are set; [notifications guide](notifications/README.md)). The database wakes the sender with the Vault secrets `lvz_push_dispatch_url` and `lvz_push_dispatch_secret`, which must equal `LVZ_PUSH_DISPATCH_SECRET` |
| `LVZ_CALENDAR_LINK_ENABLED` | Members' private calendar links at `/api/calendar/<code>.ics` (on in production; off unless `true`) |
| `LVZ_WORK_MISSION_TEAMS_ENABLED` | `true` selects separate Brothers and Sisters schedules. Keep the hosted series configuration aligned when rolling back. See the [Work Mission guide](morning-prayer/README.md). |
| `LVZ_HOME_MANAGE_V1` | `true` enables Home and Manage v1 on the member routes. On in production; off when unset. See the [Home and Manage approval and checks](design/home-manage-preview/README.md). |
| `LVZ_TALK_V2_ENABLED` | Enables the Talk layout, Settings and Activity. On in production; off when unset. Home Activity requires both this and Home v1. |
| `LVZ_GROUP_PRAYERS_ENABLED` | Enables shared prayer history and replies after their migrations. On in production; off when unset. |
| `LVZ_TALK_MODERATION_ENABLED` | Enables reports and case review after the reporting migration. On in production; off when unset. |
| `LVZ_TALK_PUSH_ENABLED` | Allows Talk delivery only with the separately enabled shared sender and reviewed database producer. On in production; off when unset. See [delivery and rollback](notifications/README.md). |
| `LVZ_ROOMS_TV_SOURCE` | `lvz` makes the Church Display rooms slide show lvz.app's own bookings; unset keeps the public lobby feed. Needs migration `20261216200000` |
| `LVZ_BULK_INVITES_ENABLED` | `true` shows **Invite several members** in Manage › Access. On in production since December 21, 2026. Unset or anything else hides it. Sending to real people still needs Anthony's yes. The fictional previews always show it |

## Checks

Home and Talk have independent server switches, both on in production. Focused CI runs the Home Activity browser spec against the original navigation and again with both switches enabled on loopback. The separate Activity harness tests the page and its API with fictional recipients in both Talk modes. Run that harness alone with `node scripts/test-talk-activity-browser.mjs`. These checks do not enable any hosted features.

Use Node 24 and `npm_config_cache=/tmp/npm-cache`. Run the focused checks for the change; a full suite (`npm test`, `npm run test:db`, all of `npm run test:browser`) needs Anthony's explicit approval for that run (rule of 2026-10-17).

GitHub runs the same split (plan decision ss-d04, 2026-12-17). Every pull request runs **Application checks** (`.github/workflows/check.yml`), which calls `node scripts/focused-checks.mjs`: the type check and build, four quick runtime smoke tests, and only the unit, database and browser tests (and module harnesses) of the areas whose files changed. A database migration runs the `*-database` tests of the areas it names, not `npm run test:db`, which stays in the full suite. A pull request that only touches Markdown, text or picture files still reports Application checks, but skips dependency installation, building and tests; other files under `docs/` (such as the concert Apps Script receiver) still select their tests. The planner must succeed before dependency installation can be skipped. New PR revisions cancel superseded checks for that same PR; separate PRs and approved full suites keep their own runs. Run `node scripts/focused-checks.mjs --base origin/main` to see the plan for your branch, or add `--run` to run it. The full suite runs only from **Full suite (approved run)** (`.github/workflows/full-suite.yml`): Actions, Run workflow, tick `full_suite_approved` and paste Anthony's words and the date, once per approved run. It never starts from a push, pull request, merge or schedule.

| Command | What it runs |
|---|---|
| `npm ci --ignore-scripts` | Install from the lockfile |
| `npm run build` | Type check, then the Next.js production build. It runs no tests. |
| `node --experimental-strip-types --test tests/<file>.test.ts` | One unit or PGlite database test file |
| `npx playwright test tests/browser/<file>.spec.ts` | One browser spec; Playwright starts its own loopback server on port 3017 (`LVZ_BROWSER_TEST_PORT`) with the member system and signup switched off |
| `npm run test:morning-prayer:browser`, `npm run test:morning-prayer:races` | Work Mission harness and two-connection PostgreSQL races |

Real local Auth stack (local Supabase Auth, PostgREST, PostgreSQL and a mail sink that only accepts `example.invalid`). It needs a non-root Linux x64 or Mac arm64 machine, `initdb`, `pg_ctl`, `createdb`, `psql`, `python3` and curl on PATH, free ports 3000, 3001, 54321, 55436, 9999 and 1025, a fresh `/tmp/lvz-integration` and a production build (`npx next build`). It refuses hosted targets.

```sh
node tests/integration/start-stack.mjs                      # add LVZ_SIGNUP_INTEGRATION=true for signup tests
LVZ_INTEGRATION_DIR=/tmp/lvz-integration node scripts/test-auth-integration.mjs
LVZ_INTEGRATION_DIR=/tmp/lvz-integration node scripts/test-signup-integration.mjs
node tests/integration/stop-stack.mjs
```

The signup hook test also needs `LVZ_SIGNUP_HOOK_INTEGRATION=true` when starting the stack. The suites change their fixtures, so start a fresh stack for each run. Keep `/tmp/lvz-integration` private and out of Git. Worship Duty has its own stack; see its guide.

Roster rehearsal (never imports anything; never commit a real roster): `node --experimental-strip-types scripts/roster-preflight.mjs roster.csv authorized-context.json`. Exit 0 means ready for review, 2 means rows need review, 1 means invalid input.

## Failure log

The server writes its own lines about failures to the Vercel runtime log (one failure can leave up to three, one per source), each starting with `lvz-failure` and followed by JSON. Search the log for that word. Sources: `supabase` (a database, storage or Auth call that failed: service, function or table name, status, code), `reply` (an API answer of 500 or more: status and the app's own code) and `request` (an uncaught error: route pattern, error name, digest). These lines never carry a name, email, message text, token, query or file path (an error's own message is kept only for TypeError, ReferenceError and RangeError, scrubbed); `lib/failure-log.ts` strips them and `tests/platform/failure-log.test.ts` checks it. Refusals a member causes (wrong password, no access) are not failures and are not logged. Two things are outside these lines and unchanged: Vercel's own request log shows the address of every request, and Next.js prints an uncaught error itself. `app/error.tsx` and `app/global-error.tsx` are the crash pages.

## Crowd check

`scripts/home-crowd-check.mjs` measures the database side of many members opening Home at once. It builds a disposable local PostgreSQL (never a hosted one) with 75 fictional members, runs the eight Home reads one at a time, all at once through a 15-connection pool, and spread over three minutes, and prints JSON. It needs `initdb`, `pg_ctl`, `psql` and `pgbench` on PATH and must not run as root (`runuser -u postgres -- env PATH="$PATH" node scripts/home-crowd-check.mjs`). `--without <migration file>` leaves one migration out for a before and after. Result of 2026-12-23 on 2 cores, without and with `20261225020000_talk_home_reads_fast.sql`: one Home open 502 ms and 192 ms; all 75 at once 4,498 ms and 1,245 ms each (22.5 s and 6.2 s for everyone); spread over three minutes 493 ms and 121 ms. The member list read (`member_workspace`, about 160 ms) is now most of what is left.

## Read cost guard

`tests/platform/read-cost-database.test.ts` is the speed test that runs before merge on every database change (`scripts/focused-checks.mjs` selects it whenever a migration or the ledger changes). Time is too noisy to test in a disposable database, so it counts something exact: how many times each member read calls the private helper functions, on a fictional church about the size of the live one (87 member records, 52 services, over 1,000 duty cells). A read that starts asking a permission question per row jumps by thousands of calls and fails. Each read has two budgets, one for members and one for a Worship Duty manager or the owner, because the owner's account hid every slow read found in December 2026. A new read that takes no arguments must be given a budget or named as not part of a member's pages, or the test fails. The budgets were lowered on December 24 with that day's 20:31 UTC release. To see the numbers: `LVZ_READ_COST_REPORT=1 node --experimental-strip-types --test tests/platform/read-cost-database.test.ts`. The fix pattern when it fails: work out what depends only on the member once per read, or pick the possible rows with a plain lookup first and ask the unchanged rule only for those; prove it with a same-answer test like `tests/worship-duty/worship-manage-once-database.test.ts`. Not covered: reads that need set-up the fixture lacks (Work Mission), and plain slowness that is not permission work (a missing index on a large table); the speed watch below is for those.

## Speed watch

The hosted database already records how long every kind of read takes, with no names or values: `extensions.pg_stat_statements`. Member reads arrive as role `authenticated` with a query that starts `WITH pgrst_source`. Read only:

```sql
select (regexp_match(s.query,'"public"\."([a-z0-9_]+)"\('))[1] as read, sum(s.calls)::bigint calls, round(sum(s.total_exec_time))::bigint total_ms
from extensions.pg_stat_statements s join pg_roles r on r.oid=s.userid
where r.rolname='authenticated' and s.query like 'WITH pgrst_source%' group by 1 having sum(s.calls)>=20 order by total_ms desc limit 40;
```

The numbers only ever grow, so a watcher keeps the last answer and looks at the difference: new total divided by new calls is the average since last time. A read stopped by the 8 second limit is not counted here; it shows in the [failure log](#failure-log) as code `57014`. Limits used by the project's twice-daily run: tell the coordinator when a read with at least 5 new calls averages over 1,000 ms, when any `lvz-failure` line carries `57014` or a status of 500 or more, or when the newest Live check run failed. If a read's calls went down, the statistics were reset: keep the new answer and compare next time. Nothing is stored in the app's database for this, and nothing runs against the live site.

## Known security advisor findings

The Supabase advisor reports "RLS enabled, no policy" on private tables (intended: they are reached only through checked functions), warnings for `authenticated` `SECURITY DEFINER` functions in enrollment and Church Display (each checks the member and permission), and leaked-password protection turned off. These are recorded, not suppressed. Do not open table access or remove checks to quiet the advisor.

## Signed-in check

**Live check** (`.github/workflows/live-check.yml`) runs every morning at 6:17 AM Pacific standard time (and through January 10, 2027, the launch weeks, also at 12:17 PM, 6:17 PM and 12:17 AM, which stop by themselves), and by hand after each release: Actions, Live check, Run workflow. It never runs on a pull request. It runs the signed-out release checks. Then, as each of the two test logins, `scripts/check-signed-in.mjs` asks for the main member pages and their data, checks that Studio and Room use refuse it (an owner or manager tool that opens fails the run) and that search shows it no member, chat or song, and `scripts/check-signed-in-screens.mjs` opens the main screens in a phone-size browser (390 x 844) and looks for page errors, server errors, a missing heading or bottom bar, and sideways scroll. Anthony chose this on December 23, 2026 ("Yes, full phone-size check"). A request that gets no answer, or an answer cut off part way, is tried once more. An error answer from the site (400 and up) is never tried again, and a screen keeps a server error from its first try: before December 23 a failing Worship Duty read passed because the second try, made alone, was quick enough. **Speed limit:** a page or a data read that takes longer than 4 seconds fails (the database stops a member's read at 8). A slow answer is tried once more, because the first request after a quiet spell also starts the server; slow twice fails. Each line of the run shows its time. On a screen, the check waits up to 12 seconds for the screen's own data reads and fails on one that never finishes: reads that outlived the visit used to go unseen. A request with no answer after 15 seconds fails without a second try. Not covered: a data read on a screen that the site refuses (400 to 499), because the test login is refused by design on tools it may not use.

- **The first login** is a member record named "Test login (automatic check)". It is Unassigned with no roles, so it has ordinary member access only and no real group or Talk space. Its address ends in `.invalid`, so it cannot receive mail or reset its password by email. In the app it appears in leaders' Unassigned lists and adds one to the Unassigned count: leave it there, do not place or merge it. Counts of real member use made outside the app must leave out addresses ending in `@check.lvz.invalid`.
- **The second login** is a member record named "Test member" in the archived "Test group" (Anthony, December 24, 2026: "Do it. Complete it"). Its status is `test`, a status no list, count, duty choice, match or notice asks for, so a new screen leaves it out unless someone adds it on purpose. Its group opens only through its own placement. The database refuses to give it a role, a grant or a department, to move it, or to turn it into a real member. It sees what a placed member sees, with its own empty group and Talk space and no unit. It signs in with the password GitHub already holds. Nobody typed or saw one. Migration `20261225060000_test_member.sql`, then `scripts/test-member.sql` once. Undo: `scripts/rollback/test-member-data.sql`, then `scripts/rollback/test-member.sql`. `tests/members/test-member-database.test.ts` compares every read of the owner, pastoral staff, both kinds of leader and a member before and after.
- **No leader login.** A group leader's role opens real members' details across groups: Mother's Love recognitions with their senders, and Study Rooms bookings (a unit leader too). A made-up leader waits until those can be limited.
- **Reads only.** The one search is a POST that saves nothing. The browser stops every request that could save. The one exception is the list reads in Contacts, which use POST. Talk conversations are left out because opening one marks messages read.
- **What it misses:** the sign-in form (the script signs in to Supabase Auth with the login's own password; the form and its protection are unchanged), buttons, saving, what is written in a real group, and Talk conversations. Browser tests with fictional members cover those before a release.
- **Vercel key.** A Protection Bypass for Automation key labelled "lvz.app live check" lets this browser through Vercel's automated-traffic challenges. Whoever holds it can also open unreleased builds, so it lives only in GitHub Actions secrets and is sent only to lvz.app. It is for this check alone: the release steps above still use authorized Vercel access.
- **Privacy.** GitHub Actions secrets: `LVZ_CHECK_EMAIL`, `LVZ_CHECK_PASSWORD`, `LVZ_CHECK_VERCEL_KEY`. The public log shows the name of each check, a status code and a reason, never page content or screenshots. Each run ends by signing out and proving that the old sign-in is refused at once.
- **Switch it off** by disabling the workflow in Actions, setting `enabled=false` on both logins' rows in `app_private.account_links`, and removing the key in Vercel, Settings, Deployment Protection.

## LVZ Studio

The [owner overview](https://lvz.app/studio) shows current module status and aggregate counts. Follow the links to work in the source app. The overview keeps occupied roster labels awaiting a match separate from open duty slots. Copy status shares only the displayed operational summary when the owner chooses to do so.

- `GET /api/studio/summary` runs `studio_owner_summary` under the current member session. The database checks owner access and returns counts and module status. No names, sign-in tokens or meeting addresses belong in this response.
- `GET /api/studio/jobs` reads the last recorded Talk maintenance and Concert outreach results for the signed-in owner. Opening the page does not run the jobs.
- `GET /api/studio/owner` checks access for a temporary browser preview. A supported core page consumes a validated `#lvz-studio` fragment and shows a preview control. Leave the preview to restore the normal page. No permissions, production themes, appointments or record fields are changed. Invalid, unauthenticated and unsupported previews have no effect.
- **Workbench** (`/studio/workbench`, owner only; live since December 24, 2026). It shows a real page at phone, Duo, tablet, computer and TV size, light or dark, as the owner, as a member or signed out, and lets him point at a part, change it, compare, save versions and send the change to be built. Nothing he does there changes the app: every change is a proposal drawn over the page in his own browser.
  - `scripts/studio-map.mjs` reads every page, component, class, shared value and fixed word from the source at build time into `.studio/map.json`, so new ones appear by themselves. `GET /api/studio/map` returns it to the owner.
  - `lib/studio/pages.ts` is the exact list of pages that open there. Only those pages may be framed, and only by lvz.app itself (`frame-ancestors 'self'` in `next.config.ts`). Leave out any page whose opening changes something. The frame is sandboxed without forms or windows, and a clear sheet over it takes every tap, so nothing in the page can be pressed.
  - Drafts, versions and requests are kept in `app_private.studio_items` through three functions that check the owner in the database. Only words written in the app's own source are kept, never what a record says. Undo: `scripts/rollback/studio-workbench.sql`.
  - `POST /api/studio/assist` sends the owner's note, the chosen part's styles and the shared values to the same model as Little. It sends no text from records, and its answer can only suggest styles for the chosen part or a known shared value.
  - `POST /api/studio/viewer` signs the frame in as the made-up member from [Signed-in check](#signed-in-check), and only as that one. No email is sent. The member and signed-out views use a frame with its own cookies (`credentialless`), which Chrome and Edge have and Safari does not. If the frame is not separate, Studio shows nothing instead of the owner's page.
  - Not possible yet: seeing pages as a leader, and the member and signed-out views in Safari.
  - Checks: `tests/studio/workbench*.test.ts` and `tests/browser/studio-workbench.spec.ts`.
- After a page, API route, scheduled job or deep link changes, update the private Studio catalog. Its daily Catalog drift check compares this repository’s main branch with the catalog and fails until they match. Site checks cover every live area with signed-out reads (Studio 1.2.0, December 23, 2026 UTC).
- Keep the desktop plugin private. Review core layout choices against authorized real content and the [design guidance](design/redesign-2026-12/LVZ-APP.md#compact-core-apps). A saved Studio revision is a proposal. Publishing a design still goes through review, a staged build, checks and a deliberate release.
