# December 2026 redesign on lvz.app

Anthony's December 10, 2026 redesign of Worship Duty, carried over from worship-duty-app (PR #73), then widened on December 11 to the whole app except the Concert pages, with the Claude mobile app as the sample for navigation and components (frames in `docs/design/redesign-2026-12/references/claude-mobile/`).

## Compact core apps

Anthony approved the compact revision on December 21, 2026. Use Home, Apps and Settings in [#382](https://github.com/lovelaceaml-hub/lvzion-official/pull/382) as references. The design applies to member, manager, account and setup screens.

- Lead with the schedule, task or list. Display each fact once. Use a short heading and remove instructions that repeat the control. Keep important dates, audience, safety information and confirmation steps.
- Use open rows, 18–20 px line icons and 44–48 px touch targets. Let long labels wrap and controls grow. Keep progress, pending, error and empty states distinct.
- Use the shared picker for single choices. Reserve enclosed surfaces for controls, dialogs and content that needs clear grouping. Keep role checks and the same primary actions.
- Scope compact rules to the app frame’s `data-lvz-compact` marker. The route and registered module both participate. Themed apps opt out through the module registry. Preserve the Mother’s Love campaign and tools, Concert, RSVP, tickets, check-in and public TV output.
- Check a narrow phone, larger text, dark mode, keyboard focus and desktop. Test that the compact marker is absent on themed routes.

### Test the busiest real screen

Use authorized records in the private reviewer and check the actual loaded page. Keep member details out of the review files and public captures. If a source is empty or unreachable, show that state. Reserve made-up records for isolated tests that cannot safely use the source.

- On a roster where every name awaits matching, explain it once to managers. If only some await matching, mark those rows and give them accessible labels. Members see the roster their access allows.
- Check the shared picker, long names, 200% text, keyboard focus, dark mode and the smallest width. Fix overflow by removing decoration or duplicate copy before reducing the space needed to tap.
- On an open Duo, use the two sides for related tasks. Examples include a calendar and selected roster, a conversation list and thread, or a gathering and its week. Keep both sides useful without duplicating controls. Fit one pane next to Little. Check drafts, scroll and selection after folding and reopening.

## Every app
- **Frame:** round glass header buttons: menu on the left, search and Apps in one pill on the right, the app name small in the middle and the page's own large bold title below. Content fades and blurs under the header.
- **Drawer:** slides in from the left and moves the page right with rounded corners. Home, an Apps section (collapse chevron, "Show more"), Recents (Little Assistant chats), and a bottom row with a round settings button, a grey Search pill and a round black button for a new assistant chat. The profile is at the top. While searching, results are grouped by kind under the same small labels, kinds with no match are left out and one line says when nothing was found.
- **Bottom bar:** four icon tabs (each app's own; More is the last) with one grey rounded pill sliding behind the active tab. No center Apps button. Phones only: on computers (900px and wider) the same tabs sit in the header as one labelled pill, and a page with its own section pill (Worship Duty) shows only that one.
- **Sheep while scrolling (Anthony, December 24, 2026):** it stays in view as a round button. Scrolling down keeps it closed. Scrolling up, or stopping, opens a chat bubble beside it that says "Ask me". At the top of a scrolling page the bubble stays; anywhere else it folds back after about 4 seconds so it does not cover what is being read. It opens beside or above the sheep, only where it covers no button, link or field, and stays closed when there is no such place. Its × keeps it closed for the visit; Escape folds it. It is hidden from screen readers, because the sheep button already offers Little. Under Reduce Motion it appears without growing.
- **Pieces:** small grey section labels, rows without dividers, short empty states, a white popover picker with a check and "+ Add" (`components/picker.tsx`), and a black primary action pinned above the bar on list pages (`ui-primary-dock`; Contacts, Our Group goals and students).
- **Sheep and Little Assistant ("Always here to lend a little help."; Little for short; formerly Duty Assistant):** on every member page (`components/assistant/`). The composer is a floating pill with + (images, files and suggestions), a microphone (when the browser supports dictation) and send; focused, it grows into a card with context chips (the current app, Las Vegas time) and a model chip.
- **Kept as before:** the Concert pages and the Concert QR check-in desk, and the Church Display TV output.

## Worship Duty
- **Look:** the shared palette: canvas `#f7f7f8` / `#0e0e10`, white or `#18181b` cards, ink `#111113` / `#f2f2f3`, black primary buttons (white in dark). Color only for meaning. Light and dark follow the phone (the app's System appearance).
- **Bottom bar:** Schedule, My Duties, Manage or Presider (or Home when the member has neither), More. Computers also get a section pill group under the title.
- **Schedule (Anthony, December 24, 2026):** on a phone each service has its own page with its time, place and every department. A swipe up or down turns to the next service, and dots on the right show how many the month has and where you are. The two arrows beside the date do the same by tap or keyboard. Dots in the member's own color are services they serve at. A long roster scrolls inside its page first. The calendar button by the month name brings the month grid back. With room for two panes, the month and the service pages sit side by side and follow each other.
- **Sheep button:** above the bar on the right on every page. It opens Little Assistant and shows the most important waiting Worship Duty item. A "What's new" item opens the right place in Worship Duty from any page.
- **Little Assistant:** welcome with a floating sheep and suggestions, "What's new" items that jump to the right place, my question in a grey bubble, answers that rise in word by word, Yes (black) and No (outlined) for every save, a thinking sheep with pulsing dots, a pill composer, history (last 3 days, then Archive), questions left today (30 a day) and a friendly limit-reached card. API: [docs/assistant-api.md](../../assistant-api.md).
- **Motion:** small, CSS only, and all of it off under Reduce Motion.

## Which sheep shows (highest first)
| Sheep | lvz.app source |
|---|---|
| Red ✕ | A duty in a department I schedule is empty within 7 days; or my change request was declined (until I open the assistant). |
| Yellow ⚠ | Change requests waiting for me as a leader; a member on my department's duty marked that day off; presider songs not confirmed within 3 days. |
| Orange bell | I serve today or tomorrow (Las Vegas date). |
| Blue i | A duty was added for me since I last opened the assistant on this device. |
| Purple sync | One of my upcoming duties was removed since I last looked. |
| Pink mail | Little answered after the member closed the assistant ("Little has a reply for you"). Clears when the assistant opens. |
| Green ✓ | My change request was approved (until I open the assistant). |
| White | Nothing new. |

Not carried over: "changes still saving offline" (lvz.app saves online only) and Lottie celebrations (the Yes burst is CSS).

The assistant server reads and proposes changes in every app area the member can use (docs/assistant-api.md, "App areas"); the chat sends the page the member is on, and the starter suggestions follow that app.

"Seen" is remembered per member on the device (`localStorage`, key `lvz:wd-seen:<member id>`). The first visit on a device starts from what is there, so old items do not light up. Leader items (red empty duties, yellow) stay until handled.

## iPhone Duo
Follow the [iPhone Duo checks](../iphone-duo/README.md) for both screens and use the simulator when available.

## Checking screens

Pages that need a sign-in run on a test-only stand-in with fictional members: `node scripts/test-signed-in-pages.mjs` (add `LVZ_SIGNED_IN_SHOTS=<folder>` for screenshots). For the redesign set, build, then run `LVZ_REDESIGN_SHOTS=<folder> npx playwright test worship-redesign-shots --trace off`. Keep the pictures outside Git.
