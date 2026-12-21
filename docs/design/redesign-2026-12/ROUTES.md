# Route checklist: December 2026 redesign

Every page in `app/` and its status. "Redesigned" means the page runs on the shared design system (tokens, header, drawer, bottom bar, lists, forms, dialogs, pickers, empty states, buttons, motion) in light and dark. "Checked" means it was opened in a phone-size browser in light and dark (fictional data). Screenshots are in `screenshots/lvz/` (each name has `-light` and `-dark`; phone 390x844 at 2x; `-desktop-` ones are 1440x900).

**Signed-in pages** are checked with a test-only stand-in for Supabase (`scripts/local-supabase-stub.mjs`): the real migrations in an in-process PostgreSQL with fictional members, on the fixed local address the app accepts only in local test mode. Production refuses any other database address, so it never uses it. Run `node scripts/test-signed-in-pages.mjs` (add `LVZ_SIGNED_IN_SHOTS=<folder>` for screenshots). Public and preview pages: `LVZ_ROUTE_SHOTS=<folder> npx playwright test route-shots`.

**Not blocked any more.** Still worth doing on a phone: a real signed-in check on lvz.app after release.

Last updated: December 11, 2026.

| Route | What it is | Redesigned | Checked (light and dark) | Screenshot |
|---|---|---|---|---|
| `/` | Sign in (home when signed out) | Yes | Yes | `routes/sign-in-*` |
| `/sign-in` | Sign in | Yes | Yes | `routes/sign-in-*` |
| `/sign-up` | Create account | Yes | Yes | `routes/sign-up-*` |
| `/signup/confirm` | Confirm email | Yes | Yes | `routes/signup-confirm-*` |
| `/activate` | Activate an invited account | Yes | Yes | `routes/activate-*` |
| `/request-access` | Request access to an existing record | Yes | Yes | `routes/request-access-*` |
| `/reset-password` | Password recovery | Yes | Yes | `routes/reset-password-*` |
| `/auth/continue` | Sign-in hand-off (redirect only) | n/a | n/a | n/a |
| `/install` | Install the app | Yes | Yes | `routes/install-*` |
| `/appearance` | Light, dark or System, and grouped settings cards | Yes (choice cards, grouped settings rows) | Yes, signed in (stand-in) | `routes/appearance-*` |
| `/members` | Member home | Yes | Yes, signed in (stand-in) | `routes/members-home-*` (phone and desktop) |
| `/members/manage` | Members app: profile, directory, organization | Yes | Yes, signed in as the owner (stand-in) | `routes/members-manage-*` (phone and desktop) |
| `/experience-preview` | Fictional member home | Yes | Yes | `routes/experience-preview-*` |
| `/member-preview` | Fictional members workspace | Yes | Yes | `routes/member-preview-*` |
| `/enrollment-preview` | Fictional signup lifecycle | Yes | Yes | `routes/enrollment-preview-*` |
| `/roster-preview` | Fictional roster import rehearsal | Yes (own colors and serif title replaced) | Yes | `routes/roster-preview-*` |
| `/modules/[key]` | Module landing (opened as `/modules/group-goals`) | Yes | Yes, signed in (stand-in) | `routes/module-landing-*` |
| `/modules/worship-duty` | Worship Duty (Manage: overview with floating tiles and pager, step list on phones, quiet table on computers) | Yes | Yes, signed in (stand-in) and via `/worship-duty-preview` | `routes/worship-duty-*` (phone and desktop), plus `tab-*`, `manage-steps-*`, `desktop-manage-home-*`, `desktop-manage-table-*`, `sheep-*`, `picker-*`, `assistant-*`, `desktop-schedule-*` |
| `/modules/worship-duty/setup` | Worship Duty setup (owner) | Yes | Yes, signed in as the owner (stand-in) | `routes/worship-setup-*` |
| `/worship-duty-preview` | Fictional Worship Duty (tests) | Yes | Yes | `tab-*` |
| `/modules/study-rooms` | Study Rooms | Yes | Yes, signed in (stand-in) and fixture (Schedule, Bookings, More) | `routes/study-rooms-*` (phone and desktop) |
| `/modules/study-rooms/members` | Study Rooms: who can book | Yes | Yes, signed in as the owner (stand-in) | `routes/study-rooms-members-*` |
| `/modules/contacts` | Contacts | Yes (pinned "Add contact") | Yes (frame harness). The page itself opens only in production by design. | No |
| `/modules/group-goals` | Our Group | Yes (pinned "New goal", "Add student") | Yes (fixture: every tab) | `routes/our-group-*`, `list-goals-*` |
| `/modules/gospel-planning` | Gospel Planning | Yes | Yes, signed in (stand-in) and fixture (both tabs) | `routes/gospel-planning-*` |
| `/modules/worship-duty/guidance-teachers` | Worship Duty › Guidance Teachers | Yes (own palette removed) | Yes, signed in (stand-in) | `routes/guidance-teachers-*` |
| `/modules/work-mission-prayer` | Morning Prayer | Yes | Yes (Morning Prayer harness; stand-in shows its "not assigned" state) | `routes/morning-prayer-*` |
| `/modules/continuous-display` | Church Display management | Yes | Yes, signed in (stand-in) | `routes/church-display-*` |
| `/display-operations-review` | Fictional Church Display management | Yes | Yes | `routes/display-operations-review-*` |
| `/display` | Church Display TV output | Kept (TV content) | n/a | n/a |
| `/modules/concert`, `/modules/concert/placement`, `/modules/concert/scan` | Concert (members) | Kept (Anthony: except Concert) | n/a | n/a |
| `/concert/*` | Concert (public) | Kept | n/a | n/a |
| `/qr` | Concert QR check-in desk | Kept | n/a | n/a |
| Any unknown path | Page not found | Yes | Yes | `routes/not-found-*` |

Everywhere a member is signed in: the drawer (with the What's new bell, `whats-new-*`), the 4-tab bottom bar, the sheep button and Little Assistant (screenshots `drawer-*`, `bottom-bar-*`, `assistant-*`).
