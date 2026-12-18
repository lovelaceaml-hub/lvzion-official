# Mother's Love (The Words of Mother's Love)

The campaign app rebuilt inside lvz.app (one app plan, build thread A2). Anyone can thank someone with a recognition that names some of the nine expressions; it appears at once unless it has bad language, which holds it for a reviewer. Members find it in Apps, visitors use the public address, and the church TV shows it as a Church Display slide. Nothing here reads from or links to the old site (mothers-love.vercel.app); the old records come over once, by a copy tool, as a named request.

Plan tab: `mothers-love` in the one app plan. Review of the old app: the project's `integration/mothers-love-review.md`.

## Anthony's choices (2026-12-17, plan page)

| Decision | Choice |
|---|---|
| ml-d01 Who can send | Anyone, no account; signed-in members are named automatically with their member name |
| ml-d02 Look | Warm campaign look on the public pages and the TV slide; normal lvz.app look in Manage |
| ml-d03 TV | All 11 screens move into a Church Display slide |
| ml-d04 3D world | Left out; old repo archived |
| ml-d05 Old recognitions | Move everything (copy tool, checked one by one) |
| ml-d06 Old address and printed QR codes | Redirect with no end date |
| ml-d07 Campaign song and chimes | Keep, only while the slide shows |
| ml-d08 Public address | `lvz.app/mothers-love` |
| ml-d09 Reviewers | All group leaders and pastoral staff (plus a manager grant and the owner) |
| ml-d10 Latest recognition on Home | Yes, published recognitions only |
| ml-d11 Only record from switch day | Yes, the old site becomes a read-only reference |
| ml-d12 Returning visitors' hearts | Counts move; a returning visitor could heart once more |
| Suggestions | Yes: share a recognition as a picture, daily waiting count for reviewers, longer slide on service days, Home card, QR poster from Manage, monthly totals to leaders. No: thank someone from a duty, expression of the week, reuse the word list for Our Group posts. |

## Status

| Slice | What | State |
|---|---|---|
| 1 | Public-page kit and the module's records and counting rules | Merged (PR #177), not applied to the hosted database |
| 2 | Public pages and the member page | Merged (PR #183) |
| 3 | Manage and the QR poster | Built |
| 4 | TV slide in Church Display | Not started |
| 5 | Copy tool and one by one comparison | Not started |
| 6 | Home card and share as a picture | Not started |

Switching on is a named request to the project coordinator, in this order: apply the migration, approve the module (`app_modules.status='approved'`), then a manager opens collection in Manage. Until then the module is a draft: nobody can use it, the public pages say it is not open, and nothing can be sent.

## Public-page kit (shared)

Every page that works without sign-in uses the same pieces (plan decision 9 of the lead planner):

- **Bad-language hold**: `app_private.public_text_needs_hold(text)` in the database decides; `lib/public-kit/hold.ts` has the same list so the sender is told up front. A match holds the text for a person; it never blocks, and a reviewer can still publish. No AI reads anything. A unit test fails if the two lists differ.
- **Limits**: `app_private.public_rate_take(scope, key_hash, max)` counts hits per minute. The server only ever passes keyed hashes made with `LVZ_RATE_LIMIT_SECRET` (`lib/public-kit/server.ts`), never a raw address or browser mark.
- **Bot check**: the existing BotID check (`verifyHuman`) for public sends.

## Records (migration `20261218213000_mothers_love`)

All in `app_private`, row security on, no browser grants. Visitor calls are made by the server with its trusted key; member and reviewer calls go through `public.ml_*` wrappers as the signed-in member.

- `ml_recognitions` (sender name, the sending member if signed in, recipient, message, status held/published/hidden/invalid, reason, version, featured, origin public/member/copied), `ml_recognition_expressions`.
- Counting: `ml_contributions` (what one recognition adds, on the Las Vegas day it first counted) and `ml_daily_totals`. The old rules, exactly: held counts 0; publish adds once on its first day; hide keeps the counts; invalidate takes them back once; restore puts them back; an edit changes the counts of the first day, only while it counts; hearts never change totals.
- `ml_hearts`: one per visitor key (keyed hash of a browser mark), one per member account on any device, and the old site's hearts as their own `legacy` kind (they keep counting but cannot be matched to anyone).
- `ml_send_keys`: safe retry for 7 days (the same send key returns the first answer; the same key with different content is refused).
- `ml_review_history`: every reviewer action without names or messages, kept forever. Copied old rows keep the old login id as a reference only and show as "Earlier reviewer".
- `ml_archive`: the old site's permanent archive copy, brought over as is.
- `ml_settings`: Normal, Quiet or Neutral (Neutral empties the feed and stops hearts) and whether collection is open; later the TV slide settings.

Who can do what:

| Who | Can |
|---|---|
| Visitor, no account | Send (named by themselves), read the feed, heart once per browser |
| Signed-in member | Send (named automatically), read, heart once per account |
| Reviewer: any group leader, pastoral staff, a manager grant, the owner | Review inbox, list, detail, Publish, Hide, Invalidate, Restore, Feature, Edit, Quiet/Neutral, insights and report |
| Manager grant or owner | Also open or close collection |
| Owner | Also delete for good (with a reason) |

## Pages and addresses (slice 2)

| Address | Who | What |
|---|---|---|
| `/mothers-love` | Anyone | Newest 100 published recognitions, Show older (100 per tap), hearts, a new check every 10 seconds while the page is open |
| `/mothers-love/send` | Anyone | Name (visitors only), who you are thanking, 1 to 9 expressions, message up to 500 characters, preview, receipt with recent ones. A signed-in member is named automatically. A half-written one stays in the tab across a reload. |
| `/mothers-love/expressions` | Anyone | The nine expressions word for word with their examples |
| `/mothers-love/sharing` | Anyone | Sharing guide rewritten for lvz.app (who sees what, keeping, asking for removal) |
| `/modules/mothers-love` | Signed-in members | The same feed in the app frame with a Send button above the bottom bar; Manage for reviewers |
| `/modules/mothers-love/manage` | Reviewers | Review (waiting ones), All (search, status, expression, order, 50 per page), a recognition's details, hearts by kind, actions and history; Insights (this week from Sunday, this month, all time, last 12 weeks, by expression) and a totals-only spreadsheet for any date range; Settings (open or close sending for managers and the owner; Normal, Quiet or Neutral) |
| `/mothers-love/poster` | Anyone | Printable QR poster that opens lvz.app/mothers-love/send (plan suggestion s08) |

Manage follows the iPhone Duo rule: from 640px the list stays on the left and the open recognition on the right (equal halves below 900px); on a phone, or with Little open beside the page, one pane at a time with Back to the list. Hide, Invalidate, Restore, Edit and Delete need a reason from the list; every action sends the version it saw, so a change made meanwhile by another reviewer is refused and the page reloads it.

API (all answers `no-store`): `GET /api/mothers-love` (public feed), `POST /api/mothers-love/send` (bot check, 120 a minute per network and 10 per browser), `POST /api/mothers-love/heart` (120 per network, 30 per browser), `GET /api/mothers-love/member`, `POST /api/mothers-love/member/send` (10 a minute per member), `POST /api/mothers-love/member/heart` (30 a minute per member), `GET /api/mothers-love/manage`, `POST /api/mothers-love/command`. A visitor's browser mark is a random value in an http-only cookie limited to `/api/mothers-love`; only its keyed hash reaches the database.

Shared pieces touched (one line each): `/mothers-love` is a public route in the app frame, the module style covers it, sign-in can return to `mothers-love`, and BotID protects the public send.

## Checks

- `node --experimental-strip-types --test tests/mothers-love-database.test.ts` (every migration on PGlite with fictional members)
- `node --experimental-strip-types --test tests/mothers-love.test.ts` (catalog wording, hold list parity, contract)

- `npx playwright test tests/browser/mothers-love.spec.ts` (public pages on a phone with fictional answers: feed, Show older, hearts, send with preview and receipt, held notice, draft kept, closed and not-open states, guides)

- `npx playwright test tests/browser/mothers-love-manage.spec.ts` (Manage on the real migrations in PGlite with fictional records: review and publish, reasons, stale version, owner delete, list search, insights, settings rights, the two panes, a non-reviewer, the poster)

All run from `scripts/focused-checks.mjs` when a Mother's Love file changes.
