# lvz.app on iPhone Duo

Anthony uses an iPhone Duo (December 17, 2026: "start designing for iphone duo since I use that"; "Yes everything").
This note is how lvz.app fits both of its screens. It sits on top of the December 2026 redesign rules in AGENTS.md.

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
| Outer, upright, in Safari | Bottom bar, like any iPhone. |
| Outer, upright, Home Screen app | Side rail on the Dynamic Island side (the frame sees the side inset). |
| Outer or inner, sideways | Side rail. ![outer sideways](outer-sideways.png) ![inner sideways](inner-sideways.png) |
| Inner, upright | Bottom bar; tile grids use 6 even columns. |
| Inner, partly folded (Safari 27.1 Viewport Segments, behind a flag today) | The pinned main action and sheets move to the right half. |
| Computers | Unchanged: the labelled tab pill in the header. |

How it works:
- `components/app-frame.tsx` `railSide()` decides: a touch screen no taller than 760 px that is either sideways or
  has system chrome inset on one side gets `data-rail="right"` (or `"left"` when the inset is on the left).
  Concert pages and signed-out pages never get the rail.
- `components/app-frame.css` "iPhone Duo" block: the same four icon tabs in a column at the bottom of that edge,
  the same grey pill sliding vertically, header buttons, pinned action and the sheep button kept clear of the rail.
- The fold block uses `@media (horizontal-viewport-segments: 2)` and `env(viewport-segment-*)`; other browsers ignore it.
- `styles/lvz-ui.css` quick tiles: 4 columns on phones, 6 from 700 px, 8 from 1100 px (even counts only).
- Check: `npx playwright test tests/browser/iphone-duo.spec.ts` (outer and inner screens upright and sideways, and
  a computer of the same size). Chromium cannot fake the Dynamic Island inset; that case needs the real phone.

## Next (in the one app plan, "iPhone Duo" section)
- Two panes on the inner screen where a list opens a detail: Talk (conversations and the open one), Worship Duty
  (schedule and the selected service), Study Rooms (bookings and the selected booking), Contacts.
- Check every module on Anthony's phone in both screens, light and dark, including the Home Screen app.
- Home Screen widgets: see the project's widget notes; they follow the Claude app's widget sizes on each screen.
