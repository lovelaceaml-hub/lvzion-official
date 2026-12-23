# LV Zion Official

A self-contained, phone-first Next.js app for Las Vegas Zion at [lvz.app](https://lvz.app), with its own Supabase database, sign-in, members and schedules.

**Quick links:** [Live app](https://lvz.app) · [Create an account](https://lvz.app/sign-up) · [Handoff (current status)](docs/HANDOFF.md) · [Documentation index](docs/README.md) · [Member guide](docs/USER-MANUAL.md) · [Platform, release and checks](docs/PLATFORM.md) · [Agent rules](AGENTS.md)

## Apps

Every approved app is open to every signed-in member, including new Unassigned members; managing an app needs a manager grant, and the owner manages all of them (Anthony, 2026-10-24).

The [December 2026 redesign](docs/design/redesign-2026-12/LVZ-APP.md) describes the released look. Production release is deliberate; automatic Git deployment and unrequested previews remain disabled.

| App | Live | Guide |
|---|---|---|
| [Study Rooms](https://lvz.app/modules/study-rooms) | 2026-10-14 | [guide](docs/study-rooms/README.md) |
| [Contacts](https://lvz.app/modules/contacts) | 2026-10-14 | [guide](docs/contacts/README.md) |
| [Work Mission · Morning Prayer](https://lvz.app/modules/work-mission-prayer) | 2026-10-14 | [guide](docs/morning-prayer/README.md) |
| [Church Display](https://lvz.app/modules/continuous-display) (TV at [/display](https://lvz.app/display)) | 2026-10-14 | [guide](docs/continuous-display/README.md) |
| [Worship Duty](https://lvz.app/modules/worship-duty) | 2026-10-24 | [guide](docs/worship-duty/README.md) |
| [Event Invitation and Registration](https://lvz.app/modules/concert) (public [invitation](https://lvz.app/concert/rsvp)) | 2026-11-12 | [guide](docs/concert/README.md) |
| [Our Group](https://lvz.app/modules/group-goals) | 2026-12-02 | [guide](docs/group-goals/README.md) |
| [Preaching](https://lvz.app/modules/preaching) | 2026-12-18 | [guide](docs/preaching/README.md) |
| [Announcements](https://lvz.app/modules/announcements) | 2026-12-15 | [guide](docs/announcements/README.md) |
| [Talk](https://lvz.app/talk) (header button) | 2026-12-18 | [guide](docs/talk/README.md) |
| [Mother's Love](https://lvz.app/modules/mothers-love) (public [feed](https://lvz.app/mothers-love)) | 2026-12-22 | [guide](docs/mothers-love/README.md) |
| [Media Team](https://lvz.app/modules/media-team) | 2026-12-18 | [guide](docs/media-team/README.md) |
| [Lobby check-in stations](https://lvz.app/qr) | 2026-11-30 | [guide](docs/qr/README.md) |

New accounts start Unassigned to age category, group and unit until a leader places them ([organization workflow](docs/ORGANIZATION-WORKFLOW.md)).

## Development

Use Node 24, the committed lockfile and `npm_config_cache=/tmp/npm-cache`.

```sh
npm ci --ignore-scripts
npm run build                                               # type check, then the Next.js build (no tests)
node --experimental-strip-types --test tests/<file>.test.ts # one unit or database test file
npx playwright test tests/browser/<file>.spec.ts            # one browser spec on a loopback server
```

Run the focused checks for your change. A full suite (`npm test`, `npm run test:db`, all of `npm run test:browser`) needs Anthony's explicit approval for that run. The local Auth integration stack, roster rehearsal and every setting name are in [PLATFORM.md](docs/PLATFORM.md#checks).

The fictional preview routes (`/member-preview`, `/roster-preview`, `/enrollment-preview`, `/experience-preview`, `/display-operations-review`) drive the browser tests; in production they redirect to sign-in or return not found.

Project connectors: `.mcp.json` gives Claude Code sessions in this folder a Supabase connector locked to this app's database (`supabase-lvz`) and a Vercel connector locked to this project (`vercel-lvz`). Both sign in through the provider, with no keys in the repository. `.claude/settings.json` lets agents read without asking and asks before running SQL, applying migrations, deploying or changing project settings.

## Rules that matter most

- Release deliberately: automatic Git deployments are off. Target only https://lvz.app and Supabase project `otecqlkqirncotytbfns`.
- Read the [migration ledger](docs/HOSTED-MIGRATION-LEDGER.json) before any SQL; apply only pending, tested migrations and record them.
- Keep secrets, member records and private emails out of Git, logs and screenshots. Fixtures never become production data.
- Full detail: [AGENTS.md](AGENTS.md), [PLATFORM.md](docs/PLATFORM.md).
