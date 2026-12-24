# lvz.app on iPhone Duo

Anthony uses an iPhone Duo (December 17, 2026: "start designing for iphone duo since I use that"; "Yes everything").
This note is how lvz.app fits both of its screens. It sits on top of the December 2026 redesign rules in AGENTS.md.

## How to review a change

Start closed on the busiest authorized screen, open it and rotate. Give each side a related task and keep text and touch targets clear of the hinge. Open Little and check the remaining app fits in a single pane. Start an edit and check the on-screen keyboard, focus, Back, scroll position, selected record and draft while folding. Use the native Duo simulator when available. Report what was simulated and what was seen on hardware separately.

## The device (checked December 18, 2026)

| | Outer screen (closed) | Inner screen (open) |
|---|---|---|
| Size | 5.4 in | 7.6 in |
| Pixels | 1398 x 2034 | 1878 x 2670 (rendered 2007 x 2853) |
| Points / CSS px (approx.) | 466 x 678 | 669 x 951 |
| Shape | upright, wider and shorter than other iPhones | upright, nearly book shaped (about 1.42 tall to 1 wide) |
| Apple size class | compact width | regular width |

Inches and pixels are Apple's. Points are third-party measurements (Apple publishes none); Safari's real CSS sizes
need a check on the device. Safari loses width on the outer screen when its own bars stand at the side.

Apple's guidance ([Designing for iPhone Duo](https://developer.apple.com/design/human-interface-guidelines/designing-for-iphone-duo), September 9, 2026):
- One layout that resizes, not one per pose. Compact width outside, regular width inside.
- On the outer screen, and on the inner screen held sideways, tab bars and toolbars stand on the side next to the
  Dynamic Island, so content keeps its height. The inner screen held upright keeps normal bars at top and bottom.
- The hinge runs down the middle of the inner screen. When it is partly folded, keep buttons out of the crease,
  prefer even column counts, and keep sheets and alerts on one half.
- Show one more level of detail on the inner screen when it helps (Mail: list and message side by side).
- Make small adjustments between poses, never a different app.

## What lvz.app does

| Screen and pose | lvz.app |
|---|---|
| Outer, upright, in Safari | Bottom bar, like any iPhone, because Safari's own buttons already stand on that side. |
| Outer, upright, Home Screen app | Floating bar in the Dynamic Island column, with Little under it (Anthony, December 24, 2026). |
| Outer or inner, sideways | The same floating bar on the side. ![outer sideways](outer-sideways.png) ![inner sideways](inner-sideways.png) |
| Inner, upright | Bottom bar; tile grids use 6 even columns. |
| Inner, partly folded (Safari 27.1 Viewport Segments, behind a flag today) | The pinned main action and sheets move to the right half. |
| Computers | Unchanged: the labelled tab pill in the header. |

How it works:
- `components/app-frame.tsx` `railSide()` decides: a touch screen no taller than 760 px that is sideways, has system
  chrome inset on one side, or has the closed Duo's own shape (440 to 520 px wide, at most 1.55 times as tall) gets `data-rail="right"` (or `"left"` when the inset is on the left).
  Concert pages and signed-out pages never get the rail.
- `components/app-frame.css` "iPhone Duo" block: the same four icon tabs in a rounded floating bar on that
  edge, the same grey pill sliding vertically, and Little in the same column below. The header buttons, pinned action and
  page stay clear of the column. Upright, the bar stands inside the inset the clock and Dynamic Island already take.
- The fold block uses `@media (horizontal-viewport-segments: 2)` and `env(viewport-segment-*)`; other browsers ignore it.
- `styles/lvz-ui.css` quick tiles: 4 columns on phones, 6 from 700 px, 8 from 1100 px (even counts only).
- Check: `npx playwright test tests/browser/iphone-duo.spec.ts` (outer and inner screens upright and sideways, and
  a computer of the same size). Chromium cannot fake the Dynamic Island inset; that case needs the real phone.

## Bigger screen extras (Anthony's plan choices, 2026-12-18: duo-d01 "Yes, list and item side by side"; suggestions "Little beside the page" and "table pose for the Display remote")
- **Two panes from 640 px** (the inner screen, tablets): a list page keeps the list on the left and the open item on the
  right. Below 900 px the halves are equal so the fold falls between them; from 900 px the computer layout applies.
  Built for Contacts (`components/contacts/contacts.css`). Every list that opens an item follows the same rule as it is
  rebuilt: Worship Duty (schedule and the chosen service), Study Rooms (bookings and the chosen booking), Talk
  (conversations and the open one).
- **Little beside the page**: on a touch screen 640 to 899 wide and at least 600 tall (inner screen upright, small
  tablets) Little opens as a non-modal panel on the right, half the screen up to 400 px, and the page moves over and stays usable
  (`components/assistant/sheet.tsx` `BESIDE`, `assistant.css`). Escape or the close button closes it. Phones get a
  sheet that leaves the dimmed page showing above it (Anthony, 2026-12-19: "Make it so it doesn't take over the
  entire screen"): the close button sits top left, clear of the Dynamic Island side, and a tap on the page above or a
  drag of the header down closes it. While the keyboard is up the sheet fills exactly the visible area and the page
  behind is held still. Computers keep the modal side panel. Folding or turning the phone while Little is open switches between the
  panel and the sheet, and the tab pill follows the narrower bar. While Little is beside it, Contacts shows one pane
  at a time (there is not room for two), and Display, Worship Duty forms and the app tiles drop to one column or
  four tiles. The inner screen sideways keeps Little as a sheet: page layouts from 900 px up would not fit beside it.
- **Table pose for Church Display**: when Safari reports two stacked segments (inner screen half folded on a table),
  the TV preview stays in the top half and the controls scroll below (`components/display-manager.css`).
- Checks: `tests/browser/iphone-duo.spec.ts` also covers Little beside the page (inner screen both ways, phone still a
  sheet) and the Contacts panes (shipped stylesheet on the same markup; the real route needs a session). The table
  pose needs Safari's fold feature on the phone.

## Production verification, December 21

The Xcode iPhone Duo simulator on iOS 27.2 ran the live site in Safari. The outer screenshot was 1398 × 2034 and the portrait inner screenshot was 2007 × 2853. Check the usable Safari viewport as well as the device size. Side and bottom bars can cover a button even if a full-width browser emulation passes. The signup correction in #421 was retested with the real simulator toolbar. The ten signed-in app entries were checked separately in Chrome with device emulation. See [the release record](../../HANDOFF.md#release-history).

## Next
- Check every module on Anthony's phone in both screens, light and dark, including the Home Screen app.
- Home Screen widgets: they follow the Claude app's widget sizes on each screen; check them on both Home Screens.

## Compact layout, December 21

Use both sides when the open screen has room for two related tasks. Preserve the same selected item, draft and permissions across a fold. The narrow layout keeps one usable workflow. A modal, a single question and a video can use one surface.

| Area | Leading side | Other side |
|---|---|---|
| Home and My Week | Agenda or calendar | Shortcuts, selected day or follow-ups |
| Apps while editing | Favorite order | Search results and pins |
| Members and Settings | Member list, appearance or main controls | Related tasks, preferences or help |
| Worship Duty | Service calendar | One page per service, with the existing Guidance Teacher positions |
| Study Rooms | Bookings for the day | Selected booking and its actions |
| Morning Prayer | Gathering schedule | Open gathering |
| Contacts and Preaching | People, sessions or places | Selected record, session or suggestions |
| Our Group | Topics, student filters or events | Counts and replies, student list or attendance |
| Talk | Spaces or review queue | Conversation or selected case |
| Announcements | Pinned | Latest, when both sections have content |
| Media Team and Display | Brief or playlist controls | Assignments or preview |
| Event check-in | Camera | Guest list |

- The available width matters more than device identification. Account for the rail, larger type and Little. Keep buttons and the open picker inside the usable page. With Little open beside the app, collapse nested pane pairs.
- When the content reflows, keep the item being read and the field being typed in. `useKeepPlace` (`components/keep-place.ts`) does this after a width change. Mother's Love uses it for the feed and the send form. Reuse it for other long lists and forms that scroll with the page.
- In a two-segment browser, use the frame's `--lvz-pane-gap` as the column gap for centered equal panes. Use the regular spacing as fallback. The reported gap includes clearance on both edges. The two sides of Talk can use their measured layout offset.
- Keep the campaign and RSVP themes. The public TV, a lobby station and a public form have different tasks from the signed-in app.
- Regression views include 320 and 390 px phones, 466 × 678 and 678 × 466 outer screens, 669 × 951 and 951 × 669 inner screens and desktop. The Worship Duty browser check also simulates a 29 px fold. Use fictional records. Browser emulation does not verify physical Safari insets, touch or keyboard behavior.
