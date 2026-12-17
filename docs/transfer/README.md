# Bringing four apps into LV Zion Official

Status: prepared December 16, 2026. Nothing here is built, moved or switched yet.

Anthony's direction (2026-12-16): add Preaching Companion, Morning Prayer Gathering, the Bible Study Contact Tracker and The Words of Mother's Love to LV Zion Official, and prepare the transfer in this project. This folder is that preparation: one guide per app, and this page for the order, the shared rules and the decisions.

## Where each app goes

| App | Where it goes in LVZ | What is already there | Steps | Guide |
|---|---|---|---|---|
| Morning Prayer Gathering | Extend `/modules/work-mission-prayer` | Most of it. Missing: one Zoom link, reading links, import, attendance | 7 | [MORNING-PRAYER.md](MORNING-PRAYER.md) |
| The Words of Mother's Love | New `/modules/mothers-love`, plus public pages at `/mothers-love` | Only a Church Display slide that plays the old site | 11 | [MOTHERS-LOVE.md](MOTHERS-LOVE.md) |
| Bible Study Contact Tracker | Extend `/modules/contacts` | The private address book. Missing: activity log, lessons, planned studies | 7 | [BIBLE-STUDY-CONTACTS.md](BIBLE-STUDY-CONTACTS.md) |
| Preaching Companion | Extend `/modules/gospel-planning` | Availability, sessions, confirmation, results. Missing: suggestions, places, group schedule | 6, plus 1 optional | [PREACHING-COMPANION.md](PREACHING-COMPANION.md) |

Only Mother's Love becomes a new tile. The other three would otherwise leave two competing versions of the same thing inside LVZ.

## Source versions

The guides were written against these commits. Before building, compare with the source's current `main`.

| Source repository | Commit | Where its data lives |
|---|---|---|
| `preaching` | `f5fb32a` | Supabase `cvuwdlmlukepwfffpgdu` (shared by several older apps) |
| `morning-prayer-app`, with `wm-groupme-prayer-post` | `933f10d` | Firebase `lv-wm-prayer` |
| `bible-study-contact-tracker` | `5426e95` | The same shared Supabase project, or one browser |
| `mothers-love` | `437b6d0` | The same shared Supabase project, schema `mothers_love` |

LVZ itself was at `50aa030`. Do not pause or delete the shared Supabase project when one move finishes; other apps still use it.

## Do these two things first

1. **Back up the LVZ database.** `church-data-backup` covers the Supabase projects `cvuwdlmlukepwfffpgdu` and `xccetvzppouwrlsmiapt`, but not LVZ's own `otecqlkqirncotytbfns` (checked in `scripts/backup.mjs` and `scripts/sources.mjs` on its `main`, 2026-12-16). LVZ is on Supabase's Pro plan, which normally keeps about seven days of daily backups (the backups themselves were not checked), so the gap is the church's own longer-lasting copy. Add it there and rehearse a restore before any real records move in.
2. **Morning Prayer step 1.** In the code, members without a special grant get no Join button and no Materials: `mpg_private.live_home` reports only explicit grants, while `mpg_private.allowed` lets every member join and read. Confirmed in the code, not on the live site. It needs no decision and can be released alone.

## Order

| Stage | Work | Why here |
|---|---|---|
| A | LVZ backup; Morning Prayer step 1 | Protects what exists and fixes the member view |
| B | Morning Prayer steps 2 to 5 and 7, then its switch | Real members use the old app every weekday, and any browser can still change its schedule |
| C | Mother's Love steps 1 to 9, then Church Display and forwarding | Self-contained, so it can be built beside stage B |
| D | Contacts steps 1 to 4 | Useful with no data to move |
| E | Preaching Companion steps 1 to 6 | Needs meeting places and Gospel roles entered first |
| F | Morning Prayer attendance; Contacts import if the record count justifies it | Optional or dependent on a count |

Monday, January 4, 2027 is the Morning Prayer guide's target, not a commitment. It holds only if steps 1 to 5 are live and every host can sign in.

This does not replace the open Study Rooms plan (pull request 133). That switch is separate and can go ahead on its own.

## Rules for every step

- One step is one pull request. Each guide names its files, tests and finish line.
- Features come in; runtime ties do not. No code, sign-in, endpoint or database of an old app may be needed once its switch is complete. The Church Display sources in `AGENTS.md` stay until Mother's Love replaces its own.
- Real data moves only through a reviewed, repeatable import that Anthony approves for that run. Count first, rehearse with made-up people, compare counts after.
- No database change, deployment, forwarding, or change to an old app without Anthony's yes for that action.
- Old apps stay available as the way back for the period in their guide. Deleting old data is always a separate yes.
- Screens follow the December 2026 redesign. Run `design-pass` before the first layout in each app.
- Use made-up people in tests and previews. Keep names, Zoom links, contacts and submissions out of Git.

## Files more than one app changes

Work on these in one branch at a time, or the branches will collide.

| File or area | Used by |
|---|---|
| `lib/my-week/*`, `components/my-week.tsx` | Contacts step 4, Preaching step 1, and Morning Prayer's My Week tests |
| `lib/assistant/areas.ts` | Any new command, mainly Preaching |
| `lib/module-styles.ts`, `components/app-frame.tsx`, `next.config.ts` | Mother's Love |
| `supabase/migrations`, `docs/HOSTED-MIGRATION-LEDGER.json` | All four. Pick the timestamp when the step is built and read the ledger before applying |
| `AGENTS.md`, `docs/HANDOFF.md`, `docs/USER-MANUAL.md`, `docs/PRODUCT-DECISIONS.md` | All four. The 2026-12-16 direction is already recorded, so the guides' steps that add it can skip that part |

Later migrations have replaced some original functions. Always start from the newest definition, not the first one.

## Decisions for Anthony

None of these is decided yet. The recommendation is what the guide assumes. Each guide has the reasons and the smaller choices.

| Needed before | Decision | Recommendation |
|---|---|---|
| Morning Prayer step 3 | May any placed member ask to host, and may all signed-in members see host names? | Yes to both; every request still needs approval |
| Morning Prayer step 5 | After the switch, is LVZ or the Google Sheet the master schedule? | LVZ, with an import button for a new year |
| Morning Prayer switch | What time does it really end, how early may people join, and which Monday is the switch? | 30 minutes early; January 4 if ready. Only Anthony knows the end time |
| Morning Prayer switch | Change the Zoom passcode? | Yes, the current link has been public |
| Mother's Love step 3 | Can guests still share, read and like without an account? | Yes |
| Mother's Love step 4 | Look of the public pages and TV | Keep the approved campaign look there; LVZ look for members and managers |
| Mother's Love import | Move all history, including private sender names? | Yes; only managers see sender names |
| Mother's Love release | Who reviews recognitions besides Anthony? | Name at least one person |
| Contacts step 2 | Should members be able to share contacts? (Also settles Preaching Companion) | No, keep them private to each member |
| Contacts step 5 | Allow a count-only check of the old records? | Yes, counts only, then decide whether an import is worth building |
| Preaching step 2 | Bring the 290 starting places? | Yes, after a manager reviews them |
| Preaching step 3 | May the app suggest partners and cast lots? | Yes, for leaders only, always as a proposal |

## Not verified

The guides come from code and documents. No live database, signed-in screen or physical phone was checked. Each guide ends with its own list.
