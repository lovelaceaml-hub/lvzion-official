# Route checklist: December 2026 redesign

Every page in `app/` and its status. "Redesigned" means the page runs on the shared design system (tokens, header, drawer, bottom bar, lists, forms, dialogs, pickers, empty states, buttons, motion) in light and dark. "Checked" means it was opened in a phone-size browser in light and dark during this work (fictional data). "Screenshot" means a committed image in `screenshots/lvz/`.

**Blocked:** pages that need a signed-in member and the hosted database (`/members`, `/members/manage`, `/modules/[key]`, the real `/modules/...` routes) cannot open in this cloud container. They use the same shared frame and components as the preview and fixture versions that were checked, so they get the new look, but they were not opened here. A signed-in check on a phone is still needed.

Last updated: December 11, 2026.

| Route | What it is | Redesigned | Checked (light and dark) | Screenshot |
|---|---|---|---|---|
| `/` | Sign in (home when signed out) | Yes | Yes | No |
| `/sign-in` | Sign in | Yes | Yes | No |
| `/sign-up` | Create account | Yes | Yes | No |
| `/signup/confirm` | Confirm email | Yes | Yes | No |
| `/activate` | Activate an invited account | Yes | Yes | No |
| `/request-access` | Request access to an existing record | Yes | Yes | No |
| `/reset-password` | Password recovery | Yes | Yes | No |
| `/auth/continue` | Sign-in hand-off (redirect only) | n/a | n/a | n/a |
| `/install` | Install the app | Yes | Yes | No |
| `/appearance` | Light, dark or System | Yes (neutral previews) | Yes | No |
| `/members` | Member home (My Week) | Yes, shared system | Via `/experience-preview` | No (blocked) |
| `/members/manage` | Members app: profile, directory, organization | Yes, shared system | Via `/member-preview` | No (blocked) |
| `/experience-preview` | Fictional member home | Yes | Yes | No |
| `/member-preview` | Fictional members workspace | Yes | Yes | No |
| `/enrollment-preview` | Fictional signup lifecycle | Yes | Yes | No |
| `/roster-preview` | Fictional roster import rehearsal | Yes (own colors and serif title replaced) | Yes | No |
| `/modules/[key]` | Generic module landing | Yes, shared system | No (blocked) | No |
| `/modules/worship-duty` | Worship Duty | Yes | Via `/worship-duty-preview` | Yes (`tab-*`, `sheep-*`, `picker-*`, `desktop-*`, `assistant-*`) |
| `/modules/worship-duty/setup` | Worship Duty setup (owner) | Yes, shared system | No (blocked) | No |
| `/worship-duty-preview` | Fictional Worship Duty (tests) | Yes | Yes | Yes |
| `/modules/study-rooms` | Study Rooms | Yes | Yes (fixture: Schedule, Bookings, More) | No |
| `/modules/study-rooms/members` | Study Rooms member access | Yes, shared system | No (blocked) | No |
| `/modules/contacts` | Contacts | Yes (pinned "Add contact") | Yes (frame harness) | No |
| `/modules/group-goals` | Our Group | Yes (pinned "New goal", "Add student") | Yes (fixture: every tab) | Yes (`list-goals-*`) |
| `/modules/gospel-planning` | Gospel Planning | Yes | Yes (fixture: both tabs) | No |
| `/modules/guidance-teachers` | Guidance Teachers | Yes (own palette removed) | No (blocked) | No |
| `/modules/work-mission-prayer` | Morning Prayer | Yes | Yes (Morning Prayer harness) | No |
| `/modules/continuous-display` | Church Display management | Yes | Via `/display-operations-review` | No |
| `/display-operations-review` | Fictional Church Display management | Yes | Yes | No |
| `/display` | Church Display TV output | Kept (TV content) | n/a | n/a |
| `/modules/concert`, `/modules/concert/placement`, `/modules/concert/scan` | Concert (members) | Kept (Anthony: except Concert) | n/a | n/a |
| `/concert/*` (`rsvp`, `setup`, `i/[token]`, `invitation/[token]`, `status/[token]`, `ticket/[token]`, `feedback/[token]`) | Concert (public) | Kept | n/a | n/a |
| `/qr` | Concert QR check-in desk | Kept | n/a | n/a |
| Any unknown path | Page not found | Yes | Yes | No |

Everywhere a member is signed in: the drawer, the 4-tab bottom bar, the sheep button and Little Assistant (screenshots `drawer-*`, `bottom-bar-*`, `assistant-*`).
