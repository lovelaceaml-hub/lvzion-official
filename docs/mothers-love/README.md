# Mother's Love (The Words of Mother's Love)

**December 22 UTC.** The [handover is complete](SWITCH-PLAN.md). [Send and read recognitions on LVZ](https://lvz.app/mothers-love). The original site is closed to submissions and redirects its home, recognize and expressions pages. Its archive and TV remain accessible.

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
| 1 | Public-page kit and the module's records and counting rules | Merged (PR #177), applied December 18, 2026 (released with dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn) |
| 2 | Public pages and the member page | Merged (PR #183) |
| 3 | Manage and the QR poster | Merged (PR #185) |
| 4 | TV slide in Church Display | Merged (PR #191; migration `20261218223500_mothers_love_tv`, applied December 18, 2026 (released with dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn)) |
| 5 | Copy tool and one by one comparison | Merged (PR #191), final live copy verified December 22 UTC |
| 6 | Home card and share as a picture | Merged (PR #193): each recognition card has a share button that makes a picture (1080 by 1350, warm look, recipient, message, expressions, no sender) and opens the phone's share sheet or downloads it; the Home card shows the newest published recognition to members only while Mother's Love is live and in Normal mode. |
| 7 | Reviewer notices (s03, s09) | Daily waiting count and monthly totals through the shared notifications, and the waiting count on the sheep (migration `20261219050000_mothers_love_notices`, applied December 18, 2026). See below. |

The module is approved and collection is open on LVZ. Managers and the owner control sending in Manage.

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

## TV slide (slice 4)

The old 11-screen TV is rebuilt as lvz.app's own files in `public/mothers-love/tv/` (renderer, scenes, artwork and the 3D heart; the campaign song is kept out of Git because this repository is public, and is served from the private `display-media` bucket as `mothers-love/campaign-song.mp3` with a signed link; without it the TV runs silently), changed only to read this app: the QR and its caption open lvz.app/mothers-love/send.

- `/mothers-love/tv`: a full-screen page with no app frame. It loads the renderer in a sandboxed frame (scripts only, no network, no same origin), talks to it over a private message channel, reads `GET /api/mothers-love/tv` every 5 seconds and hands it the snapshot once a second with the server's clock. A failed read keeps the last snapshot for up to a minute, then the calm screen shows.
- The snapshot (`ml_tv_snapshot`, service role only): the newest 100 published recognitions (recipient, message, expressions, hearts; never the sender), arrivals published in the last 15 minutes (each plays its entrance once), this month's days, this week (from Sunday), last week, this month, all time and the week's focus expression with its goal (least used last week; goal is one above the fourth highest of the others). Quiet and Neutral carry no recognitions; a draft module shows the calm screen.
- The campaign song plays softly while the page is open, which inside Church Display is only during the Mother's Love turn (ml-d07), and stops in Quiet, Neutral or when the TV is unavailable. A browser that blocks sound starts it on the first tap or key.
- Church Display: `?welcome=<id>` still plays a just-published recognition's entrance, and the display still jumps to the Mother's Love turn when a new one is published. After the switch both read this app's records (`lib/server/mothers-love-feed.ts`).
- TV settings in Manage, Settings, TV: which screens show, their order and seconds (12 to 180, at least one on), motion (Calm, Standard, Lively, Still), pause new arrivals, hold the current screen. Reviewers read them; a manager grant or the owner changes them (`ml_tv_command`, version checked, safe to repeat).
- Framing: `/mothers-love/tv` and its renderer send `frame-ancestors 'self'`; every other page keeps `'none'`.

The native slide is live in Church Display. The campaign song was copied to private display storage. Release checks completed all 11 screens without audio or feed failures. The physical TV and phone checks are outstanding. Church Display can use a longer slide duration around services.

### Live check, December 23, 2026 UTC

Checked against production `bf831dbd` without sending anything:

- The public feed, Send, guides, poster and sign-in pages fit six phone and Duo sizes in light and dark, with no side scrolling, browser errors or undersized controls. This was Chromium emulation, not a phone.
- Show older reached all 495 published recognitions. Send kept its draft, picks and preview while folding and after a reload. Share made the picture without the sender. The old home, recognize and expressions addresses redirect.
- The TV and its song played for a minute at 1920 by 1080, and Church Display handed over from the video to the campaign. No failed requests.
- No recognition or heart had been sent on LVZ since the switch, so the first genuine one is still to be watched from sending to the TV.
- Two faults were found and fixed after this check: unfolding or turning the phone lost the card being read and could hide the message field, and a short card's expression labels stretched beside a taller card.
- The owner's signed-in pages were opened read-only at the Duo sizes: Recognitions, all four Manage tabs, Church Display, Notifications, Calendar link, Talk and Home. All loaded without side scrolling. Nothing waited in Review, sending was open and the mode was Normal. The native Duo simulator was not run because the Mac was waiting for permission to open it.
- Insights keeps lasting totals (520 recognitions and 1,245 expressions), so they are higher than the 496 stored records. Hearts have no period, so the tile now says all time.

Still needs hardware: Safari on the phone (share sheet, heart, keyboard) and the lobby TV (picture, sound after one tap, a day of running).

## One-time copy (slice 5)

Anthony chose to move everything (ml-d05). The copy is a script, never a migration or app code (AGENTS.md, "One-time data moves"): `scripts/mothers-love-copy/copy.mjs` with its SQL in `scripts/mothers-love-copy/sql.mjs`.

What it moves, keeping every id and time: every recognition (sender name, recipient, message, status, reason, version, featured; origin `copied`, no lvz.app member attached), its expressions, its counting record and the old daily totals (added to any day that already has new ones), every heart as a `legacy` heart (still counted, never matched to anyone), the reviewer history (the old login id kept as a reference only, shown as "Earlier reviewer") and the permanent archive. Not moved: old admin accounts, invitations, paired devices, rate limits and retry keys. Old reason "filter_error" is kept as is.

Steps, each run only after Anthony's yes for that run, asked for by the coordinator as a named request:

1. `export --out <file>` reads the old database in a read-only session (`OLD_DATABASE_URL`, a role that can read the `mothers_love` tables, `sslmode=verify-full`). The file holds real names and messages: it is written owner-only, must be outside the repository, and is deleted after step 4.
2. `counts --in <file>` shows counts only. Expected on 2026-12-18: 496 recognitions, 3,478 hearts, 1,211 expressions (more if people sent since).
3. `import --in <file> --dry-run`, then `import --in <file>` (`LVZ_DATABASE_URL`, one transaction; refuses if anything was copied before). Apply both Mother's Love migrations first.
4. `compare --in <file>` checks recognition fields, expressions, contributions, heart fingerprints and times, review history, archive records and stored day totals. It prints counts only. Exit code 0 means everything matches.

Needs `psql` 15 or newer. Rollback before the module opens: delete the rows with origin `copied`, the `legacy` hearts, the history rows with a legacy reference, the archive, and subtract the old daily totals (or restore the nightly backup).

Switch-day catch-up: `sync --in <newer file> [--dry-run]` brings lvz.app's copied records in line with a newer export (new, changed and deleted ones, hearts, history, archive) and never touches records sent on lvz.app. It stops if removing a copied recognition would remove an lvz.app heart. `compare` must match afterwards, including all copied fields and the stored day totals with lvz.app’s own contributions. Rollback after the switch: `export-back`, `import-back` and `compare-back --baseline <baseline-file>` restore and verify what lvz.app took. Use the frozen old-site export from before the first copy-back attempt as the baseline. Both comparisons report counts only. Side-by-side checks, switch day and rollback, step by step: [SWITCH-PLAN.md](SWITCH-PLAN.md).

The December 21 first copy and December 22 00:45 UTC final comparison matched the source. The final readback found 496 recognitions (495 published), 1,211 expression selections, 3,492 hearts, 496 contributions, four moderation actions, 62 daily totals and zero archive records. The final comparison found no differences.

## Reviewer notices (s03, s09)

Migration `20261219050000_mothers_love_notices` (needs `notification_channels` first). Counts only: no names or messages, and no AI.

- **Each morning** from 7 AM Las Vegas, while recognitions wait in review, every reviewer (group leaders, pastoral staff, a manager grant, the owner) gets one review notice for the day. It shows in Home (Needs you, or the To review card for managers) and, if they turned on Review queues, on their phones with the generic line "An item waits for your review in Mother's Love." It comes as soon as one is held (after 7 AM), is marked read as soon as nothing waits, shows again if more arrive that day (without a second phone message), and a new day's replaces the old one.
- **Each month**, in its first week from 7 AM, reviewers get last month's totals as an announcement, for example "January: 5 recognitions, 10 expressions. Most: Gratitude 4, Greeting 3, Apology 2." Nothing is sent for a month with no recognitions.
- **The sheep** shows reviewers "N recognitions wait for review" until none do, and opens Manage; a review in Manage updates it at once (`lib/mothers-love/frame.ts`, `/api/mothers-love/waiting`).
- `app_private.ml_queue_notices()` does both and can run any number of times; pg_cron runs it hourly as `lvz-mothers-love-notices` where it exists. Undo: `select cron.unschedule('lvz-mothers-love-notices');`.

## Checks

- `node --experimental-strip-types --test tests/mothers-love/mothers-love-database.test.ts` (every migration on PGlite with fictional members)
- `node --experimental-strip-types --test tests/mothers-love/mothers-love.test.ts` (catalog wording, hold list parity, contract)

- `npx playwright test tests/browser/mothers-love.spec.ts` (public pages on a phone with fictional answers: feed, Show older, hearts, send with preview and receipt, held notice, draft kept, closed and not-open states, guides)

- `npx playwright test tests/browser/mothers-love-manage.spec.ts` (Manage on the real migrations in PGlite with fictional records: review and publish, reasons, stale version, owner delete, list search, insights, settings rights, the two panes, a non-reviewer, the poster)

- `node --experimental-strip-types --test tests/mothers-love/mothers-love-tv-database.test.ts` (TV snapshot contents and privacy, focus and goal, Quiet, TV settings rights, shapes and versions)
- `npx playwright test tests/browser/mothers-love-tv.spec.ts` (the renderer shows published ones only, QR, song, Quiet, framing headers)

- `node --experimental-strip-types --test tests/mothers-love/mothers-love-notices-database.test.ts` (waiting notice once a morning to reviewers only, generic lock-screen line, cleared when none wait, monthly totals once, the sheep count)
- `node --experimental-strip-types --test tests/mothers-love/mothers-love-copy.test.ts` (copy rehearsal: fictional old tables, export, dry run, import next to a new day, one by one comparison, never twice, a changed record is caught by id; switch-day catch-up leaving lvz.app records alone; copy-back run twice)

All run from `scripts/focused-checks.mjs` when a Mother's Love file changes.
