# Moving The Words of Mother's Love into LV Zion Official

Build guide, written 2026-12-16 from code and documents only. Nothing was run, no database was opened and no live site was contacted.

- **Source:** `lovelaceaml-hub/mothers-love`, `origin/main` at `437b6d0` (the local checkout is one commit behind). Source paths below start with `ML:`.
- **Target:** this repository at `50aa030`. Target paths have no prefix.
- **Authority:** Anthony decided on 2026-12-16 that this campaign joins LV Zion Official. That replaces the "no other app" rule in `AGENTS.md` for these features. LVZ must still end up self-contained: no calls to the old site, its database or its code once the move is finished.
- **3D world:** retired since 2026-11-11 and left out (see "What to copy, rewrite or leave").

## In short

1. Build it as one LVZ module, with a small set of public pages at `lvz.app/mothers-love`, so people can still share and read without an account.
2. The campaign's records are not in the LVZ database. They sit in a private area of the Supabase project shared with older church apps, so a one-time, owner-approved copy is needed.
3. The TV design moves over almost unchanged (about 3 MB plus a 3.9 MB song, no new packages). The screens, admin and database code are rewritten the LVZ way.
4. Church Display switches from the old website to the LVZ copy with one setting, and the same setting switches it back.
5. The old address stays alive only to forward people, so existing links, QR codes and installed icons keep working.

## What it does today

Roles: **visitor** (no account), **Moderator** and **Owner** (separate admin sign-in). There is no member account and no runtime AI.

| Feature | What happens | Source files |
|---|---|---|
| Home and feed | Latest 100 published recognitions, "Show older recognitions" 100 at a time (up to 10 extra pages), a Share button, refresh without reloading | `ML:src/app/page.tsx`, `ML:src/components/feed/FeedHome.tsx`, `PublicFeedProvider.tsx`, `ML:src/app/api/feed/**` |
| Share a recognition | Sender name, one recipient, one or more of nine fixed expressions, message. Names up to 80 characters, message up to 500. Draft kept in that browser tab. Receipt says published or held | `ML:src/app/recognize/`, `ML:src/components/submission/SubmissionForm.tsx`, `SubmissionFormParts.tsx`, `ML:src/lib/recognition-draft.ts`, `ML:src/app/api/recognitions/route.ts` |
| Sender privacy | The sender's name is stored but shown only to admins. The public sees recipient, message, expressions and date | `ML:database/001_mothers_love.sql`, `ML:src/lib/contracts.ts` |
| Automatic check | Publishes at once unless it contains bad language (or the check fails), in which case it is held. Checked in the app and again in the database | `ML:src/lib/server/filter.ts`, `ML:database/023_hold_bad_language_only.sql` |
| Likes | One heart per browser per recognition, can be removed. A random cookie is kept in the browser; only its SHA-256 hash is stored. Likes do not affect campaign totals | `ML:src/app/api/reactions/**`, `ML:src/lib/server/reactions.ts`, `ML:database/005`, `018`, `019` |
| Nine expressions guide | Exact campaign wording, fixed IDs 1 to 9 | `ML:src/app/expressions/`, `ML:src/lib/catalog.ts` |
| Sharing guide | Plain privacy and sharing advice | `ML:src/app/privacy/` |
| TV | 11 scenes, arrivals, likes total, QR code, optional song and chimes, full-screen kiosk option, reloads itself after a release | `ML:src/app/display/page.tsx`, `ML:src/components/display/color-polish-host/`, `ML:src/components/display/color-polish/renderer.tsx`, `ML:public/color-polish/` |
| Quiet hours for reads | Pacific time: none from midnight to 7:00; fast on Saturday 9:00 to 22:00 and Tuesday 18:00 to 22:00; every 10 minutes otherwise | `ML:src/lib/polling-schedule.ts` |
| Admin: overview and review inbox | Counts, held items, publish or hide | `ML:src/components/admin/admin-overview.tsx`, `review-inbox.tsx` |
| Admin: recognitions | Search, filters, sort, 50 per page; edit, publish, hide, restore, mark invalid, feature. Permanent delete is owner only. Edits check the version so two people cannot overwrite each other | `recognition-manager.tsx`, `recognition-detail-page.tsx` (same folder) |
| Admin: TV controls | Motion, pauses, quiet and neutral modes, sound, scene order, length and on/off, sample preview. Opening and closing the campaign is owner only | `display-controls.tsx`, `color-polish/`, `display-controls/` (same folder) |
| Admin: insights | Week, month, all or custom dates; CSV of totals only, never names or messages | `insights.tsx` (same folder) |
| Admin: access | Invite and remove moderators, set password, sign in | `settings-access.tsx`, `admin-shell.tsx`, `ML:src/app/admin/{login,set-password,mfa}` |

Counting rules to keep: hiding keeps the totals; marking invalid subtracts once; restoring adds back once; editing expressions adjusts the difference; days are Los Angeles days and weeks begin on Sunday. Permanently deleting a valid recognition keeps its contribution to the totals.

### Where the data lives

- The project reference in the source is `cvuwdlmlukepwfffpgdu` (us-west-1). `church-data-backup/scripts/sources.mjs` names the same reference `supabase-preaching`, and that repository calls it `lv-preaching`. It is **not** LVZ's project `otecqlkqirncotytbfns`.
- It is a shared database. The same backup file lists it as serving the old LV Zion app, LV Mission, Mother's Love, Bible Study Tracker and Academy Quiz. Campaign data is in its own private schema, `mothers_love`. If it is missing from a list of projects, the likely causes are its name (`lv-preaching`) or a different Supabase organization. Which one was not verified.
- The app connects straight to Postgres with a restricted login and calls `public.ml_*` functions. Supabase's own client is used only for admin sign-in.
- `ML:docs/HOSTING-DECISION.md` records the Free plan and the choice to share.
- The last recorded counts (2026-11-11, `church-data-backup/docs/RESTORE-REHEARSAL.md`) were 465 recognitions, 1,138 expression choices, 3,253 likes, 51 daily total rows and one admin. A restore rehearsal of those tables matched.
- **Cross-dependency:** other apps, including the Bible Study Tracker, depend on this project. Finishing this move is not a reason to pause, delete or change it.

### Which TV design is live

**Color Polish** (`color-polish-v6`) is live at `/display`. It is plain JavaScript, CSS, Canvas and a little WebGL2, inside a locked-down iframe. It uses no library.

| Part | Size |
|---|---|
| `ML:public/color-polish/assets/` (18 PNG files) | 1.85 MB |
| `ML:public/color-polish/scenes/` (26 files; the heart model alone is 603 KB) | 1.0 MB, about 0.48 MB compressed |
| `ML:public/color-polish/core/` (11 files) | 92 KB, about 37 KB compressed |
| `renderer.html`, `renderer.css`, `boot.js` | about 64 KB, about 17 KB compressed |
| `ML:public/display/campaign-song.mp3` | 3.9 MB |

Scenes: welcome, garden, featured, calendar, peacemakers, status, expressions, peace in practice, orbit, milestone and live feed. The older `V6DisplayExperience` is only a fallback when Color Polish is turned off or unavailable. `DisplayExperience`, the pairing system and the 3D world are not live.

## What LVZ already has

| Need | State | Target path |
|---|---|---|
| Module name, route and heart icon reserved | Partly: style entry only, no page and no database row | `lib/module-styles.ts` (`/modules/mothers-love`) |
| Sign-in, owner and manager roles | Already there | `lib/server/supabase.ts`, `app_private.is_owner`, `module_allowed`, `module_manager` |
| Module pattern: tables, functions, receipts, member API | Already there; copy Announcements | `supabase/migrations/20261216140000_announcements.sql`, `lib/announcements/contract.ts`, `app/api/announcements/` |
| Public pages without sign-in | Partly: concert, TV and QR are precedents; new paths must be added | `components/app-frame.tsx` (`publicRoutes`, `immersive`) |
| Same-origin checks, small request bodies, private caching | Already there (pass 16384 for this form) | `lib/server/http.ts`, `next.config.ts` |
| Bot check | Already there; new paths must be listed | `lib/server/bot-protection.ts`, `instrumentation-client.ts` |
| Public submit, feed and likes | Missing | none |
| Moderation, totals, insights, CSV | Missing | none |
| TV slide for Mother's Love | Partly: it frames the old website | `components/display-visual.tsx` (`MothersLoveSlide`), `lib/continuous-display/live-contract.ts` |
| "New recognition" jump on Church Display | Partly: reads the old website's API | `lib/server/mothers-love-feed.ts`, `lib/continuous-display/mothers-love.ts`, `components/display-player.tsx` |
| Switch one TV source by setting | Already there as a pattern | `lib/server/rooms-feed.ts` (`LVZ_ROOMS_TV_SOURCE`) |
| QR library | Already there | `package.json` (`qrcode`) |
| Every-minute database job | Missing, and not needed | none |
| Campaign TV design and song | Missing | `public/` is only about 540 KB today |

Avoid a name clash: `/concert/mothers-love.ics` belongs to the concert and is unrelated.

## Recommended fit

Use one module with two doors: signed-in members open it from Apps, and guests use public pages. Both read and write the same LVZ records.

### Access without an account

Today anyone can submit, read and like without an account. **Keep that.** Requiring sign-in would stop guests and everyone scanning the TV code. LVZ already has the precedent: public concert registration, `/display`, `/qr` and the announcements feed. A signed-in member may get their own name filled in, but the server must not attach their member ID. They should be told that managers can see the sender name.

Public access goes only through server routes that call functions granted to `service_role`. Browsers get no direct table or function access, matching `public_*` in the announcements migration.

### Routes

| Route | Who | Purpose |
|---|---|---|
| `/modules/mothers-love` | Signed in | Recognitions, Share, Expressions, Manage |
| `/mothers-love` | Public | Feed and Share button |
| `/mothers-love/share` | Public | Form and receipt |
| `/mothers-love/expressions` | Public | Nine expressions |
| `/mothers-love/guide` | Public | Sharing and privacy advice |
| `/mothers-love/tv` | Public, full screen, no dock | Native TV; keeps `?kiosk=1` and `?welcome=<id>` |
| `/api/mothers-love/{config,submit,feed,feed/older,likes,likes/[id],tv,tv/likes-total,tv/build}` | Public | Narrow public reads and writes |
| `/api/mothers-love/manage`, `/manage/command`, `/manage/report` | Manager or owner | Workspace, changes and totals export |

- Add `/mothers-love` to `publicRoutes`, and `/mothers-love/tv` to the `immersive` check.
- Add the public routes to the module entry in `lib/module-styles.ts`.
- `next.config.ts` sends `frame-ancestors 'none'` everywhere. Add later rules for `/mothers-love/tv` and `/color-polish/:path*` that keep the other two directives and use `frame-ancestors 'self'`. Without this, both the TV renderer and the Church Display slide are blank.

### Tabs inside the 4-tab frame

| Place | Member | Manager |
|---|---|---|
| First tab | Recognitions | Recognitions |
| Left | Share | Share |
| Right | Expressions | Review, with the number waiting |
| More | Sharing guide, TV view | Expressions, All recognitions, TV program, Insights, Sharing guide, TV view |

Share is the one primary action and uses the existing `ui-primary-dock` pill. Signed-out pages use the normal signed-out frame. Do not bring over the source header, admin shell, sign-in, install prompt or service worker.

### Church Display

- Serve the native TV at `/mothers-love/tv` and keep it inside the existing slide's iframe. The song then stops when the turn ends, and the two sets of styles cannot collide.
- Add a small `public.mothers_love_latest()` function, granted only to `service_role`, that returns the newest published ID and time. `latestMothersLove()` keeps its current `{latestId, latestAt}` result and its 10 second cache.
- Add `LVZ_MOTHERS_LOVE_SOURCE`: `lvz` means native, unset means the old site. Follow `lib/server/rooms-feed.ts`: one source at a time, no silent fallback to the other.
- `MOTHERS_LOVE_TV` is a browser constant, so it cannot read that server setting. Have `app/api/display/device/route.ts` send the chosen source as a fixed word (`lvz` or `legacy`), validate it in `live-contract.ts`, and map it to one of two fixed addresses in the browser. The address and the feed then always switch together.
- Include the source in the player's "already seen" key so the switch is not mistaken for a new recognition.
- The slide kind `mothers-love` already exists, so the playlist and its database check need no migration.
- After the settling period, delete the setting, the old address and the old feed reader. That restores self-containment.

## What to copy, rewrite or leave

Sizes are lines unless stated. LVZ has no `@/` import alias and rejects unused variables, so every copied TypeScript file needs relative imports and a strict check.

| Source | Size | Action | Target |
|---|---|---|---|
| `ML:public/color-polish/**` | 3.0 MB | **Copy**, changing only the address check in `core/state.js:81` and the printed address in `renderer.html:60` | `public/color-polish/**` |
| `ML:public/display/campaign-song.mp3` | 3.9 MB | **Copy** once song rights are confirmed | `public/mothers-love/campaign-song.mp3` |
| `ML:public/home-art/**` | 0.1 MB | **Copy** only if the campaign look is kept on public pages | `public/mothers-love/` |
| `ML:src/lib/catalog.ts` | 79 | **Copy** word for word | `lib/mothers-love/catalog.ts` |
| `ML:src/lib/{polling-schedule,visible-poll}.ts` | 106 | **Copy** | `lib/mothers-love/` |
| `ML:src/lib/color-polish/*.ts` | 350 | **Copy**, change the address | `lib/mothers-love/tv/` |
| `ML:src/components/display/color-polish/renderer.tsx` | 445 | **Copy**, change both addresses (`:24`, `:30`) | `components/mothers-love/tv/` |
| `ML:src/components/display/color-polish-host/ColorPolishHost.tsx` | 511 | **Copy and trim**: replace the V6 fallback with a simple calm screen | `components/mothers-love/tv/` |
| `DisplayKioskControl`, `DisplayBackgroundSong`, `DisplayBuildWatch` | 381 | **Copy**, change file and API paths | `components/mothers-love/tv/` |
| `sample.ts`, `sample-fixture.ts` | 973 | **Copy** as fictional test and preview data after checking every name is invented | `lib/mothers-love/` |
| `ML:src/lib/recognition-draft.ts` | 140 | **Copy**, new storage key | `lib/mothers-love/draft.ts` |
| `ML:src/lib/server/{color-polish,validation,filter,time,public-display-admission}.ts` | about 820 | **Rewrite smaller**, keep the rules | `lib/mothers-love/contract.ts`, `lib/server/mothers-love.ts` |
| `ML:src/lib/server/{public-feed,reactions}.ts` | 328 | **Rewrite** to Supabase function calls | `lib/server/mothers-love.ts` |
| Form (`SubmissionForm*`) | 790 plus 1,656 CSS | **Rewrite** with LVZ controls, keep behavior and wording | `components/mothers-love/share.tsx` |
| Feed (`FeedHome`, `PublicFeedProvider`) | 1,584 plus 1,277 CSS | **Rewrite**, keep paging, removal and like behavior | `components/mothers-love/feed.tsx` |
| Admin screens | about 2,700 plus 1,100 CSS | **Rewrite** as Manage views | `components/mothers-love/manage/` |
| `ML:database/001` to `023` | 4,178 | **Rewrite** as fresh LVZ migrations; carry over counting, snapshot and change-only TV logic | `supabase/migrations/` |
| `ML:tests/color-polish-scenes`, `color-polish-data` | about 25 scene files | **Adapt** the few that protect the bridge, scene list, QR and privacy | `tests/`, `tests/browser/` |
| Admin login, invitations, set-password, `admin_memberships` | | **Leave**: LVZ sign-in and grants replace them | |
| `V6DisplayExperience`, `DisplayExperience`, `garden/`, `insights/`, `teaching/`, `preview/`, `ML:src/lib/display/coordinator*` | more than 5,000 | **Leave**: old TV designs | |
| Pairing: `/api/display/{pair,snapshot,ack,daily}` | | **Leave**: Church Display has its own pairing | |
| `sw.js`, manifests, `app-icon`, `icon-data`, `pwa/` | | **Leave**: LVZ has its own installable app | |
| `postgres`, `three` packages | | **Leave**: not needed | |
| 3D world | about 22,900 plus 5.9 MB | **Leave** | |

**Where the 3D world stays:** in the `mothers-love` repository (`src/components/display/world/`, `public/world-kit/`, `public/world-prototype/`, `tests/world/`, switch in `src/lib/world-retired.ts`), with art and film work in the separate `mothers-love-world` project. Keep both repositories; do not delete them after the move.

## Data mapping

Create the new tables in `app_private`, following Announcements: row security on, all rights revoked from `public`, `anon`, `authenticated` and `service_role`, and access only through functions with `set search_path=''`.

| Source (`mothers_love.*`) | Target (`app_private.*`) | Notes |
|---|---|---|
| `recognitions` | `mothers_love_recognitions` | Keep ID, recipient, message, status, reason, created, first published, version and featured fields. `submitted_name` becomes `sender_name`, **private**. Drop `expires_at` |
| `recognition_expressions` | `mothers_love_recognition_expressions` | Recognition ID plus expression 1 to 9 |
| `recognition_reactions` | `mothers_love_likes` | Recognition ID, `visitor_hash`, created time. Copy as is so counts stay the same |
| `contribution_state` | `mothers_love_contributions` | Needed so hiding, restoring and editing count once |
| `daily_aggregates` | `mothers_love_daily_totals` | **Copy, do not recalculate**: deleted recognitions may still count |
| `settings`, `color_polish_presentation` | `mothers_love_settings` (one row) | Keep open/closed, mode, motion, sound and playlist. Drop cleanup, QR address and old TV fields |
| `color_polish_weekly_focus` | `mothers_love_weekly_focus` | Keep history and rotation |
| `admin_audit` | `mothers_love_history` | New actions use `actor_id` to `public.members`. Imported actions have no member and are labelled "before the move". Last recorded count was 0 |
| `idempotency_keys` | `mothers_love_submit_receipts` | Start empty. Keep request ID, content hash and result for 7 days |
| `rate_limits` | `mothers_love_rate_limits` | Start empty, hashed keys only |
| `display_events` | `mothers_love_tv_events` | Start empty; only arrivals and removals after the switch |
| `admin_memberships`, `campaign_invitations`, `devices`, `display_sessions`, `recognitions_archive`, `schema_migrations` | none | Not moved. Check that the archive is still empty first |

### Functions

| Function | Granted to | Returns or does |
|---|---|---|
| `public.mothers_love_workspace(jsonb)` | `authenticated` | Member view, or manager view with sender names when `module_manager` is true |
| `public.mothers_love_command(jsonb)` | `authenticated` | Manager changes. Permanent delete and open/close also require `is_owner` |
| `public.mothers_love_report(date,date)` | `authenticated` | Manager totals only |
| `public.mothers_love_submit(jsonb)` | `service_role` | Validate, check language, save, count and return receipt |
| `public.mothers_love_feed(jsonb)` | `service_role` | Published public fields and a cursor |
| `public.mothers_love_like(jsonb)`, `mothers_love_like_counts(jsonb)` | `service_role` | Set or remove, and read up to 100 |
| `public.mothers_love_tv(jsonb)` | `service_role` | Snapshot or changes; never a sender name |
| `public.mothers_love_latest()` | `service_role` | Newest ID and time |

The `public.*` functions are thin wrappers. Revoke default execution rights explicitly, then register `mothers-love` in `app_private.app_modules` as `draft`; a later migration approves it.

### Likes

- Use a new HttpOnly, Secure, SameSite=Lax cookie limited to `/api/mothers-love/likes`. Keep 30 days and store only its hash.
- Copied likes keep every count. The browser's old cookie belongs to the old address and cannot move, so a person's old heart will look empty and they could add one more. Accept this; matching people across sites would require tracking them.
- Keep the source limits as the starting point: submit 120 per minute per network and 10 per browser; likes 120 per network and 30 per browser. A whole church can share one network, so do **not** reuse `consumeLoginLimit` (50 attempts in 15 minutes).

### Photos, media and private items

- Visitors upload no photos or files. Only fixed artwork and one song move, so no storage bucket is needed.
- Private: sender names, held, hidden and invalid messages, moderation history, visitor hashes and rate-limit keys. Never include them in public replies, the TV, CSV files, logs, test data or Git.
- The public message may still contain a person's name because the sender wrote it. Moderation and the sharing guide remain the protection.

## Outside services, jobs and secrets

Names only. No values were read.

| Item | Today | After the move |
|---|---|---|
| Database | `DATABASE_URL`, `DATABASE_CA_CERT` | Not moved; LVZ uses its existing Supabase settings |
| Admin sign-in | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Not moved |
| Site address | `NEXT_PUBLIC_APP_URL` | One fixed `https://lvz.app/mothers-love` constant in code |
| Church Display source | none | New, temporary, not secret: `LVZ_MOTHERS_LOVE_SOURCE` |
| Every-minute cleanup | pg_cron `ml_purge` | Dropped. Records no longer expire; submit and like functions delete a few old receipts and limits as they run |
| Hosting | Vercel project `mothers-love`; pushing `main` publishes | LVZ project with deliberate releases. The old project only forwards |
| Backup | `church-data-backup`, nightly, covers `mothers_love` | **Gap:** its source list does not contain LVZ's project `otecqlkqirncotytbfns` (its `supabase-lvzion` entry is a different project). Add LVZ, including `app_private`, and rehearse a restore before the switch |
| Official guide link | `heavenlymotherslove.org` | Keep as an ordinary link |
| AI, email, payments | none at runtime (admin invitations came from Supabase Auth) | none |

## Build order

Each step is one small pull request and can be released with the module still hidden. Run only the named checks; `README.md` says full LVZ suites need Anthony's approval for that run. Names and messages in tests must be fictional.

| # | Pull request | Main files | Tests | Done when |
|---|---|---|---|---|
| 1 | Rules and shared wording | `AGENTS.md`, `docs/PRODUCT-DECISIONS.md`, `lib/mothers-love/{catalog,contract,polling-schedule}.ts` | `tests/mothers-love-contract.test.ts` | Decision is recorded; nine expressions match exactly; limits, names and time windows pass |
| 2 | Database, hidden | Migration `*_mothers_love.sql`, module row as `draft` | `tests/mothers-love-database.test.ts` (PGlite) | Guests, members, managers and owner get only their rights; repeat submit saves once; hide, invalid, restore and edit count correctly |
| 3 | Public API | `lib/server/mothers-love.ts`, `app/api/mothers-love/**`, bot-check paths | `tests/mothers-love-http.test.ts` | No sign-in needed; no sender name in any public reply; limits, held result and old-page cursor work |
| 4 | Public pages | `app/mothers-love/**`, `components/mothers-love/{feed,share,expressions}.tsx`, app-frame, styles | `tests/browser/mothers-love-public.spec.ts` | A guest on an iPhone can read, share, get a true receipt, like and unlike; keyboard, dark mode and reduced motion work |
| 5 | Member module and management | `app/modules/mothers-love/page.tsx`, `components/mothers-love/manage/**`, member API | `tests/browser/mothers-love-manage.spec.ts` | Managers complete every current task; a regular member sees none of it; owner-only actions are refused for managers |
| 6 | Native TV | `public/color-polish/**`, `components/mothers-love/tv/**`, `app/mothers-love/tv/`, `next.config.ts` | `tests/mothers-love-tv.test.ts`, `tests/browser/mothers-love-tv.spec.ts` | All 11 scenes draw at 1920x1080; QR scans to LVZ; removal clears a card; headers allow only LVZ to frame it; a long run does not stop |
| 7 | Church Display switch, off | `lib/server/mothers-love-feed.ts`, `lib/continuous-display/{mothers-love,live-contract}.ts`, `components/{display-visual,display-player}.tsx`, device route | Update `tests/display-media-rooms.test.ts`, `tests/display-public-link-database.test.ts`, `tests/browser/display-live.spec.ts` | Unset behaves exactly as today; `lvz` makes zero requests to the old site; the 2 minute turn and new-recognition jump work |
| 8 | Import rehearsal | `scripts/mothers-love-import.mjs`, runbook in `docs/mothers-love/README.md` | Script test with fictional data | Refuses the live target by default, can be repeated safely and prints counts only |
| 9 | Approve and release | Approval migration, docs, ledger, manual | Focused checks from 2 to 7, then live checks | Every signed-in member sees the app and data counts match |
| 10 | Old site forwards | In the `mothers-love` repository | Redirect and build-check tests | Every old address below reaches the right LVZ page |
| 11 | Remove the bridge | Delete old-source code and setting | Church Display tests | Searching LVZ finds no runtime use of `mothers-love.vercel.app` |

Steps 4 and 5 need a design pass and Anthony's look decision before the layout starts.

## Switch-over and way back

### Before the day

1. Close the backup gap above, so the records do not move from a backed-up database to one with no known backup. Then confirm the source counts, live migrations, admin account, song rights and any printed QR codes.
2. Rehearse from the nightly backup into a throwaway local database. Keep the copy out of Git and remove it after checking.
3. Compare: recognitions by status, expression choices, likes, contributions, totals for each expression, newest publish time and weekly focus. Print counts only.
4. Release LVZ with the module in draft and the Church Display setting unset.

### On the day

Choose a weekday morning, away from the Tuesday and Saturday fast windows.

1. Close the old campaign from its admin. Its form will say it is closed.
2. Make the final read-only copy and import it in one transaction, with the LVZ campaign closed. Keep original IDs, dates and versions.
3. Compare the same counts. Stop if any differs.
4. Check the public page, a manager view and the TV. Then approve the module and open the campaign in LVZ.
5. Submit one clearly marked test, see it appear, and mark it invalid.
6. Set `LVZ_MOTHERS_LOVE_SOURCE=lvz`, redeploy, and watch one full Church Display turn.
7. Turn on forwarding at the old address.

### Old addresses

The Vercel project owns `mothers-love.vercel.app`. **Keep the project**: if it is deleted, the name is lost and the links break.

| Old | New on `https://lvz.app` |
|---|---|
| `/` | `/mothers-love` |
| `/recognize` | `/mothers-love/share` |
| `/expressions`, `/privacy` | `/mothers-love/expressions`, `/mothers-love/guide` |
| `/display`, with its query | `/mothers-love/tv`, same query |
| `/world`, `/display/world-preview` | `/mothers-love` |
| `/admin` and everything under it | `/modules/mothers-love` |

- Use temporary redirects (307) at first, so browsers do not remember them if you go back. Make them permanent (308) after about 30 quiet days.
- **Do not redirect `/api/display/build`.** Open TV tabs ask it, on their own address, whether to reload. It must keep answering with the new build ID. After two matching checks, five minutes apart in fast windows and ten otherwise, the tab reloads and follows the redirect. Between midnight and 7:00 it does not check.
- Old form tabs may still send to `/api/recognitions`. Return a clear "this moved" message and never a false success.
- Old installed icons open `/` and will forward, but may show a browser bar. People can reinstall from LVZ. The old service worker does not cache pages, so it will not block forwarding.
- The TV code currently opens the old home page. Printed codes pointing to any address above will forward.

### Way back

| Problem | Action | Data effect |
|---|---|---|
| Church Display only | Unset `LVZ_MOTHERS_LOVE_SOURCE` and redeploy | None, but first turn off `/display` forwarding or it will still open LVZ |
| Before LVZ opens | Keep LVZ closed, reopen the old campaign | None |
| After LVZ opens | Close LVZ, remove forwarding, reopen the old campaign | Recognitions, likes and edits made in LVZ must be copied back or they will be missing |

Keep the old records closed and unchanged for at least 30 days, with one verified final backup. Do not drop any tables as part of this work. Removing them later needs Anthony's separate yes.

## Decisions for Anthony

| # | Decision | Recommendation |
|---|---|---|
| 1 | Can people still share, read and like without signing in? | **Yes.** It keeps guests and the TV code working |
| 2 | Move all history, including private sender names and likes? | **Yes, all of it.** Only managers and the owner see sender names |
| 3 | What should public pages look like? | **Use LVZ's calm look for member and manager screens; keep the approved warm campaign look on public pages and the TV.** This adds a second exception beside Concert. Using the LVZ look everywhere is less work but changes an approved design |
| 4 | Who reviews held recognitions? | **Name at least one manager besides the owner.** Old accounts do not move; the last record shows only one admin |
| 5 | Where should the TV code lead? | **Straight to the Share form.** Today it opens the home page, by Anthony's earlier choice, so keep that if he still prefers it |

Choices already built into this guide: public address `lvz.app/mothers-love`, no member ID saved with a recognition, and the old project kept only for forwarding.

## Facts not verified

- Which Supabase organization owns `cvuwdlmlukepwfffpgdu`, its current plan and who can open it.
- Counts after 2026-11-11, and whether the archive and history tables are still empty.
- Whether the live database matches every migration file. Records for 010, 011 and 013 are incomplete; `014_color_polish_live_feed.sql` is documented as never run.
- The live TV playlist, scene lengths, sound setting and open or closed state.
- Whether the live site is running `437b6d0`, and its current Vercel settings.
- Where printed QR codes or posters exist and what they open.
- Permission to reuse the campaign song. `ML:docs/ASSET-SOURCES.md` does not state its source.
- How the native TV performs on the church's actual screen, including sound and long running.
- Whether LVZ's database has any backup today. It is absent from the `church-data-backup` source list in the local copy checked; provider backups and the Mac job's private settings were not checked.
- How many people rely on the old installed icon or an old moderator sign-in.
- Every step above is a plan. No build, test, import or redirect has been tried.
