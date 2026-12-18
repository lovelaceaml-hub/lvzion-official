# Church Display

[Manage](https://lvz.app/modules/continuous-display) · [TV link](https://lvz.app/display)

The church TV inside LV Zion Official. Managers prepare slides, approve the exact saved revision and publish it; the TV plays only published, in-window slides. Since Anthony's 2026-10-24 open-access decision every signed-in member can open the app, but members see a "cannot manage" notice; management needs the module `manager` grant (or the owner), and each screen still has its own edit, approve, publish and device permissions.

## Current state

- One screen, Lobby Display. Last recorded publication: v3 on 2026-11-13 (window 2026-11-13 to 2027-02-10): the Shake Nevada video (60 s), The Words of Mother's Love (2 minutes), flyers that each stop on their own end date, and the Study rooms board (20 s). Files are in the private `display-media` bucket.
- The open link lvz.app/display plays it without pairing. No TV has been paired, and no physical TV check has been done.
- Content so far was added by an agent at Anthony's request: files uploaded to `display-media` with the lvz.app Supabase secret key, which is saved as a network secret on the "lvzion-official" cloud environment (never in Git), then saved, approved and published through the database under the owner's account, with the same checks and audit rows as the app.
- Last display release: migrations through `20261115150000_display_rotation.sql`; the media and rooms release was deployment `dpl_82tboxaBzGMdaCX2WSXfiDQad2iZ` (PR #83).

## What a manager can do

Apps, Church Display. Tabs: **Content**, **Playlist**, **Publish**, **Screens**.

- **Add a slide** with one tap: Text, Picture, Video, Study rooms or Mother's Love (at most 32 slides). **Remove slide** deletes it from the draft; **Content type** changes it. Text slides are Announcement, Schedule (a date and up to three activities), Event (date, time, location) or Campaign, each with a presentation style.
- **Picture:** JPG, PNG or WebP up to 50 MB; "Show the whole picture" (a blurred copy fills the edges) or "Fill the screen"; optional caption.
- **Video:** MP4 or WebM up to 50 MB; the duration is filled from the video's length. The TV plays with sound after one tap on the screen (browsers require it; a "Tap for sound" button shows when blocked) and moves on when the video ends.
- **Study rooms:** today's bookings from the lvrooms.web.app public lobby feed, room and time only, never who booked. The booking in progress is marked "In use now", finished ones drop off, up to seven rows then "and N more later today". If the feed is down the slide says "Room bookings are not available right now." With `LVZ_ROOMS_TV_SOURCE=lvz` the slide shows lvz.app's own Study Rooms bookings instead, also room and time only; a hold looks like any other booking. It is unset until the Study Rooms switch day, and the two sources are never mixed.
- **Mother's Love** (20 to 900 seconds, default 2 minutes) plays the real Mother's Love TV with its song. The server checks the public feed every 10 seconds for the newest recognition's id and time only; when a newer one appears the TV jumps to this slide at once and opens it with `?welcome=<id>`. lvz.app's own rebuilt TV is ready at `/mothers-love/tv` (one app plan A2, [Mother's Love guide](../mothers-love/README.md#tv-slide-slice-4)); setting `NEXT_PUBLIC_LVZ_MOTHERS_LOVE_TV=native` and releasing switches this slide and the jump to it over to this app's own records.
- **Take turns:** neighbouring slides marked "Take turns" form a group, and each loop of the TV plays only the next two of the group, so every member comes around over the loops (built for the 11 Healing Concert song promos).
- **Timing:** each slide has a duration (text 8 to 60 s, picture 5 to 300 s, video 5 to 900 s, rooms 8 to 120 s) and an optional "Show only during specific dates and times" window inside the playlist's publication window. All times are Las Vegas time.
- **Publish:** Save draft does not publish. Approve the exact saved revision, then publish it as a new version. An approved slide can be featured for 1 to 30 minutes ("Feature approved slide", "End emphasis"). An earlier approved, unexpired publication can be restored as a new version.
- **Screens:** motion per screen (Standard, Calm, Lively or Still; the device's reduced-motion setting always wins), optional weekday operating hours (outside them the TV shows a neutral screen; the app never powers a TV on or off), and an optional five-minute pairing code for a TV opened at lvz.app/display?pair=1, revocable later. Only the owner can create screens, up to eight.

## The TV

- lvz.app/display plays the main (oldest) screen's published playlist for anyone who opens it. A Full screen button shows on load, mouse move or tap and hides after 4 seconds; double-click or F also toggles it. Full screen asks for landscape and turns the display sideways where the device cannot rotate.
- A paired TV holds a revocable HttpOnly screen cookie and a server-checked content lease of at most 30 seconds, and checks for updates every 12 seconds. A failed connection, expired publication, empty playlist or out-of-hours screen shows a neutral fallback.
- Drafts, devices, member records and credentials never reach the TV.

## Outside sources

Only the two Anthony approved on 2026-11-13 (see AGENTS.md): the study-room lobby feed and the Mother's Love TV plus its color-polish feed. Mother's Love allows lvz.app to frame its renderer (mothers-love PR #57).

## How it is built

- Screens: `app/modules/continuous-display/page.tsx`, `components/display-manager.tsx`, `components/display-operations-controls.tsx`, `components/display-media-picker.tsx`; TV: `app/display/page.tsx`, `components/display-player.tsx`, `components/display-visual.tsx`.
- API: `app/api/display/manage`, `app/api/display/device`, `app/api/display/media` (redirects to a short signed link only for a TV whose published playlist uses the file, or a manager previewing a screen they hold a permission on).
- Rules: `lib/continuous-display/live-contract.ts` (slides, durations, rotation), `operations.ts`, `rooms.ts` (projects the lobby feed to room and time for today) and `mothers-love.ts`; `lib/server/rooms-feed.ts` reads the lobby feed at most once a minute and only when a published slide needs it.
- Database: private schema `display_private` (row level security, no browser table grants; device calls are `service_role` only). Migrations `20261014223341` (schema), `20261014230147` (operations), `20261015004620` (motion), `20261024170000` (open access), `20261113220000` (media and rooms), `20261113233000` (open link, `display_public_snapshot()`), `20261113235000` (Mother's Love), `20261115150000` (rotation).
- Uploads go to the private `display-media` bucket with no storage policies; a manager gets a one-time upload link after `display_media_authorize(screen,'upload')`, and file names are random and chosen by the server.
- [live-schema-review.sql](live-schema-review.sql) is a copy of the first migration that `tests/display-live-db.test.ts` and `tests/display-operations-db.test.ts` read.
- [live-activation.sql](live-activation.sql) is the owner-only script that registered the module and created the Lobby Display after the first deployment. No migration does this, so keep it as the record; it reads the existing bootstrap owner and holds no account details.

Supabase Security Advisor flags the `authenticated` security-definer display functions. Each checks the verified member and the explicit permission; the warning is kept visible, not suppressed.

## Checks

```sh
node --experimental-strip-types --test tests/display-*.test.ts
npm run build
npx playwright test tests/browser/display-*.spec.ts
```

Browser tests use fictional data. Never yet verified: a signed-in manager upload on lvz.app, the live rooms feed through lvz.app, and a physical TV.

## Turning it off

Revoke paired devices from Screens, end the publication window or mark the module draft, and redeploy an earlier build if needed. Keep publications and audit rows; never drop display tables as a rollback.
