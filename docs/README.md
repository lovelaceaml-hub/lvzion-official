# LV Zion Official documentation

Start with [AGENTS.md](../AGENTS.md) (standing rules and Anthony's dated decisions), then the [handoff](HANDOFF.md) (what is live and what is open).

## Whole app

| Document | What it covers |
|---|---|
| [HANDOFF.md](HANDOFF.md) | Current status, live apps, open items, release history |
| [PLATFORM.md](PLATFORM.md) | Hosting targets, releasing, sign-in and signup, settings, checks, security advisor notes |
| [PRODUCT-DECISIONS.md](PRODUCT-DECISIONS.md) | Anthony's product decisions by topic |
| [ORGANIZATION-WORKFLOW.md](ORGANIZATION-WORKFLOW.md) | Age categories, groups, units, placement, leadership and who may change what |
| [USER-MANUAL.md](USER-MANUAL.md) | Member guide: signing in, getting around, each app, placing members |
| [design/LVZ-DESIGN-CONTRACT.md](design/LVZ-DESIGN-CONTRACT.md) | Shared tokens, building blocks and how an app adopts the design |
| [design/redesign-2026-12/LVZ-APP.md](design/redesign-2026-12/LVZ-APP.md) | December 2026 redesign, compact pattern and sheep mapping |
| [design/iphone-duo/README.md](design/iphone-duo/README.md) | Layout rules for both iPhone Duo screens |
| [design/2026-12-23-critique.md](design/2026-12-23-critique.md) | Whole-app design critique and its scores, the baseline for the next one |
| [plans/ONE-CHURCH-APP.md](plans/ONE-CHURCH-APP.md) | The December plan for one church app. Older migrations refer to it; the handoff has the current state |
| [BACKUP.md](BACKUP.md) | Nightly encrypted backup to Google Drive, its restore check, setup and restoring |
| [HOSTED-MIGRATION-LEDGER.json](HOSTED-MIGRATION-LEDGER.json) | Hosted and repository migration versions; read before any SQL |
| [assistant-api.md](assistant-api.md) and [assistant-release.md](assistant-release.md) | Little Assistant API, switches and data sent to the model. [Confirmation recovery](assistant-confirmation-recovery.md) is a design for a later change |

## Apps

| App | Guide |
|---|---|
| Study Rooms | [study-rooms/README.md](study-rooms/README.md) |
| Accounts and sign-in | [accounts/README.md](accounts/README.md) |
| Contacts | [contacts/README.md](contacts/README.md) |
| Work Mission · Morning Prayer | [morning-prayer/README.md](morning-prayer/README.md) |
| Church Display | [continuous-display/README.md](continuous-display/README.md) |
| Worship Duty | [worship-duty/README.md](worship-duty/README.md) |
| Preaching | [preaching/README.md](preaching/README.md) |
| Mother's Love | [mothers-love/README.md](mothers-love/README.md) |
| Groups & Gospel Planning (retired, now in Our Group) | [gospel-planning/README.md](gospel-planning/README.md) |
| Event Invitation and Registration (concert) | [concert/README.md](concert/README.md), [Google Sheet receiver](concert/google-sheets/README.md) |
| Our Group | [group-goals/README.md](group-goals/README.md) |
| Media Team | [Workspace and access](media-team/README.md) |
| Scheduled job receipts (Talk, Concert) | [Verification and rollback](notifications/job-receipts.md) |
| Talk reports, leader rooms and prayer replies | [Reports](talk/moderation-api.md), [leader rooms](talk/group-leaders.md), [prayer replies](talk/prayer-replies.md) |
| Announcements | [announcements/README.md](announcements/README.md) |
| Talk (group boards and unit chats) | [talk/README.md](talk/README.md) |
| Notifications, calendar link, Needs you (shared) | [notifications/README.md](notifications/README.md), privacy note [notifications/PRIVACY.md](notifications/PRIVACY.md) |
| Lobby check-in stations | [qr/README.md](qr/README.md) |

## Reference files kept beside the guides

These are read by tests or scripts, or record a one-time owner step. They are never instructions to replay SQL against the hosted database.

- `continuous-display/live-schema-review.sql`: loaded by the Church Display database tests.
- `continuous-display/live-activation.sql`: the owner-only script that registered Church Display and created the Lobby Display screen.
- `morning-prayer/schema-review.sql`: the R2 review schema loaded by `tests/morning-prayer/morning-prayer-database.test.ts`.
- `concert/google-sheets/Code.gs`: the Apps Script attendance sheet receiver, also loaded by `tests/concert/concert-sheet-receiver.test.ts`.

Older release receipts, step plans, screenshots and evidence files were removed in December 2026. Git history keeps them.
