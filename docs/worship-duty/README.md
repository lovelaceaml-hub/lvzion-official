# Worship Duty

**December 21.** LVZ has the verified schedule and protected roster labels. The existing duty app still owns schedule edits. As of December 23, 49 of 60 names are matched, one is left out and 10 are open. The copy assigned no duties to LVZ accounts.

[Open the app](https://lvz.app/modules/worship-duty)

Service duty scheduling inside LV Zion Official: who serves which duty at each service, change requests, availability and the Presider's song plan. The one-time source copy is recorded below. Unmatched names are protected labels while account matching continues.

## Guidance Teacher

A Guidance Teacher sits with the children during worship. Use **Manage** on the same service as every other duty. The two Main Sanctuary positions and two Small Sanctuary positions appear under **Guidance Teachers**. Members see the sanctuary and position in My Duties, Schedule and My Week and can use the regular change and cover actions.

Keep the stored department key `Children's Teachers` and the four existing duty IDs for permissions, imports, pairing rules and history. The October scheduler is obsolete. See the [retirement note](../guidance-teachers/README.md).

## Current state

- Live on lvz.app since 2026-10-24 (PR #48), with `LVZ_WORSHIP_DUTY_ENABLED=true` in Vercel Production. The page and API also need the normal production settings (`lib/worship-duty/activation.ts`).
- The five Worship migrations were applied on 2026-10-15 (hosted versions `20261015020427` to `20261015020511`) and renamed in the repository to `20261024160000` to `20261024160400` on 2026-10-24 so they sort after the Study Rooms migrations. The stored SQL matches the source byte for byte apart from comments and the tile accent. **Do not reapply them**; the mapping is in the [ledger](../HOSTED-MIGRATION-LEDGER.json).
- The module is approved, and the owner holds the manager grant and the song-editor appointment. Service and match counts are in [Production reconciliation](#production-reconciliation).
- Still unverified: a member reading a duty assigned to their account in LVZ, and a physical phone check.

**Slow schedule read (found December 23, 2026).** For every member except the owner the schedule read took seconds and could hit the database's 8 second limit, on Home's My Week too. `20261225030000_worship_workspace_fast.sql` works out the member's permissions once per read instead of once per assignment; `tests/worship-duty/worship-workspace-fast-database.test.ts` proves each kind of member gets the same answer. Applied to the live database on December 23, 2026 at 23:02 UTC. The board had the same fault and more (it rebuilt the whole cover list twice for every duty on every service): `20261225040000_worship_board_fast.sql` with `tests/worship-duty/worship-board-fast-database.test.ts`, applied to the live database on December 23, 2026 at 23:23 UTC.

**Managed duties worked out once (live since December 23, 2026, 23:58 UTC).** `20261225043000_worship_cover_asks_fast.sql` and `20261225044000_worship_manage_once.sql`: cover asks, the schedule read, the board and the leader's cover list work out the duties a member manages once, and only for the owner or a member with a manager grant (the rule `app_private.worship_can_manage` refuses everyone else for every duty). Same answers, proved by `tests/worship-duty/worship-cover-asks-fast-database.test.ts` and `worship-manage-once-database.test.ts`.

## Rebuild in lvz.app (one app plan, from December 18, 2026)

The separate duty app (lv-zion-duties.web.app) was rebuilt inside this module, slice by slice, as build thread A1 of the one app plan. Anthony's plan choices that shape it: lvz.app becomes the schedule master with a one-way Sheet export for a while (wd-d01 a), the duty app's compact layout with color only for meaning plus the personal pastel color (wd-d02 a, wd-f49 keep; dated exception in AGENTS.md), swaps built and switchable (wd-d03 a), View as rebuilt later as an owner tool (wd-d04 b), the public schedule feed ends (wd-d05 c), old calendar links keep a "calendar moved" entry for 30 days (wd-d08 b), all past assignments and song history move once (wd-d09 a), duty defaults kept as settings (wd-d10 a), streaks dropped (wd-d11 b), every placed member sees the schedule (wd-d12 a), Anthony settles differences after the switch (wd-d13 c). Songs live inside Presider (sl-d01 b), lyrics search for presiders only (sl-d02 a), song history for presiders and song editors (sl-d03 a). Children's Teachers is a plain department with four places, visible like the others, always at the service time (gt-d01 a, gt-d02 a, gt-d03 b, gt-d04 b).

Order: foundation, then Slice 1 (My Duty, Schedule, Can't make it), Slice 2 (Manage), Slice 3 (Presider and songs), Slice 4 (reminders and calendar link, on the shared notification service), Slice 5 (Little's planning), then the import tool and a side by side check on made-up data. The real import, switching off the old app's writers and the switch itself are separate requests.

### Foundation: shared church services and the duty catalog (migration `20261218190000_worship_catalog_services`, applied December 18, 2026 (released with dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn))

- **Shared church services list** (`app_private.church_services`): one row per service (worship name, service label, start and end in UTC shown in Las Vegas time, place, status, note, version). Any signed-in member can read it through `church_services_list(from,to)`; it holds times and places only, never people. The owner and Worship Duty managers change it with `church_services_command` (`add`, `update`, `cancel`), which rejects Las Vegas times that do not exist or repeat, refuses stale versions and never edits a started or cancelled service. Every change is in `church_services_audit`.
- Every Worship Duty service points at its church service (`worship_services.church_service_id`). Moving or cancelling the church service moves or cancels the duty schedule and the members' My Week entries with it; services made by the older Setup screen get their church service automatically. Other modules (Study Rooms blocked times, Our Group attendance) may point at the same list later.
- **Departments and duties are settings**: 9 departments and 31 duties, with Children's Teachers (Small Sanctuary #1 and #2, Main Sanctuary #1 and #2) added as the ninth. The owner edits them with `worship_catalog_command`: add or rename a department, set it apart ("separate": members who serve only there see only it; off for every department today), switch it off, reorder; add, rename, reorder or switch off a duty and choose when it applies (every service, with the Thanks song, with the Choir song). Keys never change, so history keeps pointing at the same rows. A duty or department with upcoming filled duties cannot be switched off, and the four Worship duties every song plan uses cannot be switched off.
- **Old names**: `worship_duty_names` maps every stored name to its duty, including "Sermon" (Opening Prayer) and "Prayer of Thanks" (Thanks Prayer), for the import and the song tool.
- **Pairs**: as before, plus a Children's Teachers place may pair with one usher duty, so a teacher who also ushers is not blocked (plan gt-f12). Opening Prayer never pairs; three duties never.
- HTTP: `GET /api/worship-duty/board?read=catalog`, `?read=services&from=YYYY-MM-DD&to=YYYY-MM-DD`; `POST /api/worship-duty/board` with `{group:'catalog'|'services', command}`. Only named reads and operations pass (`lib/worship-duty/board-handler.ts`).
- Checks: `tests/worship-duty/worship-catalog-services-database.test.ts`, `tests/worship-duty/worship-board-http.test.ts`.

### Slice 1: My Duties, Schedule, Can't make it, swaps and Tasks (migration `20261218200000_worship_board`, applied December 18, 2026 (released with dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn))

- **My Duties** is a month timeline in the duty app's compact layout: a date box per service day (today in black, a feast marked with a thin warm line), your duty cards in your own pastel (time, duty, a Waiting, Swap, Day off or Cancelled chip), the next one already open with its department team (you shown as "You", empty places as "Open"). Waiting requests and swaps sit at the top with Withdraw.
- **Can't make it** opens a sheet: "Ask my leader" with an optional reason (only the leader sees it) and "Let trained teammates offer to cover" (on by default); or, when the owner has switched swaps on, "Swap with a teammate": teammates trained for the duty who are free that day, either taking it or trading one of their own duties within 120 days. The teammate answers, then a leader of that department approves, and only then both duties change. You stay on the duty until then.
- **Service pages (Anthony, December 24, 2026)**: on a phone, Schedule opens on the next service, one service per page. A swipe turns the page and the dots on the right count the month's services. The calendar button shows the month grid described below, and the device remembers which one was open. From 600 px of page width the grid and the service pages sit side by side. Checks: `tests/browser/worship-service-pages.spec.ts`.
- **Schedule** is the month grid (your days in your pastel, an amber dot for an open duty, a warm dot for a feast) beside the chosen day: every service with its departments, names, Open places and "I can cover" where you are trained. Every placed member sees the whole schedule (wd-d12 a); a member who is not placed yet sees "Assigned member" instead of names. "Everyone / My departments" filters, kept on the device. "I'm away on ..." marks a day off. From 640px wide (iPhone Duo open, computers) the month and the day sit side by side in equal halves; from 900px the day gets a little more room.
- **Tasks** (fourth tab for members, under More for leaders and presiders): swaps asked of you (Yes, No), swaps to approve (department leaders), duties you can cover, and your own waiting requests and swaps.
- **Your color**: eight pastels, picked at the bottom of My Duties and kept on this device, as in the duty app (wd-f49).
- Database: `worship_settings` (swaps switch, off until the owner turns it on), `worship_swaps` (one waiting swap per duty; pending, accepted, approved, partner declined, declined, withdrawn), `worship_board(from,to)` (one read for all three views, up to 100 days), `worship_swap_options(service,duty)` and `worship_board_command` (`settings`, `swap_ask`, `swap_answer`, `swap_withdraw`, `swap_decide`), all audited and version-checked. Approving re-checks pairs, days off and training before both duties change.
- HTTP: `GET /api/worship-duty/board?read=board&from=&to=` and `?read=swapOptions&serviceId=&dutyId=`; `POST` with `{group:'duty'|'cover'|'board', command}`. Screens: `components/worship-duty/board/`.
- Checks: `tests/worship-duty/worship-board-database.test.ts`, `tests/worship-duty/worship-board-http.test.ts`, `tests/browser/worship-board.spec.ts` (fictional preview route) and `tests/browser/worship-redesign.spec.ts`.

### Slice 2: Manage with Fill, Checks and People (migration `20261218223000_worship_manage`, applied December 18, 2026 (released with dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn))

Under Manage, above the duty board, "Fill, checks and people" works on one department and one month:

- **Fill** proposes a member for every empty duty, the duty app's way, ported with its tests (`lib/worship-duty/fill.ts`, `tests/worship-duty/worship-fill.test.ts`, including the 400 made-up months check): **Usual** (learns the last 60 days' habits), **Auto** (fairest first: no other duty that day, fewest this month, least served lately, served longest ago), **Rotation** (longest wait first; Presider and Opening Prayer have their own turns; an usher duty held with a prayer is not a turn) or **Random**. In every mode an usher duty goes first to someone praying in that service, a duty with a default goes only to its default, Manual only members are never proposed, and Fill moves its own picks to free someone before leaving a duty empty. Empty duties say why (default not free, no one takes it, no one free then, only manual picks, everyone free is serving). Fill looks only at the duties each kind of service has had in the past year (every duty for a new kind). The leader can leave a proposal out, then **Save** sends the rest through the checked batch save, one service's changes together; the database checks every rule again. Duties already saved never move.
- **Checks** (next four weeks): double duties, empty duties a service usually has, members on a duty while marked away, and each member's load (last 4 weeks, coming up, last served).
- **People**: who takes which duty, Manual only, and each duty's default (Opening Prayer to the overseer is the usual one; wd-d10 a). Department members come from Organization; adding people and invitations are not part of this app (standing no).
- Pairs always OK together: the owner only (`pair`), never with Opening Prayer.
- Database: `worship_duty_defaults`, `worship_roster_versions` (one version per department list), `worship_pair_versions`, `worship_plan_data(department,from,to)` (up to 62 days, plus 70 days before for habits; names only for the department's own list, other duties as member ids) and `worship_manage_command` (`qualify`, `manual`, `default`, `pair`), versioned and audited (`manage.*`). Saves use the existing `worship_batch`.
- HTTP: `GET ?read=plan&department=&from=&to=`, `?read=catalog`; `POST {group:'manage'|'batch', command}`. Screen: `components/worship-duty/board/manage-tools.tsx`.
- Checks: `tests/worship-duty/worship-fill.test.ts`, `tests/worship-duty/worship-manage-database.test.ts`, `tests/worship-duty/worship-board-http.test.ts`, `tests/browser/worship-board.spec.ts` (Manage block).
- Still to port with later slices (planner's wd-p02): View as, recurring service generation, and the import's name map checks (the cover "ask the next best" queue is Slice 4 and Feedback is Slice 5 below).

### Slice 3: songs in Presider (migration `20261218233000_worship_songs`, applied December 18, 2026 (released with dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn))

Songs stay inside Worship Duty (sl-d01 b). In Presider:

- **Song plan**: each slot (Glory, Thanks, Choir) is one line with **Pick**, **Change** and **Remove**; **Add preparation songs** keeps picking until done. Picking opens one search line for number, title or lyrics with a category filter. Each song shows its length and an age circle: red when sung in the last 10 days, yellow within 31, grey after that, an empty ring when never sung, with the number of times inside. Tapping the circle shows when it was sung ("From Signal" when the Signal tool recorded it, never who posted).
- **Songs** section: **Song book**, **Services** (services and their songs, 90 days at a time) and **Rarely sung** (not sung for 90 days or more, never sung first; sl-s05). Song editors and the owner can **Record a past service** (union, like Signal) and **Remove** a song from a service that stands alone; a planned service is changed in its plan.
- **Who**: the book, history and lyrics are for presiders (a presider duty within 400 days back or 120 ahead), song editors and the owner (sl-d02 a, sl-d03 a).
- **Counting**: a song counts once per service, whoever records it first: a confirmed plan from 3 hours after the service starts, a Signal post or a song editor. A service's key is the duty app's `date_labelslug` (for example `2026-12-12_morning`), so old and new records line up.
- **Lyrics** live only in the private table `worship_song_lyrics`; they are never in Git, fixtures or logs. Search answers a short line around the match.
- **Signal song tool** (wd-d07 a): `POST /api/worship-duty/song-ingest` accepts the payload the tool already sends (setlistId, date, serviceLabel, worshipType, songs, sender, markedAt, messageId) with its own token `WORSHIP_SONG_INGEST_TOKEN` (32 or more characters, constant-time compare, 503 when unset, 64 KB limit). The id must equal date plus the label slug; dates from 400 days back to 7 ahead; up to 60 songs; union only; a replay answers success with an empty `historyAdded`. A planned feast keeps its own kind of service. The sender's name is kept on the setlist and never shown to members. `GET` answers counts for the tool's parity line; `GET ?catalog=1` answers the song book in the duty app's song-seed shape, so the tool can stop reading the old app's files. Pointing the tool here, and setting the token in Vercel and on the tool's host, are named requests to the coordinator.
- **Loading the song book and lyrics** (one-time move "the song catalog", sl-d04 a): `node --experimental-strip-types scripts/worship-songs-load.mjs --catalog <song-seed.js> --lyrics <accompaniment-lyrics.json> --add-missing` prints counts only (dry run, checked 2026-12-18: 509 catalog songs, 28 Appendix songs added from the lyrics file with lengths to correct, 537 songs, 536 lyrics). `--apply` with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the environment loads them through `worship_song_catalog_load` and `worship_song_lyrics_load` (server key only; never deletes; a sung song keeps its title). The input files stay outside Git. Running it on the hosted database needs the coordinator's yes for that run.
- Database: `worship_songs.song_key` and `category`; `worship_song_lyrics`, `worship_setlists`, `worship_setlist_songs`, `worship_song_ingest_log`; reads `worship_song_book`, `worship_song_history(key)`, `worship_setlist_history(from,to)` (up to 124 days), `worship_lyrics_search(query)`, `worship_lyrics(key)`; `worship_song_command` (`record`, `remove`, audited as `songs.*`); server only: `worship_song_ingest`, `worship_song_ingest_counts`, `worship_song_catalog`, `worship_song_catalog_load`, `worship_song_lyrics_load`.
- HTTP: `GET ?read=songBook|songHistory&key=|setlists&from=&to=|lyricsSearch&q=|lyrics&key=`; `POST {group:'songs', command}`. Screens: `components/worship-duty/board/songs.tsx` and the plan editor in `connected-workspace.tsx`.
- Checks: `tests/worship-duty/worship-songs-database.test.ts`, `tests/worship-duty/worship-song-ingest.test.ts`, `tests/worship-duty/worship-song-load.test.ts`, `tests/browser/worship-songs.spec.ts`.
- The warning when a song was sung recently (sl-s03) is in Little's planning, Slice 5 below.

### Slice 4: asking members to cover (migration `20261218235500_worship_cover_asks`, applied December 18, 2026 (released with dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn))

The duty app's "Ask to cover", ported rule for rule:

- **Manage › Cover** lists the duties in the next four weeks that need someone (empty, or the member asked off), the asks in progress ("Asked Name, waiting · 2 more after") and how recent ones ended. **Ask to cover** opens the members who are trained and free, fewest duties around that day first; the leader taps one, or up to five in order ("ask the next best").
- Each member asked has a day to answer, never later than 2 hours before the service and at least an hour. A no, no answer in time, or a member who can no longer take it moves to the next; after the last the ask ends and the leader gets a notice. **Stop asking** ends it.
- The member asked answers in **Tasks › Asked to cover** (I'll cover, I can't). Yes hands the duty over at once with the asking leader's current rights (the assignment guard checks every duty rule again) and approves the member's request when there was one. The member who asked off stays on the duty until then.
- An ask closes by itself when the duty changes another way, the request is answered, the leader loses the department, or the service starts.
- Every command first moves on asks that ran out of time; where pg_cron exists a sweep runs every 5 minutes (`lvz-worship-cover-sweep`; undo with `select cron.unschedule('lvz-worship-cover-sweep');`).
- **Phone settings** (migration `20261219071000_worship_notice_kinds`): notices telling leaders that something waits for them (a swap the teammate accepted, a cover ask that ended without anyone) are the `reviews` kind, so a manager's Review queues switch decides them; member notices keep the shared default (asks when an answer is needed, otherwise changes).
- **Reminders, My Week and the calendar link**: every assignment, however it is made (Fill, a swap, a cover ask, a leader), is written to `module_activities`, which the shared calendar link, My Week and the evening reminders read (docs of the notifications build, PR 181). The reminder also names the service and place ([notifications guide](../notifications/README.md#duty-reminders-with-the-place)). Nothing more is needed in Worship Duty; the notices it writes are the generic in-app kind until the shared notice kinds and summaries are released.
- Database: `worship_cover_asks` (one open ask per duty), `worship_cover_ask_command` (`ask`, `stop`, `answer`, audited as `cover.*`), `worship_cover_asks_read` (what waits on me, asks I lead, duties that need someone), `worship_cover_candidates(service,duty)`, `worship_cover_sweep` (server and scheduler only).
- HTTP: `GET ?read=coverAsks`, `?read=coverCandidates&serviceId=&dutyId=`; `POST {group:'coverAsk', command}`. Screens: `components/worship-duty/board/cover-asks.tsx`.
- Checks: `tests/worship-duty/worship-cover-asks-database.test.ts`, `tests/worship-duty/worship-cover-asks.test.ts`, `tests/browser/worship-cover-asks.spec.ts`.

### Slice 5: Little's planning, paste from a sheet, feedback (migration `20261219001000_worship_feedback`, applied December 18, 2026 (released with dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn))

The duty app's planning assistant (wd-f74) moves into Little (wd-p07), and its Sheet import becomes a paste (wd-f41). Every save still waits for the member's Yes or the leader's Save, and PostgreSQL checks every rule again.

- **Little picks songs** (sl-f21, sl-s03): presiders and song editors ask Little for songs. Little reads a small view of the song book (`worship-songs`: songs sung in the last month, matches for a title, number or category, rested songs) and proposes a draft song plan (the Presider's own `program` command, never confirmed for them). A song sung in the last 10 days is shown on the proposal as a warning with up to three songs of the same category that have rested more than a month, and Little is told to say so and offer to swap.
- **Little drafts duties** for leaders (`worship-planning`): it reads one department's month (the Fill data, `worship_plan_data`) and proposes one batch of up to 40 changes, offered only when every change fits what the leader read (service in that month and not started, the department's duty at that service, the member takes it and is not away, the service version). It saves through `worship_batch` like Fill.
- **Paste from a sheet** in Manage › Fill: copy the rows (from the duty sheet or an xlsx file, header line included) and paste them. Columns Date, Service, Worship, Duty, Member, in the duty app's sheet layout (dates like "Sat, Jan 02"; the weekday picks the year). It shows what would change for the chosen department, what already matches, rows for other departments, and every row it cannot use with the reason (unknown duty or service, a name no one or two people in the department have, not trained, not active, a duplicate). A blank Member never clears a duty. Save sends the kept changes through `worship_batch`. Little's questions are capped at 500 letters, so a whole sheet goes here, not into Little. Code: `lib/worship-duty/sheet-paste.ts` (its name matching is reused by the import tool).
- **Feedback** (wd-p07): **Send feedback** at the bottom of My Duties, or ask Little ("Send feedback about Worship Duty"; marked Through Little). At most 10 notes a member a day, retry safe, audited without the text. The owner reads every note in **Manage › Feedback** and marks it read or done; everyone else sees only their own.
- **Little's refusal** no longer sends members to the old app: "Open Worship Duty to do that". When do I serve next and who serves a duty (wd-s04) are answered from the member's own view. Little's starter questions in Worship Duty add Fill the open duties (leaders) and Send feedback.
- When Worship Duty's release switch is off, all of Little's Worship areas are off too.
- Database: `worship_feedback` (private), `worship_feedback_command` (`send`, `mark`), `worship_feedback_read`. HTTP: `GET ?read=feedback`, `POST {group:'feedback', command}`. Screens: `components/worship-duty/board/feedback.tsx`, Paste in `manage-tools.tsx`. Little: `lib/assistant/worship-little.ts`, areas `worship-songs`, `worship-planning`, `worship-feedback` in `lib/assistant/areas.ts`.
- Checks: `tests/worship-duty/worship-feedback-database.test.ts`, `tests/worship-duty/worship-little.test.ts`, `tests/worship-duty/worship-sheet-paste.test.ts`, `tests/assistant-areas.test.ts`, `tests/browser/worship-planning.spec.ts`.

### Import tool and side by side check (migration `20261219070000_worship_import`, applied December 18, 2026 (released with dpl_2N9Ji1jvQqZ2dUoHyyB4BuhCfgNn))

The one-time move allowed by Anthony's plan choices ov-d01 and wd-d09 (dated exception in AGENTS.md). It is a script that reads the live source, never a migration of data and never runtime code. The schedule and protected-label runs are recorded below.

1. **Back up the duty app.** In the worship-duty-app checkout, `functions/scripts/export-firestore-backup.js --project <duty project> --output /abs/outside/git/duty-backup.json` writes every document (file mode 600). Keep it outside Git.
2. **Dry run with the name map check.** `node --experimental-strip-types scripts/worship-import.mjs --backup /abs/duty-backup.json --report /abs/report.json` with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY` set for that run only. The screen shows counts only. Every name in the backup (duties, rosters, defaults, Manual only, availability) is matched to one lvz.app member without case, spacing or accents; the private report lists names with no member, names two members share, map entries that point nowhere, and members who are not active.
3. **Settle names** in a private map file (`{"old spelling": "member id" | "skip"}`, outside Git) and dry run again with `--names /abs/name-map.json` until the report is empty. `--apply` refuses while a name is unsettled.
4. **Real run** (needs Anthony's yes for that run, through the coordinator): add `--apply`, and `--place-members` if members should be added to the departments their duty app roster shows. A second run changes nothing. Both dry run and apply report source schedule issue counts and stop before calling the loader when the preflight finds a problem.

What moves: services (a service at the same start and label is reused; one with no kind of worship is a Sabbath Day, as everywhere in lvz.app; a start time that does not exist or repeats in Las Vegas at the clock change is refused and reported, never shifted), every past duty as read-only history (kept even when today's rules would refuse it), upcoming duties (through the normal rules; a refused one is reported, never forced; the service's version moves on, so a Fill or edit prepared before the move is refused), roster members with no duty yet (name check, and placement with --place-members), who takes which duty, defaults, approved pairs, Manual only, weekly away by service, days away (a whole-day exception) and one service time's own available or away setting on a date (the service's own setting wins, as in the duty app; these date settings are held in `worship_import_held_availability`, so they also reach a service that is already in lvz.app or added there later for that day and time, and follow a service that moves to another day or time unless someone changed the setting since), and setlists of services already held (a list already partly recorded in lvz.app keeps its songs and gains the ones it lacks; a list from the day of the move counts only when marked sung; song history follows from them; plans for services still to come are not moved; the song book itself is the Slice 3 load script). Only empty duties are filled, so nothing entered in lvz.app is overwritten. Not moved, only counted: change requests and cover asks in progress, notification preferences (they belong to the shared notifications and are a separate request), tokens, accounts and the old assistant's chats.

**Side by side check** (C1: a full month with no known differences before the switch): `node --experimental-strip-types scripts/worship-compare.mjs --backup /abs/duty-backup.json --from YYYY-MM-DD --to YYYY-MM-DD [--names ...]` compares each service (time and kind of worship) and duty, read only on both sides, and prints dates, labels, duty ids and counts, never names. Exit code 2 flags schedule differences, including conflicting aliases, duplicate services, invalid or defaulted start times, malformed source rows and unreadable assignments. A row with no valid date blocks agreement because it could belong to the comparison month. Valid cancelled services and empty assignment cells are excluded. Reconcile songs, preferences and other records separately.

Database: `worship_import_people`, `worship_import_load` (dry run by default: does everything, then rolls it back), `worship_import_compare`, `worship_import_runs` (every run recorded without names), all server key only. The assignment guard lets only the loader write a past duty without today's checks. Code: `scripts/worship-import.mjs`, `scripts/worship-compare.mjs` and `scripts/worship-import/` (never runtime code, so `tests/fresh-start.test.ts` stays as it is). Rehearsed on made-up data only: `tests/worship-duty/worship-import-plan.test.ts`, `tests/worship-duty/worship-import-database.test.ts` (dry run, real run, second run, side by side, access).

### Switch day tools (migration `20261226050000_worship_switch_day`, not applied)

The plan, proposed date, steps and undo are in the [switch runbook](SWITCH-RUNBOOK.md). `scripts/worship-roster-holds.mjs` gains `refresh` (makes the copied schedule equal the duty app for a date range and stops at any duty a member already holds), `attach-all` and `release-unmatched` (with `--match-id` for a member whose match was refused); `scripts/worship-import.mjs` gains `--match-list` (uses only decided names from the match list). All are dry runs unless `--apply` is given. What a label said, or how a service stood, before a change is kept in `worship_roster_hold_changes`.

**Sheet copy** (wd-d01 a): `GET /api/worship-duty/sheet-export` answers the schedule from this month for a year, only to the token `WORSHIP_SHEET_EXPORT_TOKEN` (32 or more characters; off when unset). The Sheet's script is [`google-sheets/Code.gs`](google-sheets/Code.gs). It writes one tab and nothing comes back.

### Production reconciliation

**January 1, 2027.** Anthony asked for two new services: Father's Coming Day (January 8) and Father's Ascension Day (February 11), both at 1:00 PM. They were added to the Sheet, the duty app and LVZ with the roster hold loader (2 services, 10 held duties), and the three agree. Choir songs for coming services are not copied to LVZ.

**December 24.** Compared with the duty app's public schedule: 212 upcoming services and 279 duties, no differences.

**December 21 Pacific.** All 401 services and 2,919 protected labels matched the corrected Firebase input. A replay produced no duplicates. The 292 upcoming services were checked against the Sheet. All 208 slots for 2027 and 297 December slots agreed. Thirteen older assignee differences with the Sheet were recorded separately. Source spelling was preserved except for removing a trailing parenthesis on October 31. The November 9 service uses its published 1 PM start. The loader uses a 120-minute default and retained the empty September 14 9 AM service.

Five of 60 roster entries were matched at the copy; 49 are matched as of December 23 ([status](../accounts/README.md#status)). The copy preserved source labels and assigned no LVZ account duties. Song history was unchanged by the roster copy. The separate song transfer matched 537 catalog entries, 536 lyric records and 2,127 uses across 566 history records, including 368 backfills. The existing duty app remains the writer.

### Review a confirmed roster match

In **Manage › Match list › Done**, the owner can open a confirmed row and check its held duties. Historical and upcoming counts appear before list approval. After current owner approval, the same check runs the attachment transaction and rolls it back. Historical duties use the history rules, and upcoming duties must pass availability, eligibility and conflict checks. A failed check leaves the full row staged and the slots occupied. The owner-only review uses `POST /api/members/drive/roster`.

Final attachment remains a coordinator operation through `scripts/worship-roster-holds.mjs attach`. Dry-run the current row version again and use `--apply` only after approval for the actual run. The stored attachment records the approval, match row and version for each slot.

### Review fixes (December 18, 2026)

Automated review on the merged slices found twelve things, all fixed before any release (the migrations above were edited in place because none was applied): a failed Fill or paste save now drops its proposals so a retry can never overwrite another leader's change; moving a linked church service runs the Setup move checks (no duty left that the new service does not have, nobody left on a day they are away); the fall-back daylight-saving hour is refused and the hour before it accepted; the older Worship screens and Setup accept owner-added duties and departments and more than 27 duties a service; Fill reads a full year of each kind of service's usual duties; Checks sees who is away on services after the month; the song plan picker offers every active song in the book (past 500); Songs opens for song editors and recent presiders with no service to plan; an answer from a member whose turn already passed keeps the move to the next member; Little saves a song list only as a draft; pasted names match in every script (Korean names included) and an empty name matches nobody. A later pass added: the workspace carries the duty catalog (`worship_workspace_v2` redefined in `20261218190000`), so an owner-added duty shows under its own department and name and counts in its leaders' alerts; a song chosen past the first 500 keeps its title and length in the shared plan.

## Who can do what

Since Anthony's 2026-10-24 open-access decision every signed-in member can open Worship Duty and see their own duties. Everything else stays role-gated:

| Section | Who |
|---|---|
| Schedule, My Duties, Tasks | every signed-in member (own duties, own requests, own availability); names on the schedule for placed members |
| Presider | the member assigned as Presider for that service, or a song editor |
| Manage | a manager of the duty's department who also holds the Worship participation (`manager`) grant |
| Setup | the owner |

Technical, group, unit and department titles are not interchangeable and grant nothing here on their own. The server takes identity from the verified session and checks role, service, department and grant in PostgreSQL; it never trusts an actor or role sent by the browser. Ordinary members do not see other groups' names; department managers see only the names their duty administration needs.

## What it does

- **Dock:** Schedule, My Duties, then Manage, Presider or Tasks (the member's main working view); More holds the other sections, Home, Setup (owner) and Reload.
- **My Duties, Schedule, Tasks:** see Slice 1 above. Asking does not release the duty: the member stays assigned until a manager decides.
- **Presider:** the song plan for one exact service (preparation songs in order, Glory, and Thanks and Choir where they apply); save and confirm. "Copy song plan" only fills a local preview and the clipboard; nothing is sent.
- **Manage:** Fill, Checks and People (Slice 2 above); monthly planner (list or month calendar) that stages up to 40 changes and saves them as one reviewed, all-or-nothing batch; single-service editing; change requests waiting for a decision.
- **Setup (owner):** Services (create as draft, edit, publish, cancel), People (department participation, Worship participation grant, qualifications, scheduling and song-editor grants, per-service availability, manual-only preference) and Songs (approved catalog). Publishing a service adds personal activities to members' week; rescheduling updates them and reopens that service's song plan.
- **Plan service year** in Setup › Services reads the shared church calendar for the previous, current or next Las Vegas calendar year. Pick a month to see its recorded dates, cancelled services, unlinked services and overlapping times at the same location. The year summary counts months without active services. Use **Go to manual add** to open the existing draft form for a missing date. The preview reads existing records only.
- Limits shown in the app: 80 services over 90 days, 120 setup services over a year, 200 active people, 500 songs.

Not built, each needing its own approval: recurring service generation, View as, and email delivery.

## Asking off and covering (My Week)

Released December 16, 2026 with migration `20261216213000_my_week_cover`. Without that migration My Week hides the cover section and "I can't make it" sends the ordinary change request.

- **I can't make it** (My Week) runs the existing `request` command and, in the same step, records an optional reason and opens the duty for cover. The member stays assigned until the leader answers. The plain **Request change** here is unchanged and is not offered to anyone.
- **Open duties that need cover** lists empty duties and duties opened for cover, only for members who are qualified, in the department, available and not already on a duty that cannot be paired (`app_private.worship_can_cover`, the one place to change that rule). The list never says who asked off or why (a member of the same group can still see the assigned name in the service schedule, as before).
- **In Talk** (migration `20261219090000_talk_departments`, Talk guide): opening a duty for cover also puts a live cover card with **I can cover** in the department's Talk team space; its button is this same offer. Every department also gets that space and a Sunday **This week** card that its leaders can switch off.
- **I can cover** is an offer, not an assignment. The duty's leader sees it in Manage with **Choose (name)**, which uses the existing `resolve` or `assign` command and all its checks.
- Leaders get a generic notice in Home and, if they turned it on, on their phone. Nothing sends email or text.
- Code: `components/my-week.tsx`, `lib/my-week/`, `lib/worship-duty/cover-contract.ts`, `cover-handler.ts`, `app/api/worship-duty/cover/route.ts`. Tests: `tests/my-week/my-week.test.ts`, `tests/my-week-database.test.ts`, `tests/browser/my-week.spec.ts`.

## Duty rules

Nine departments, 31 duties, with stable keys (`lib/worship-duty/domain.ts` and the catalog above):

- Worship: Presider, Opening Prayer, Thanks Prayer, Closing Prayer
- Usher Sisters: Door, Front, Back
- Usher Brothers: #1, #2, Lobby Security
- Lobby: Desk #1 and #2
- Translation: #1 and #2
- Media: Booth #1 and #2
- Parking Lot: #1 to #5
- Offering: #1 to #6
- Guidance Teachers (stored as `Children's Teachers`): Main Sanctuary #1 and #2, Small Sanctuary #1 and #2

Scheduling rules:

1. Normally one duty per person per service (not per day).
2. The one built-in exception: exactly two duties when they are Thanks Prayer or Closing Prayer plus one usher duty (Door, Front, Back, #1 or #2). Lobby Security is not an usher for this rule. Opening Prayer never pairs. Three duties are always rejected. A Guidance Teacher place may also pair with one usher duty. The owner can approve any other pair in Manage; none are seeded.
3. Eligibility needs active membership, active department membership, the duty qualification, Worship access and availability. A new Unassigned account is not a qualified worker.
4. Unset weekly availability counts as available. A day off blocks that local date; a per-service exception is narrower. Evening availability covers Saturday, Tuesday and feast evenings. Manual-only members may be assigned by hand but are left out of suggestions.
5. Changing availability, asking for a change or withdrawing a request never silently releases a duty. Stale saves fail instead of overwriting another manager. Started or cancelled services and sung song plans are protected history.
6. Each service's start time is authoritative, in America/Los_Angeles regardless of the device; skipped and repeated daylight-saving times are rejected.

Service applicability: every service has a Glory song. Sabbath Day and Third Day have Choir and Closing Prayer. Thanks Prayer applies to the morning service on Sabbath Day or a feast, not Third Day, Prayer Week or Preaching Week. Other worship labels count as feasts; a missing type counts as Sabbath Day. Which services exist is decided only by services created in this app.

## How it is built

- Screens: `app/modules/worship-duty/page.tsx` and `setup/page.tsx`; `components/worship-duty/` (`connected-workspace.tsx`, `monthly-planner.tsx`, `setup-workspace.tsx`).
- API: `app/api/worship-duty/route.ts` and `setup/route.ts`, through `lib/worship-duty/http-handler.ts` and `setup-handler.ts` with whitelisted commands. Signed out returns 401; a stale write (database code 40001) returns 409.
- Database: private `app_private.worship_*` tables and public wrappers `worship_workspace`, `worship_command`, `worship_workspace_v2`, `worship_lookup`, `worship_setup_workspace`, `worship_setup_command` and `worship_batch`, from migrations `20261024160000` (review), `160100` (queries), `160200` (registration: owner-only grant, adds any missing Worship departments), `160300` (setup) and `160400` (operations), plus the access changes in `20261024170000`.
- Data: 19 `app_private.worship_*` tables with row level security and no direct browser access (17 from the first migration, then service-editor grants and setup versions), among them departments (mapped onto the foundation departments), the 27-duty catalog, services (UTC start and end, type, period, lifecycle, version), qualifications, roster preferences, weekly and per-service availability and days off, approved extra pairs (a CHECK forbids Opening Prayer), assignments (one versioned cell per service and duty), requests (tied to the assignment version), song-editor grants, songs and programs, and an audit table. Nothing is cascade-deleted.
- Integrity: writes take the foundation's advisory lock (`741085`) and lock the service row; a database trigger enforces applicability, membership, qualification, availability, the pairing exception and the two-duty maximum, so none of it relies on the browser.

## Checks

```sh
node --experimental-strip-types --test 'tests/worship-duty/worship-duty*.test.ts'
npm run build
```

Real local stack (local Auth, PostgREST and PostgreSQL 16; fictional data; mail only to example.invalid). Build first with `npx next build`, use a new directory for every run and never point it at a hosted backend:

```sh
LVZ_SIGNUP_INTEGRATION=true LVZ_WORSHIP_INTEGRATION=true node tests/integration/start-worship-stack.mjs
LVZ_WORSHIP_INTEGRATION=true node scripts/test-worship-integration.mjs
LVZ_WORSHIP_INTEGRATION=true node scripts/test-worship-browser.mjs
node tests/integration/stop-worship-stack.mjs
```

On a Mac set `LC_ALL=en_US.UTF-8` or PostgreSQL refuses to start. `LVZ_CHROMIUM_PATH` reuses an installed Chromium; `LVZ_WORSHIP_SCREENSHOT_DIR` saves screenshots. Last recorded run (2026-10-24): 9 of 9 integration checks and 47 of 47 browser checks.

## Turning it off

Set `LVZ_WORSHIP_DUTY_ENABLED=false` in Vercel Production and redeploy, or restore the previous deployment. Keep the Worship tables and audit history; never drop them or roll back another module's migration. Any future schema change needs a new migration that sorts after the latest hosted version, a read-only check first, and a ledger entry.
