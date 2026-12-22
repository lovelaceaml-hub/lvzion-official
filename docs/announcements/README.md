# Announcements

Church notices at [/modules/announcements](https://lvz.app/modules/announcements). Requested by Anthony on December 16, 2026, so that an iPhone Home Screen widget can show lvz.app announcements. In the one app plan (Announcements tab) it becomes the single notice channel: aimed at the right people, members only unless a manager chooses public, and read by the church TV and the phone widget from their own lists.

## Decisions built

Anthony's Announcements decisions an-d01 to an-d06 were unanswered on December 18, 2026, so the plan's recommended options are built. If he chooses otherwise, change this section and the code together.

- **an-d01 a:** new notices start members only, in the database as well as the screen. "Also show publicly" is a separate switch, never pre-ticked.
- **an-d02 a:** a notice is for everyone, one group, one unit or one department.
- **an-d03 a:** named managers (and the owner) post to anyone; a group leader posts to their own group and its units. Leaders never post publicly or to the TV.
- **an-d04 a:** the church TV reads notices marked **Show on the church TV** from this module (Church Display wiring is the Display thread's step).
- **an-d05 a:** Anthony's Signal announcements robot (church-announcements repository) stays outside lvz.app. Nothing reads Signal here.
- **an-d06 a:** making that repository private is his click; it is not part of this module.

## What members see

**Pinned** notices first, then **Latest**, newest first. Each shows its title, who it is for in small grey text (Everyone, the group, unit or department name), an optional message, link and last day. A notice disappears after its last day (Las Vegas date) or when it is removed. Members see only the notices aimed at them: the database checks every read. Nothing is seeded; the app starts empty.

Who reads a notice:

| Audience | Readers |
|---|---|
| Everyone | Every signed-in member, including Unassigned members |
| Group | Members placed in the group, and that group's leaders |
| Unit | Members placed in the unit, its unit leaders and the leaders of its group |
| Department | The department's current members and its department managers |

Managers see every notice so they can look after them; an author always sees their own.

## Who can post

| Who | Audiences | Public, TV |
|---|---|---|
| Owner and anyone with a `manager` grant on `announcements` | Everyone, any active group, unit or department | Yes, for notices to everyone only |
| A group leader (current `group_leader` appointment) | Their own group and its units | No |
| Anyone else | None | No |

The owner, managers and authors can **Pin** or **Unpin** and **Remove** (with the app's confirmation sheet). A removed notice is hidden; its history is kept. Department managers do not post yet (plan suggestion an-s04, later).

**First day (optional)** writes a notice ahead: until then only its author and managers see it, under **Starting later**, and it is on neither feed. A first day of today means now. Last days in the past are refused.

## Bad-language hold (outside screens)

A notice for everyone switched to **Also show publicly** or **Show on the church TV** passes the shared public-page kit word list (`app_private.public_text_needs_hold`, the same list Mother's Love uses; `lib/public-kit/hold.ts` mirrors it for the form's early warning). A match **holds** it: members in the app still read it, but it stays off the widget feed and the TV list until a manager taps **Release** (it shows **Held for review** to managers and its author). It never blocks, and no AI reads anything. The TV is held too, because visitors see it. A database trigger runs the check on every insert and whenever a notice is switched to public or TV, whatever path wrote it. Members-only notices are never held.

## Phone widget feed (public)

`GET https://lvz.app/api/announcements/feed` is public and read-only. It returns only current notices **for everyone** that a manager switched to **Also show publicly**, pinned first, with `id`, `title`, `body`, `link`, `endsOn` and `postedAt` (`version: 1`). It carries no author, audience or member detail and is cached for one minute, so a removed notice can stay on a widget for up to a minute. The route reads `public.public_announcements()` with the server's trusted key; browsers and signed-in members cannot call that function.

## Church TV list (server only)

`lib/announcements/tv.ts` `tvAnnouncements()` returns current notices for everyone marked **Show on the church TV**, pinned first, in the same shape as the widget feed (plan suggestion an-s05). There is deliberately no public route for it: a TV notice need not be public. Church Display reads it on the server for published Announcements slides. The display gets the notice title and message. Managers see **TV scheduled** before the first day and **Held for review** while an outside notice is on hold.

## Home

Plan suggestion an-s02 is built: when a notice the member can read is pinned and showing today, Home puts its title on one line above **Needs you** (`lib/home/pinned.ts`); tapping it opens Announcements. It reads `GET /api/announcements` (pinned first) only when Announcements is open to the member, and shows nothing when nothing is pinned or the read fails.

## Database

- `20261216140000_announcements.sql`: tables `app_private.announcements` and `app_private.announcement_receipts` (RLS on, no browser grants), the approved module row, `announcements_workspace()`, `announcements_command(jsonb)` and `public_announcements()`.
- `20261218204700_announcements_audiences.sql`: members-only default, `audience` with `group_id`, `unit_id` or `department_id`, `on_tv`, `pinned` (with who and when), `starts_on`; table checks that only a notice for everyone can be public or on the TV; `announcement_visible` and `announcement_poster` (who reads, who posts); new `pin` command; `tv_announcements()` for the server only. Applied in the December 18 batch ([ledger](../HOSTED-MIGRATION-LEDGER.json)).

- `20261219013000_announcements_hold.sql`: `public_review` (clear or held, with who released it and when), the hold trigger, `announcements_release(jsonb)` (managers only) and both outside lists skipping held notices. Needs `20261218213000_mothers_love` (the shared word list) first. Applied in the December 18 batch.

Commands (`POST /api/announcements/command`, idempotent by `requestId`): `post` (`title`, `body`, `link`, `audience {kind,id}`, `public`, `onTv`, `pinned`, `startsOn`, `endsOn`), `pin` (`id`, `pinned`), `remove` (`id`), `release` (`id`, managers only). A post without `audience` is for everyone.

## Not built yet

- Our Group's board pins renamed "Pinned on the board": other threads' screens.
- Duty and room notices (an-f14) and other modules posting through the same rules (an-p09): after the Worship Duty and Study Rooms switches.
- Little drafting a notice for a manager to check (an-f15): after Little's field list for this module is approved.
- Notice to phones (an-s01), notice kinds (an-s07), weekly digest (an-s08), share to GroupMe (an-s09): later.

## Checks

- `node --experimental-strip-types --test tests/announcements/announcements.test.ts` (contract, feed shape, server-only TV list, form defaults)
- `node --experimental-strip-types --test tests/announcements/announcements-database.test.ts` (PGlite on the real migrations: read, post, remove, expiry, public feed, refusals)
- `node --experimental-strip-types --test tests/announcements/announcements-audiences-database.test.ts` (PGlite: each audience, who may post, public and TV lists, first day, pinning)
- `node scripts/test-app-frame-browser.mjs list-pages.spec.ts` and `announcements-audiences.spec.ts` (phone, Duo inner and desktop sizes: sections, audience picker, switches, confirmation sheet)

## Got it review

[Clickable comparison](got-it-preview.html) uses fictional notices and local state. Review the member before and after, the manager count, and a failed save followed by a retry. Anthony approved Got it and aggregate counts on December 18, 2026. The approval covers one acknowledgment per member, totals visible only to Announcements managers and the owner, and no list of names.

The December 18 release applied the acknowledgment migration, which adds two authenticated functions. `announcements_acknowledgment_workspace()` preserves the signed-in workspace order and adds `canAcknowledge` and `acknowledged` per item. Only an Announcements manager or the owner receives `acknowledgmentCount`. The count is the number of recorded member acknowledgments, including receipts accepted before a member later left the audience. No recipient list, percentage, or identities are returned.

`announcements_acknowledge(p_announcement_id uuid)` accepts only the signed-in member’s own acknowledgment of a current notice addressed to them. Manager and author access alone does not qualify. Replaying the same member and notice returns the same success while the notice remains eligible, with one receipt and the original timestamp. A revoked member cannot acknowledge using an earlier view. The Announcements screen requests the acknowledgment workspace. While the migration is absent, it falls back to the existing workspace and omits acknowledgment controls. Talk Activity links to the notice while it is awaiting acknowledgment for that member. The destination focuses the notice when it is available or shows an unavailable message when it has expired, been removed or moved out of the member’s audience. Home, the widget and the TV continue to use their existing reads.

A signed-in browser opened the workspace after release. Acknowledgment of a real post remains unverified. To roll back, remove the acknowledgment UI and callers. If the RPCs must also be disabled, revoke authenticated execution through a reviewed follow-up migration and retain the receipts.
