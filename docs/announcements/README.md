# Announcements

Short church notices that managers post and every signed-in member reads, at [/modules/announcements](https://lvz.app/modules/announcements). Requested by Anthony on December 16, 2026, so that an iPhone Home Screen widget can show lvz.app announcements.

## What members see

The current announcements, newest first: title, optional message, optional link and an optional last day. An announcement disappears after its last day (Las Vegas date) or when a manager removes it. Nothing is seeded; the app starts empty.

## Who can post

The owner (everywhere, as with every app) and anyone with a `manager` grant on the `announcements` module. Managers use **New announcement**, and **Remove** on a card. Every signed-in member can read.

## Phone widget feed

`GET https://lvz.app/api/announcements/feed` is public and read-only. It returns only current announcements whose **Show on phone widgets** box was ticked when they were posted (the box starts ticked), with `id`, `title`, `body`, `link`, `endsOn` and `postedAt`. It carries no author or member detail and is cached for one minute. Untick the box for members-only news.

The route reads `public.public_announcements()` with the server's trusted key; browsers and signed-in members cannot call that function directly.

## Database

Migration `20261216140000_announcements.sql`: tables `app_private.announcements` and `app_private.announcement_receipts` (RLS on, no browser grants), the approved module row, `announcements_workspace()`, `announcements_command(jsonb)` (ops `post` and `remove`, idempotent by `requestId`) and `public_announcements()`.

## Checks

- `node --experimental-strip-types --test tests/announcements.test.ts` (contract and feed shape)
- `node --experimental-strip-types --test tests/announcements-database.test.ts` (PGlite on the real migrations: read, post, remove, expiry, public feed, refusals)
- `node scripts/test-app-frame-browser.mjs list-pages.spec.ts` (heading, margins and the pinned button at phone and desktop size, for a manager and a member, with and without announcements)
- `npm run test:db`
