# Product decisions

Anthony's standing product decisions for LV Zion Official, newest rules first within each topic. AGENTS.md holds the ones every change must follow and wins if this page ever disagrees. Module-specific choices are in each module guide.

## Scope

- **Fresh start (2026-10-16).** LV Zion Official is a self-contained app at https://lvz.app with its own sign-in, members, permissions, calendars and data. Only explicitly approved requirements apply. A design reference approves appearance or interaction, never data, schedules or dependencies. Production schedules, events, assignments and materials start empty and are entered deliberately; empty calendars are valid. Fictional content never appears as production fallback. Preserve existing accounts, grants and intentionally entered records; remove only positively identified unintended defaults and log the correction.
- **Approved outside source (2026-11-13).** Only Church Display may read outside data: the public study-room lobby feed, until the booking handover. Mother's Love has been inside LVZ since December 22 (details in AGENTS.md and the [Church Display guide](continuous-display/README.md)).
- Prefer included plans; no purchases, paid overages, roster imports, bulk invitations, permanent deletion or widened grants without Anthony's approval. A roster import also needs explicit scope, a duplicate review and a recovery plan. External security review was waived on 2026-10-14; tests and access controls were not.

## Access and organization (2026-10-24)

These replace the earlier "module access only by explicit grant" rule, the Study Rooms leader-access rules (2026-10-16) and "leadership follows the leader's own placement".

- Every approved app is open to every signed-in member (confirmed account, enabled account link), including Unassigned members, for ordinary use. Managing needs an explicit `manager` grant. Each app's own privacy rules still apply.
- The bootstrap owner manages every approved app, including future ones, with no grant rows.
- Placement is Age category, then Group, then an optional Unit. Leadership is independent of placement.
- Details and authority table: [Organization workflow](ORGANIZATION-WORKFLOW.md).

Still in force from the original design (2026-10-14):

- Organizational, department and technical authority are independent; none implies another, and none implies app management.
- A member has one current primary placement and may belong to several departments. Member records are separate from sign-in accounts.
- The ordinary directory shows names only, within the member's own group. Other members' contact details are never exposed.
- Moves to another group need the receiving group's acceptance unless done by organization authority. Placement, appointment and audit history are kept; suspended members lose access without losing history. Appointments last until ended.
- Leaving a group removes the access that came from that group; unrelated department rights continue until changed separately.
- Never hard-code organization names into authorization logic.

## Sign-in and signup

- Self-service signup is on. Members give their first name, last name and email, open the emailed link and choose a password (December 23, 2026). Confirmed accounts start Unassigned until a leader verifies identity and membership independently and places them. Names alone never establish identity.
- Password minimum is six characters (maximum 128), the same for signup, invitations and recovery. The owner chooses his own password; no invented credentials or shared email identities.
- Sign-in accepts an email or an invitation username without revealing whether an account exists.
- Existing unlinked member records are invited, never duplicated.

## Look and navigation

- **December 2026 redesign (2026-12-10 and 2026-12-11).** One near-colorless look for every app, light and dark with the phone. Concert, the Mother's Love public pages and the TV keep their own. It replaced Liquid Opal, the palette per app and the center Apps button. Rules: AGENTS.md and the [design contract](design/LVZ-DESIGN-CONTRACT.md).
- **Compact core apps (2026-12-21).** Compact rows, one clear action, short labels. [Pattern](design/redesign-2026-12/LVZ-APP.md#compact-core-apps).
- **Apps in the header.** Search and Apps sit in one pill on the right. The Apps list shows only what the server authorizes.
- Phone first. Home shows the member's week, notifications and up to eight favorite apps; Profile is in the header and More. Activity detail opens in an accessible bottom sheet. Initial setup is short and skippable.
- Notifications stay generic: the database stores no notice body or private email, and members mark only their own notices read. Detailed previews and optional push need a separate confidentiality review first.
- Launch in English with room for translation later. Search covers everything the member can already open (tk-d19, December 2026; [how](PLATFORM.md#search)). Offline use is limited to a neutral offline page.

## Data and safety

- PostgreSQL row level security and trusted server checks decide access; never hidden navigation, client role switches or identity sent by the browser.
- Consequential changes are transactional, idempotent and audited with actor, time, reason and safe before and after details.
- Fixtures live only in disposable tests. No secrets, personal records or service keys in Git, browser bundles or public settings.
- Prefer efficient queries and incremental updates; avoid polling all data every few seconds.

## Testing and release

- **Full suites need Anthony's explicit approval (2026-10-17).** Run focused checks for each change; see [PLATFORM.md](PLATFORM.md#checks).
- Releases are deliberate: automatic Git deployments stay off. Report synthetic checks, real signed-in transactions and physical-device checks separately.

## Module decisions

| Date | Decision | Where |
|---|---|---|
| 2026-12-21 | Guidance Teacher means sitting with the children during worship: four positions in Worship Duty, no separate app | [Worship Duty](worship-duty/README.md#guidance-teacher) |
| 2026-11-12 | Healing Concert: no participation score | [Concert](concert/README.md) |
| 2026-11-13 | Church Display: lvz.app/display plays the published playlist without pairing and can go full screen ("just have the link able to show this and be able to be full screen mode") | [Church Display](continuous-display/README.md#the-tv) |
| 2026-11-13 | Church Display: videos play with sound (after one tap where the browser requires it) and full screen turns to landscape ("Sound needs to play and full screen needs to auto landscape.") | [Church Display](continuous-display/README.md#the-tv) |
| 2026-11-15 | Church Display: "Take turns" slides rotate, two per loop, for the 11 concert promos ("All 11 but in a rotation") | [Church Display](continuous-display/README.md#what-a-manager-can-do) |
| 2026-11-21 | Healing Concert registration keeps the original leaf sweep, varied only a little; no generated images; playable examples before publishing | AGENTS.md, [Concert](concert/README.md) |
| 2026-12-02 | Our Group: Bible study student names are visible to the whole group | [Our Group](group-goals/README.md) |
